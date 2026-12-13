import { prisma } from "@/lib/prisma";

import {
  apiSuccess,
  withFakultatifAdmin,
} from "@/lib/fakultatif/api";

import {
  bacaJson,
  ambilInputPeriode,
} from "@/lib/fakultatif/api-rules";

import {
  buatPeriodeFakultatif,
} from "@/lib/fakultatif/periode-management";

export const dynamic = "force-dynamic";
export const revalidate = 0;

export async function GET() {
  return withFakultatifAdmin(async () => {
    const periode =
      await prisma.periodeFakultatif.findMany({
        include: {
          _count: {
            select: {
              shifts: true,
            },
          },
        },
        orderBy: [
          { tanggalMulai: "desc" },
          { id: "desc" },
        ],
        take: 100,
      });

    return apiSuccess(periode);
  });
}

export async function POST(req: Request) {
  return withFakultatifAdmin(async (actorId) => {
    const body = await bacaJson(req);

    const periode = await buatPeriodeFakultatif(
      actorId,
      ambilInputPeriode(body),
    );

    return apiSuccess(periode, 201);
  });
}
