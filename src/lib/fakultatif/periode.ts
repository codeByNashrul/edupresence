import type { Prisma } from "@/generated/prisma/client";

import { prisma } from "@/lib/prisma";
import { todayJakarta } from "@/lib/time";

import {
  assertTanggalOperasional,
  resolveModeOperasional,
  type KonteksOperasional,
} from "./mode";

type PeriodeDb = Pick<
  Prisma.TransactionClient,
  "periodeFakultatif"
>;

export async function getModeOperasional(
  tanggal: Date = todayJakarta(),
  db: PeriodeDb = prisma,
): Promise<KonteksOperasional> {
  assertTanggalOperasional(tanggal);

  const periodeList = await db.periodeFakultatif.findMany({
    where: {
      status: "PUBLISHED",

      tanggalMulai: {
        lte: tanggal,
      },

      tanggalSelesai: {
        gte: tanggal,
      },
    },

    select: {
      id: true,
      nama: true,
      tanggalMulai: true,
      tanggalSelesai: true,
      batasAbsensi: true,
      status: true,
    },

    take: 2,
  });

  return resolveModeOperasional(tanggal, periodeList);
}
