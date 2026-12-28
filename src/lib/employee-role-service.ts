import type { Prisma } from "@/generated/prisma/client";
import {
  employeeRoles,
  isEmployeeOnly,
  roleStorage,
  sameRoles,
  type EmployeeRole,
  type Greeting,
} from "@/lib/employee-roles";
import { academicPeriodForDate } from "@/lib/academic-period";
import {
  ACADEMIC_START_PREFIX,
  parseAcademicStartId,
  validAcademicStart,
} from "@/lib/academic-period";
import { todayJakarta } from "@/lib/time";

export class ChangeError extends Error {
  constructor(
    public status: number,
    message: string,
  ) {
    super(message);
  }
}

// Executed inside a serializable transaction owned by the route.
export async function changeEmployeeRoles(
  tx: Prisma.TransactionClient,
  actorId: string,
  id: string,
  roles: EmployeeRole[],
  expected: EmployeeRole[],
  sapaan: Greeting | null,
  now = new Date(),
) {
  const actor = await tx.user.findUnique({
    where: { id: actorId },
    select: { aktif: true, role: true },
  });
  if (!actor?.aktif || actor.role !== "ADMIN")
    throw new ChangeError(403, "Akses admin diperlukan");
  const target = await tx.user.findUnique({
    where: { id },
    select: {
      id: true,
      aktif: true,
      role: true,
      rolesTambahan: true,
      guru: { select: { id: true } },
    },
  });
  if (!target?.aktif || !isEmployeeOnly(target))
    throw new ChangeError(
      404,
      "Pegawai aktif tidak ditemukan atau perannya tidak dapat dikelola di sini",
    );
  const current = employeeRoles(target);
  if (!sameRoles(current, expected))
    throw new ChangeError(
      409,
      "Peran sudah berubah. Tutup dialog dan muat ulang data.",
    );
  if (
    !roles.length ||
    roles.some((r) => r !== "GURU" && r !== "STAFF") ||
    (roles.includes("GURU") && !sapaan)
  )
    throw new ChangeError(400, "Peran atau sapaan tidak valid");
  const tanggal = todayJakarta(now);
  if (current.includes("GURU") && !roles.includes("GURU")) {
    // Do not remove the Guru profile or old schedule/attendance rows. Only unresolved
    // current/future commitments block a transition; past semester rows remain intact.
    const markers = await tx.kalenderAkademik.findMany({
      where: { id: { startsWith: ACADEMIC_START_PREFIX }, tipe: "SEMESTER" },
      select: { id: true, tanggalMulai: true },
    });
    const starts = markers.map((m) => {
      const period = parseAcademicStartId(m.id);
      const tanggalMulai = m.tanggalMulai.toISOString().slice(0, 10);
      if (!period || !validAcademicStart(period, tanggalMulai))
        throw new ChangeError(409, "Konfigurasi semester tidak valid");
      return { ...period, tanggalMulai };
    });
    const period = academicPeriodForDate(tanggal, starts);
    const [jadwal, shift, swap, swapShift] = await Promise.all([
      tx.jadwal.count({
        where: {
          guru: { userId: id },
          aktif: true,
          OR: [
            period,
            { tahunAjaran: { gt: period.tahunAjaran } },
            ...(period.semester === "GANJIL"
              ? [
                  {
                    tahunAjaran: period.tahunAjaran,
                    semester: "GENAP" as const,
                  },
                ]
              : []),
          ],
        },
      }),
      tx.penugasanFakultatif.count({
        where: {
          userId: id,
          shift: {
            aktif: true,
            tanggal: { gte: tanggal },
            periode: { status: { in: ["DRAFT", "PUBLISHED"] } },
          },
        },
      }),
      tx.tukarJadwal.count({
        where: {
          status: { in: ["MENUNGGU", "DISETUJUI"] },
          AND: [
            { OR: [{ pengajuId: id }, { penerimaId: id }] },
            {
              OR: [
                { tanggalJadwalPengaju: { gte: tanggal } },
                { tanggalJadwalPenerima: { gte: tanggal } },
              ],
            },
          ],
        },
      }),
      tx.tukarShiftFakultatif.count({
        where: {
          status: "MENUNGGU",
          OR: [{ pengajuId: id }, { penerimaId: id }],
          AND: [
            {
              OR: [
                { penugasanPengaju: { shift: { tanggal: { gte: tanggal } } } },
                { penugasanPenerima: { shift: { tanggal: { gte: tanggal } } } },
              ],
            },
          ],
        },
      }),
    ]);
    if (jadwal || shift || swap || swapShift)
      throw new ChangeError(
        409,
        `Alihkan penugasan Guru terlebih dahulu: ${jadwal} jadwal aktif periode berjalan/mendatang, ${shift} shift Fakultatif, ${swap + swapShift} pertukaran. Riwayat lama tidak perlu dihapus.`,
      );
  }
  if (!sameRoles(current, roles)) {
    await tx.employeeRoleTransition.create({
      data: {
        userId: id,
        actorId,
        tanggal,
        changedAt: now,
        beforeRoles: [target.role, ...current.filter(r => r !== target.role)],
        afterRoles: [roleStorage(roles).role, ...roleStorage(roles).rolesTambahan],
      },
    });
  }
  return tx.user.update({
    where: { id },
    data: {
      ...roleStorage(roles),
      ...(roles.includes("GURU") && sapaan
        ? { guru: { upsert: { create: { sapaan }, update: { sapaan } } } }
        : {}),
    },
    select: {
      id: true,
      role: true,
      rolesTambahan: true,
      guru: { select: { sapaan: true } },
    },
  });
}
