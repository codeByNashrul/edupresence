import {
  apiSuccess,
  withFakultatifAdmin,
} from "@/lib/fakultatif/api";

import {
  bacaJson,
  wajibId,
} from "@/lib/fakultatif/api-rules";

import {
  aturPenugasanFakultatif,
} from "@/lib/fakultatif/shift-management";

type Context = {
  params: Promise<{ id: string }>;
};

export async function PUT(
  req: Request,
  context: Context,
) {
  return withFakultatifAdmin(async (actorId) => {
    const id = wajibId(
      (await context.params).id,
    );

    const body = await bacaJson(req);

    const penugasan =
      await aturPenugasanFakultatif(
        actorId,
        id,
        body.userIds,
        body.alasan,
      );

    return apiSuccess(penugasan);
  });
}
