import type { Prisma } from "@/generated/prisma/client";
import { employeeRoles, isEmployeeOnly, roleStorage, sameRoles, type EmployeeRole, type Greeting } from "@/lib/employee-roles";

export class ChangeError extends Error {
  constructor(public status: number, message: string) { super(message); }
}

// Executed inside a serializable transaction owned by the route.
export async function changeEmployeeRoles(tx: Prisma.TransactionClient, actorId: string, id: string, roles: EmployeeRole[], expected: EmployeeRole[], sapaan: Greeting | null) {
  const actor = await tx.user.findUnique({ where: { id: actorId }, select: { aktif: true, role: true } });
  if (!actor?.aktif || actor.role !== "ADMIN") throw new ChangeError(403, "Akses admin diperlukan");
  const target = await tx.user.findUnique({
    where: { id },
    select: {
      id: true, aktif: true, role: true, rolesTambahan: true,
      guru: { select: { id: true, _count: { select: { jadwal: true } } } },
      _count: { select: {
        absensi: true, catatanHarian: true, kegiatanStaff: true, izin: true,
        penugasanFakultatif: true, tukarJadwalDiajukan: true, tukarJadwalDiterima: true,
        tukarShiftDiajukan: true, tukarShiftDiterima: true,
      } },
    },
  });
  if (!target?.aktif || !isEmployeeOnly(target)) throw new ChangeError(404, "Pegawai aktif tidak ditemukan atau perannya tidak dapat dikelola di sini");
  const current = employeeRoles(target);
  if (!sameRoles(current, expected)) throw new ChangeError(409, "Peran sudah berubah. Tutup dialog dan muat ulang data.");
  // Current reports classify past attendance using current roles. Do not remove a
  // role from an account with history until effective-dated role history is supported.
  if ((current.some(role => !roles.includes(role)) || (!roles.includes("GURU") && target.guru)) &&
      (Object.values(target._count).some(count => count > 0) || (target.guru?._count.jadwal ?? 0) > 0)) {
    throw new ChangeError(409, "Peran tidak dapat dilepas karena akun memiliki riwayat atau penugasan. Hubungi pengelola untuk migrasi peran tanpa mengubah laporan lama.");
  }
  return tx.user.update({
    where: { id },
    data: {
      ...roleStorage(roles),
      ...(roles.includes("GURU") && sapaan
        ? { guru: { upsert: { create: { sapaan }, update: { sapaan } } } }
        : target.guru ? { guru: { delete: true } } : {}),
    },
    select: { id: true, role: true, rolesTambahan: true, guru: { select: { sapaan: true } } },
  });
}
