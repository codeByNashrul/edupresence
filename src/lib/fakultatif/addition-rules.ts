import { FakultatifError } from "./periode-rules";
import { validasiAlasanPerubahan } from "./shift-rules";
import type { PeriodeMode } from "./mode";

/** Additive only. Published dates must be wholly in the future to preserve daily role routing. */
export function assertBulkAddition(periode:Pick<PeriodeMode,"status">,from:Date,today:Date,alasan:unknown){
  if(periode.status==="DRAFT")return undefined;
  if(periode.status!=="PUBLISHED")throw new FakultatifError("PERIODE_BUKAN_DRAFT",409);
  if(from<=today)throw new FakultatifError("TAMBAHAN_HARUS_TANGGAL_MENDATANG",409);
  return validasiAlasanPerubahan(alasan,true);
}
