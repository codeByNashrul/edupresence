import { apiSuccess, withFakultatifAdmin } from "@/lib/fakultatif/api";
import { bacaJson, wajibId } from "@/lib/fakultatif/api-rules";
import { buatJadwalBerulang } from "@/lib/fakultatif/bulk-management";

export async function POST(req: Request) {
  return withFakultatifAdmin(async actorId => {
    const body = await bacaJson(req);
    return apiSuccess(await buatJadwalBerulang(actorId, wajibId(body.periodeId), body), 201);
  });
}
