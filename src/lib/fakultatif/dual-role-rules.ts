import { FakultatifError } from "./periode-rules";
export function assertDualRoleDayChange(tanggal:Date,today:Date,hasStaff:boolean,changesDay:boolean){
  // Freeze daily path before the day starts, not just after the recap.
  // Same-day swap keeps each participant assigned to that date.
  if(hasStaff&&changesDay&&tanggal<=today)throw new FakultatifError("JALUR_KEHADIRAN_STAF_TERKUNCI",409);
}
