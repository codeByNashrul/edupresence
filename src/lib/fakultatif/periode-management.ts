import type { Prisma } from "@/generated/prisma/client";

import { prisma } from "@/lib/prisma";
import { todayJakarta, timeJakarta } from "@/lib/time";

import {
  FakultatifError,
  validasiPeriode,
  validasiPublikasi,
  validasiPembatalan,
  assertPeriodeDraft,
  type PeriodeInput,
} from "./periode-rules";

import type { PeriodeMode } from "./mode";
import { assertRosterTidakBentrok } from "./shift-rules";

type Tx = Prisma.TransactionClient;

async function assertAdmin(tx: Tx, actorId: string) {
  const actor = await tx.user.findUnique({
    where: { id: actorId },
    select: {
      aktif: true,
      role: true,
    },
  });

  if (!actor?.aktif || actor.role !== "ADMIN") {
    throw new FakultatifError("AKSES_DITOLAK", 403);
  }
}

async function getPeriode(tx: Tx, id: string) {
  const periode = await tx.periodeFakultatif.findUnique({
    where: { id },
  });

  if (!periode) {
    throw new FakultatifError("PERIODE_TIDAK_DITEMUKAN", 404);
  }

  return periode;
}

function snapshot(periode: PeriodeMode) {
  return {
    id: periode.id,
    nama: periode.nama,
    tanggalMulai: periode.tanggalMulai.toISOString().slice(0, 10),
    tanggalSelesai: periode.tanggalSelesai.toISOString().slice(0, 10),
    batasAbsensi: periode.batasAbsensi,
    status: periode.status,
  };
}

async function audit(
  tx: Tx,
  actorId: string,
  aksi: string,
  sesudah: PeriodeMode,
  sebelum?: PeriodeMode,
  alasan?: string,
) {
  await tx.auditFakultatif.create({
    data: {
      periodeId: sesudah.id,
      actorId,
      aksi,
      entityType: "PERIODE",
      entityId: sesudah.id,
      sesudah: snapshot(sesudah),
      ...(sebelum ? { sebelum: snapshot(sebelum) } : {}),
      ...(alasan ? { alasan } : {}),
    },
  });
}

export async function buatPeriodeFakultatif(
  actorId: string,
  input: PeriodeInput,
) {
  return prisma.$transaction(async (tx) => {
    await assertAdmin(tx, actorId);

    const data = validasiPeriode(input, todayJakarta());

    const periode = await tx.periodeFakultatif.create({
      data: {
        ...data,
        status: "DRAFT",
      },
    });

    await audit(tx, actorId, "PERIODE_DIBUAT", periode);

    return periode;
  }, { isolationLevel: "Serializable" });
}

export async function ubahPeriodeFakultatif(
  actorId: string,
  id: string,
  input: PeriodeInput,
) {
  return prisma.$transaction(async (tx) => {
    await assertAdmin(tx, actorId);

    const sebelum = await getPeriode(tx, id);

    assertPeriodeDraft(sebelum);

    const data = validasiPeriode(input, todayJakarta());

    const shiftTidakSesuai = await tx.shiftFakultatif.findFirst({
      where: {
        periodeId: id,
        OR: [
          { tanggal: { lt: data.tanggalMulai } },
          { tanggal: { gt: data.tanggalSelesai } },
          { jamTutupScan: { gt: data.batasAbsensi } },
        ],
      },
      select: { id: true },
    });

    if (shiftTidakSesuai) {
      throw new FakultatifError(
        "KONFIGURASI_BERTENTANGAN_DENGAN_SHIFT",
        409,
      );
    }

    const sesudah = await tx.periodeFakultatif.update({
      where: { id },
      data,
    });

    await audit(
      tx, actorId, "PERIODE_DIUBAH", sesudah, sebelum,
    );

    return sesudah;
  }, { isolationLevel: "Serializable" });
}

export async function publikasiPeriodeFakultatif(
  actorId: string,
  id: string,
) {
  if (process.env.FAKULTATIF_PUBLISH_ENABLED !== "true") {
    throw new FakultatifError(
      "PUBLIKASI_BELUM_TERSEDIA", 409,
    );
  }

  return prisma.$transaction(async (tx) => {
    await assertAdmin(tx, actorId);

    const sebelum = await getPeriode(tx, id);

    assertPeriodeDraft(sebelum);

    const shifts = await tx.shiftFakultatif.findMany({
      where: { periodeId: id, aktif: true },
      select: {
        tanggal: true,
        jamMulai: true,
        jamSelesai: true,
        jamBukaScan: true,
        jamTutupScan: true,
        aktif: true,
        penugasan: {
          select: {
            userId: true,
            user: {
              select: {
                aktif: true,
                role: true,
                rolesTambahan: true,
              },
            },
          },
        },
      },
    });

    for (const shift of shifts) {
      const invalid = shift.penugasan.some(
        ({ user }) =>
          !user.aktif ||
          (
            user.role !== "GURU" &&
            user.role !== "STAFF" &&
            !user.rolesTambahan.includes("GURU") &&
            !user.rolesTambahan.includes("STAFF")
          ),
      );

      if (invalid) {
        throw new FakultatifError(
          "PENUGASAN_GURU_TIDAK_VALID",
          409,
        );
      }
    }

    assertRosterTidakBentrok(
      shifts.map((shift) => ({
        ...shift,
        userIds: shift.penugasan.map(
          (item) => item.userId,
        ),
      })),
    );

    const overlap = await tx.periodeFakultatif.findFirst({
      where: {
        id: { not: id },
        status: "PUBLISHED",
        tanggalMulai: { lte: sebelum.tanggalSelesai },
        tanggalSelesai: { gte: sebelum.tanggalMulai },
      },
      select: { id: true },
    });

    if (overlap) {
      throw new FakultatifError(
        "PERIODE_FAKULTATIF_OVERLAP",
        409,
      );
    }

    const now = new Date();

    validasiPublikasi(
      sebelum,
      shifts.map((shift) => ({
        ...shift,
        jumlahPenugasan: shift.penugasan.length,
      })),
      todayJakarta(now),
      timeJakarta(now),
    );

    const sesudah = await tx.periodeFakultatif.update({
      where: { id },
      data: {
        status: "PUBLISHED",
        publishedAt: now,
      },
    });

    await audit(
      tx, actorId, "PERIODE_DIPUBLIKASIKAN", sesudah, sebelum,
    );

    return sesudah;
  }, { isolationLevel: "Serializable" });
}

export async function batalkanPeriodeFakultatif(
  actorId: string,
  id: string,
  alasan: string,
) {
  if (
    typeof alasan !== "string" ||
    alasan.trim().length === 0 ||
    alasan.trim().length > 500
  ) {
    throw new FakultatifError("ALASAN_PEMBATALAN_TIDAK_VALID");
  }

  return prisma.$transaction(async (tx) => {
    await assertAdmin(tx, actorId);

    const sebelum = await getPeriode(tx, id);

    validasiPembatalan(sebelum, todayJakarta());

    const sesudah = await tx.periodeFakultatif.update({
      where: { id },
      data: { status: "DIBATALKAN" },
    });

    await audit(
      tx,
      actorId,
      "PERIODE_DIBATALKAN",
      sesudah,
      sebelum,
      alasan.trim(),
    );

    return sesudah;
  }, { isolationLevel: "Serializable" });
}
