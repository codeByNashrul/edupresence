import type { Prisma } from "@/generated/prisma/client";

import { prisma } from "@/lib/prisma";
import { todayJakarta, timeJakarta } from "@/lib/time";
import { assertDualRoleDayChange } from "./dual-role-rules";

import {
  FakultatifError,
  assertPeriodeDraft,
} from "./periode-rules";

import {
  validasiShift,
  validasiDaftarGuru,
  shiftBertabrakan,
  assertShiftBelumDibuka,
  assertLifecycleShift,
  validasiAlasanPerubahan,
  type ShiftInput,
  type SlotShift,
} from "./shift-rules";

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
    throw new FakultatifError(
      "PERIODE_TIDAK_DITEMUKAN", 404,
    );
  }

  return periode;
}

async function getShift(tx: Tx, id: string) {
  const shift = await tx.shiftFakultatif.findUnique({
    where: { id },
    include: {
      periode: true,
      penugasan: true,
      dispatch: {
        select: { id: true },
      },
    },
  });

  if (!shift) {
    throw new FakultatifError(
      "SHIFT_TIDAK_DITEMUKAN", 404,
    );
  }

  return shift;
}

function assertBelumDibuka(shift: SlotShift) {
  const now = new Date();

  assertShiftBelumDibuka(
    shift,
    todayJakarta(now),
    timeJakarta(now),
  );
}

async function assertGuruAktif(
  tx: Tx,
  userIds: string[],
) {
  if (userIds.length === 0) return;

  const users = await tx.user.findMany({
    where: {
      id: { in: userIds },
      aktif: true,
      OR: [
        { role: "GURU" },
        { rolesTambahan: { has: "GURU" } },
      ],
    },
    select: { id: true },
  });

  if (users.length !== userIds.length) {
    throw new FakultatifError(
      "PENUGASAN_GURU_TIDAK_VALID", 409,
    );
  }
}

async function assertTidakBentrok(
  tx: Tx,
  periodeId: string,
  shiftId: string,
  slot: SlotShift,
  userIds: string[],
) {
  if (userIds.length === 0) return;

  const penugasanLain =
    await tx.penugasanFakultatif.findMany({
      where: {
        userId: { in: userIds },

        shift: {
          id: { not: shiftId },
          periodeId,
          tanggal: slot.tanggal,
          aktif: true,
        },
      },

      select: {
        userId: true,
        shift: true,
      },
    });

  const konflik = penugasanLain.some(
    ({ shift }) => shiftBertabrakan(slot, shift),
  );

  if (konflik) {
    throw new FakultatifError(
      "PENUGASAN_SHIFT_BENTROK", 409,
    );
  }
}

function snapshotShift(shift: SlotShift & {
  id: string;
  nama: string;
  jamBatasHadir: string;
  jamMonitoring: string;
  aktif: boolean;
}) {
  return {
    id: shift.id,
    nama: shift.nama,
    tanggal: shift.tanggal.toISOString().slice(0, 10),
    jamMulai: shift.jamMulai,
    jamSelesai: shift.jamSelesai,
    jamBukaScan: shift.jamBukaScan,
    jamTutupScan: shift.jamTutupScan,
    jamBatasHadir: shift.jamBatasHadir,
    jamMonitoring: shift.jamMonitoring,
    aktif: shift.aktif,
  };
}

export async function buatShiftFakultatif(
  actorId: string,
  periodeId: string,
  input: ShiftInput,
) {
  return prisma.$transaction(async (tx) => {
    await assertAdmin(tx, actorId);

    const periode = await getPeriode(tx, periodeId);

    assertPeriodeDraft(periode);

    const data = validasiShift(input, periode);

    assertBelumDibuka(data);

    const shift = await tx.shiftFakultatif.create({
      data: {
        ...data,
        periodeId,
      },
    });

    await tx.auditFakultatif.create({
      data: {
        actorId,
        periodeId,
        aksi: "SHIFT_DIBUAT",
        entityType: "SHIFT",
        entityId: shift.id,
        sesudah: snapshotShift(shift),
      },
    });

    return shift;
  }, { isolationLevel: "Serializable" });
}

export async function ubahShiftFakultatif(
  actorId: string,
  shiftId: string,
  input: ShiftInput,
) {
  return prisma.$transaction(async (tx) => {
    await assertAdmin(tx, actorId);

    const sebelum = await getShift(tx, shiftId);

    assertPeriodeDraft(sebelum.periode);
    assertBelumDibuka(sebelum);

    if (!sebelum.aktif || sebelum.dispatch) {
      throw new FakultatifError("SHIFT_TERKUNCI", 409);
    }

    const data = validasiShift(input, sebelum.periode);

    assertBelumDibuka(data);

    await assertTidakBentrok(
      tx,
      sebelum.periodeId,
      shiftId,
      data,
      sebelum.penugasan.map((item) => item.userId),
    );

    const sesudah = await tx.shiftFakultatif.update({
      where: { id: shiftId },
      data,
    });

    await tx.penugasanFakultatif.updateMany({
      where: { shiftId },
      data: {
        versi: { increment: 1 },
      },
    });

    await tx.auditFakultatif.create({
      data: {
        actorId,
        periodeId: sebelum.periodeId,
        aksi: "SHIFT_DIUBAH",
        entityType: "SHIFT",
        entityId: shiftId,
        sebelum: snapshotShift(sebelum),
        sesudah: snapshotShift(sesudah),
      },
    });

    return sesudah;
  }, { isolationLevel: "Serializable" });
}

export async function aturPenugasanFakultatif(
  actorId: string,
  shiftId: string,
  input: unknown,
  alasan?: unknown,
) {
  const userIds = validasiDaftarGuru(input);

  return prisma.$transaction(async (tx) => {
    await assertAdmin(tx, actorId);

    const shift = await getShift(tx, shiftId);

    if (
      !shift.aktif ||
      shift.dispatch ||
      shift.periode.status === "DIBATALKAN"
    ) {
      throw new FakultatifError("SHIFT_TERKUNCI", 409);
    }

    assertBelumDibuka(shift);

    const published =
      shift.periode.status === "PUBLISHED";

    const alasanValid = validasiAlasanPerubahan(
      alasan,
      published,
    );

    if (published && userIds.length === 0) {
      throw new FakultatifError(
        "SHIFT_BELUM_MEMILIKI_GURU", 409,
      );
    }

    await assertGuruAktif(tx, userIds);

    await assertTidakBentrok(
      tx,
      shift.periodeId,
      shift.id,
      shift,
      userIds,
    );

    const lama = shift.penugasan.map(
      (item) => item.userId,
    );

    const lamaSet = new Set(lama);
    const baruSet = new Set(userIds);

    const ditambahkan = userIds.filter(
      (id) => !lamaSet.has(id),
    );

    const dihapus = shift.penugasan.filter(
      (item) => !baruSet.has(item.userId),
    );

    if(published && (ditambahkan.length || dihapus.length)){
      const dual=await tx.user.count({where:{id:{in:[...ditambahkan,...dihapus.map(p=>p.userId)]},OR:[{role:"STAFF"},{rolesTambahan:{has:"STAFF"}}]}});
      assertDualRoleDayChange(shift.tanggal,todayJakarta(),dual>0,true);
    }

    if (dihapus.length > 0) {
      const terkunci =
        await tx.penugasanFakultatif.findFirst({
          where: {
            id: {
              in: dihapus.map((item) => item.id),
            },
            OR: [
              { absensi: { isNot: null } },
              { tukarPengaju: { some: {} } },
              { tukarPenerima: { some: {} } },
            ],
          },
          select: { id: true },
        });

      if (terkunci) {
        throw new FakultatifError(
          "PENUGASAN_MEMILIKI_RIWAYAT", 409,
        );
      }

      await tx.penugasanFakultatif.deleteMany({
        where: {
          id: {
            in: dihapus.map((item) => item.id),
          },
        },
      });
    }

    if (ditambahkan.length > 0) {
      await tx.penugasanFakultatif.createMany({
        data: ditambahkan.map((userId) => ({
          shiftId,
          userId,
        })),
      });
    }

    if (ditambahkan.length || dihapus.length) {
      await tx.auditFakultatif.create({
        data: {
          actorId,
          periodeId: shift.periodeId,
          aksi: "PENUGASAN_DIUBAH",
          entityType: "SHIFT",
          entityId: shiftId,

          sebelum: {
            userIds: lama.sort(),
          },

          sesudah: {
            userIds: [...userIds].sort(),
            ditambahkan,
            dihapus: dihapus.map((item) => item.userId),
          },

          ...(alasanValid
            ? { alasan: alasanValid }
            : {}),
        },
      });
    }

    return tx.penugasanFakultatif.findMany({
      where: { shiftId },

      include: {
        user: {
          select: {
            id: true,
            nama: true,
            aktif: true,
            guru: {
              select: { sapaan: true },
            },
          },
        },
      },

      orderBy: {
        user: { nama: "asc" },
      },
    });
  }, { isolationLevel: "Serializable" });
}

export async function setStatusShiftFakultatif(
  actorId: string,
  shiftId: string,
  aktif: unknown,
  alasan: unknown,
) {
  if (typeof aktif !== "boolean") {
    throw new FakultatifError(
      "STATUS_SHIFT_TIDAK_VALID",
    );
  }

  const alasanValid = validasiAlasanPerubahan(
    alasan,
    true,
  );

  return prisma.$transaction(async (tx) => {
    await assertAdmin(tx, actorId);

    const sebelum = await getShift(tx, shiftId);

    const memilikiRiwayat =
      await tx.penugasanFakultatif.findFirst({
        where: {
          shiftId,
          OR: [
            { absensi: { isNot: null } },
            { tukarPengaju: { some: {} } },
            { tukarPenerima: { some: {} } },
          ],
        },
        select: { id: true },
      });

    const now = new Date();

    assertLifecycleShift(
      sebelum.periode,
      sebelum,
      todayJakarta(now),
      timeJakarta(now),
      Boolean(memilikiRiwayat || sebelum.dispatch),
    );

    if (sebelum.aktif === aktif) {
      return sebelum;
    }

    if (aktif) {
      const userIds = sebelum.penugasan.map(
        (item) => item.userId,
      );

      validasiShift(
        {
          ...sebelum,
          tanggal: sebelum.tanggal
            .toISOString().slice(0, 10),
        },
        sebelum.periode,
      );

      await assertGuruAktif(tx, userIds);

      await assertTidakBentrok(
        tx,
        sebelum.periodeId,
        shiftId,
        sebelum,
        userIds,
      );
    }

    const sesudah = await tx.shiftFakultatif.update({
      where: { id: shiftId },
      data: { aktif },
    });

    await tx.penugasanFakultatif.updateMany({
      where: { shiftId },
      data: {
        versi: { increment: 1 },
      },
    });

    await tx.auditFakultatif.create({
      data: {
        actorId,
        periodeId: sebelum.periodeId,
        aksi: aktif
          ? "SHIFT_DIAKTIFKAN"
          : "SHIFT_DINONAKTIFKAN",
        entityType: "SHIFT",
        entityId: shiftId,
        alasan: alasanValid,
        sebelum: snapshotShift(sebelum),
        sesudah: snapshotShift(sesudah),
      },
    });

    return sesudah;
  }, { isolationLevel: "Serializable" });
}
