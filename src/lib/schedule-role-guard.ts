import type { Prisma } from "@/generated/prisma/client";

export class ScheduleRoleError extends Error {}
/** Revalidate at write time inside the same serializable transaction as the schedule mutation. */
export async function assertActiveGuruIds(
  tx: Pick<Prisma.TransactionClient, "guru">,
  ids: readonly string[],
) {
  const distinct = [...new Set(ids)];
  if (!distinct.length) return;
  const count = await tx.guru.count({
    where: {
      id: { in: distinct },
      user: {
        aktif: true,
        OR: [{ role: "GURU" }, { rolesTambahan: { has: "GURU" } }],
      },
    },
  });
  if (count !== distinct.length)
    throw new ScheduleRoleError(
      "Pengampu bukan Guru aktif. Pilih guru lain atau perbarui peran terlebih dahulu.",
    );
}
