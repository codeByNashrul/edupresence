import { prisma } from "@/lib/prisma";

import {
  apiSuccess,
  withFakultatifAdmin,
} from "@/lib/fakultatif/api";

import {
  bacaJson,
  wajibId,
  wajibTeks,
  ambilInputPeriode,
} from "@/lib/fakultatif/api-rules";

import {
  FakultatifError,
} from "@/lib/fakultatif/periode-rules";

import {
  ubahPeriodeFakultatif,
  publikasiPeriodeFakultatif,
  batalkanPeriodeFakultatif,
} from "@/lib/fakultatif/periode-management";

type Context = {
  params: Promise<{ id: string }>;
};

export const dynamic = "force-dynamic";
export const revalidate = 0;

export async function GET(
  _req: Request,
  context: Context,
) {
  return withFakultatifAdmin(async () => {
    const id = wajibId(
      (await context.params).id,
    );

    const periode =
      await prisma.periodeFakultatif.findUnique({
        where: { id },
        include: {
          shifts: {
            orderBy: [
              { tanggal: "asc" },
              { jamMulai: "asc" },
            ],
            include: {
              penugasan: {
                orderBy: {
                  user: {
                    nama: "asc",
                  },
                },
                select: {
                  id: true,
                  userId: true,
                  versi: true,
                  user: {
                    select: {
                      id: true,
                      nama: true,
                      aktif: true,
                      guru: {
                        select: {
                          sapaan: true,
                        },
                      },
                    },
                  },
                },
              },
            },
          },
        },
      });

    if (!periode) {
      throw new FakultatifError(
        "PERIODE_TIDAK_DITEMUKAN", 404,
      );
    }

    return apiSuccess(periode);
  });
}

export async function PATCH(
  req: Request,
  context: Context,
) {
  return withFakultatifAdmin(async (actorId) => {
    const id = wajibId(
      (await context.params).id,
    );

    const body = await bacaJson(req);

    switch (body.aksi) {
      case "UBAH":
        return apiSuccess(
          await ubahPeriodeFakultatif(
            actorId,
            id,
            ambilInputPeriode(body),
          ),
        );

      case "PUBLIKASI":
        return apiSuccess(
          await publikasiPeriodeFakultatif(
            actorId,
            id,
          ),
        );

      case "BATALKAN":
        return apiSuccess(
          await batalkanPeriodeFakultatif(
            actorId,
            id,
            wajibTeks(body.alasan),
          ),
        );

      default:
        throw new FakultatifError(
          "AKSI_TIDAK_VALID",
        );
    }
  });
}
