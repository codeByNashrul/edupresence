import {
  apiSuccess,
  withFakultatifAdmin,
} from "@/lib/fakultatif/api";

import {
  bacaJson,
  wajibId,
  ambilInputShift,
} from "@/lib/fakultatif/api-rules";

import {
  FakultatifError,
} from "@/lib/fakultatif/periode-rules";

import {
  ubahShiftFakultatif,
  setStatusShiftFakultatif,
} from "@/lib/fakultatif/shift-management";

type Context = {
  params: Promise<{ id: string }>;
};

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
          await ubahShiftFakultatif(
            actorId,
            id,
            ambilInputShift(body),
          ),
        );

      case "SET_STATUS": {
        const shift =
          await setStatusShiftFakultatif(
            actorId,
            id,
            body.aktif,
            body.alasan,
          );

        return apiSuccess({
          id: shift.id,
          aktif: shift.aktif,
        });
      }

      default:
        throw new FakultatifError(
          "AKSI_TIDAK_VALID",
        );
    }
  });
}
