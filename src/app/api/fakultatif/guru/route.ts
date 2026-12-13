import { prisma } from "@/lib/prisma";

import {
  apiSuccess,
  withFakultatifAdmin,
} from "@/lib/fakultatif/api";

export const dynamic = "force-dynamic";
export const revalidate = 0;

export async function GET() {
  return withFakultatifAdmin(async () => {
    const guru = await prisma.user.findMany({
      where: {
        aktif: true,
        OR: [
          { role: "GURU" },
          {
            rolesTambahan: {
              has: "GURU",
            },
          },
        ],
      },
      select: {
        id: true,
        nama: true,
        guru: {
          select: {
            sapaan: true,
          },
        },
      },
      orderBy: {
        nama: "asc",
      },
    });

    return apiSuccess(
      guru.map((user) => ({
        id: user.id,
        nama: user.nama,
        sapaan: user.guru?.sapaan ?? null,
      })),
    );
  });
}
