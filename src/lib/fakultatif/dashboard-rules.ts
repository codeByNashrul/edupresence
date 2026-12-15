import { reminderStatus } from "./monitoring-rules";
export type DailyStatus="HADIR"|"TERLAMBAT"|"IZIN"|"SAKIT"|"ALPHA"|"BELUM";
export function dailyFakultatifStatus(statuses:readonly DailyStatus[]):DailyStatus {
  // Physical presence counts a person once, not once per shift.
  if(statuses.some(s=>s==="HADIR"||s==="TERLAMBAT"))return "HADIR";
  if(statuses.includes("BELUM")||statuses.length===0)return "BELUM";
  if(statuses.includes("ALPHA"))return "ALPHA";
  if(statuses.includes("SAKIT"))return "SAKIT";
  return "IZIN";
}
export function statusForDate(existing:string|null,izin:string|null,tanggal:Date,today:Date,jam:string,tutup:string):DailyStatus{
  return reminderStatus(existing,izin,tanggal<today?"23:59":tanggal>today?"00:00":jam,tutup);
}
export function summarizeDaily(statuses:readonly DailyStatus[]){
  const count=(s:DailyStatus)=>statuses.filter(x=>x===s).length;
  const total=statuses.length,hadir=count("HADIR"),terlambat=count("TERLAMBAT"),izin=count("IZIN"),sakit=count("SAKIT"),alpha=count("ALPHA"),belumTercatat=count("BELUM");
  const hadirFisik=hadir+terlambat,tercatat=total-belumTercatat;
  return {total,hadir,terlambat,izin,sakit,alpha,hadirFisik,tercatat,belumTercatat,tidakHadir:total-hadirFisik,persentaseKehadiranFisik:total?Math.round(hadirFisik/total*100):0,persentaseStatusTercatat:total?Math.round(tercatat/total*100):0};
}
