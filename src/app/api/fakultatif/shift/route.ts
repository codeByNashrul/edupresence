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
  buatShiftFakultatif,
} from "@/lib/fakultatif/shift-management";

export async function POST(req: Request) {
  return withFakultatifAdmin(async (actorId) => {
    const body = await bacaJson(req);

    const shift = await buatShiftFakultatif(
      actorId,
      wajibId(body.periodeId),
      ambilInputShift(body),
    );

    return apiSuccess(shift, 201);
  });
}
