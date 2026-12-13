import {
  apiSuccess,
  withFakultatifAdmin,
} from "@/lib/fakultatif/api";

import {
  getModeOperasional,
} from "@/lib/fakultatif/periode";

import {
  getKebijakanOperasional,
} from "@/lib/fakultatif/mode";

export const dynamic = "force-dynamic";
export const revalidate = 0;

export async function GET() {
  return withFakultatifAdmin(async () => {
    const konteks = await getModeOperasional();

    return apiSuccess({
      ...konteks,
      kebijakan: getKebijakanOperasional(
        konteks.mode,
      ),
    });
  });
}
