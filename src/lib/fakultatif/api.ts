import { NextResponse } from "next/server";

import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";

import { FakultatifError } from "./periode-rules";
import { mapApiError } from "./api-rules";

export const noStoreHeaders = {
  "Cache-Control": "no-store, no-cache, must-revalidate",
};

export function apiSuccess(
  data: unknown,
  status = 200,
) {
  return NextResponse.json(
    {
      success: true,
      data,
    },
    {
      status,
      headers: noStoreHeaders,
    },
  );
}

export async function withFakultatifAdmin(
  handler: (actorId: string) => Promise<Response>,
): Promise<Response> {
  try {
    const session = await auth();

    if (!session?.user?.id) {
      throw new FakultatifError(
        "UNAUTHORIZED", 401,
      );
    }

    const actor = await prisma.user.findUnique({
      where: {
        id: session.user.id,
      },
      select: {
        id: true,
        aktif: true,
        role: true,
      },
    });

    if (
      !actor?.aktif ||
      actor.role !== "ADMIN"
    ) {
      throw new FakultatifError(
        "AKSES_DITOLAK", 403,
      );
    }

    return await handler(actor.id);
  } catch (error) {
    const mapped = mapApiError(error);

    if (mapped.status >= 500) {
      console.error(
        "FAKULTATIF_API_ERROR",
        error instanceof Error
          ? error.name
          : "UNKNOWN_ERROR",
      );
    }

    return NextResponse.json(
      {
        success: false,
        error: mapped.code,
      },
      {
        status: mapped.status,
        headers: noStoreHeaders,
      },
    );
  }
}
