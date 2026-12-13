import { FakultatifError } from "./periode-rules";
import { assertShiftBelumDibuka, shiftBertabrakan, type SlotShift } from "./shift-rules";

type SwapSlot = SlotShift & {id:string; periodeId:string; aktif:boolean; periode:{status:string}; dispatch:unknown};
export type SwapAssignment = {id:string; userId:string; versi:number; absensi:unknown; shift:SwapSlot};
export function assertSwapPair(a:SwapAssignment,b:SwapAssignment,tanggal:Date,jam:string) {
  if(a.id===b.id || a.userId===b.userId || a.shift.id===b.shift.id) throw new FakultatifError("TUKAR_PASANGAN_TIDAK_VALID",409);
  if(a.shift.periodeId!==b.shift.periodeId) throw new FakultatifError("TUKAR_BEDA_PERIODE",409);
  for(const p of [a,b]){
    if(!p.shift.aktif || p.shift.periode.status!=="PUBLISHED" || p.absensi || p.shift.dispatch) throw new FakultatifError("TUKAR_SHIFT_TERKUNCI",409);
    assertShiftBelumDibuka(p.shift,tanggal,jam);
  }
}
export function assertSwapVersions(a:SwapAssignment,b:SwapAssignment,r:{pengajuId:string;penerimaId:string;versiPengaju:number;versiPenerima:number}) {
  if(a.userId!==r.pengajuId || b.userId!==r.penerimaId || a.versi!==r.versiPengaju || b.versi!==r.versiPenerima) throw new FakultatifError("TUKAR_PENUGASAN_BERUBAH",409);
}
export function assertSwapConflicts(a:SwapAssignment,b:SwapAssignment,others:readonly {id:string;userId:string;shift:SlotShift & {id:string}}[]) {
  const rest=others.filter(p=>p.id!==a.id && p.id!==b.id);
  if(rest.some(p=>(p.userId===a.userId && (p.shift.id===b.shift.id || shiftBertabrakan(p.shift,b.shift))) || (p.userId===b.userId && (p.shift.id===a.shift.id || shiftBertabrakan(p.shift,a.shift))))) throw new FakultatifError("PENUGASAN_SHIFT_BENTROK",409);
}
export function assertSwapAction(actorId:string,r:{pengajuId:string;penerimaId:string;status:string},aksi:string){
  if(actorId!==r.pengajuId && actorId!==r.penerimaId) throw new FakultatifError("AKSES_DITOLAK",403);
  if(r.status!=="MENUNGGU") throw new FakultatifError("TUKAR_SUDAH_SELESAI",409);
  if((aksi==="BATALKAN" && actorId!==r.pengajuId) || (["SETUJUI","TOLAK"].includes(aksi) && actorId!==r.penerimaId)) throw new FakultatifError("AKSES_DITOLAK",403);
  if(!["SETUJUI","TOLAK","BATALKAN"].includes(aksi)) throw new FakultatifError("AKSI_TIDAK_VALID");
}
