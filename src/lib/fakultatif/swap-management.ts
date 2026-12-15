import type { Prisma } from "@/generated/prisma/client";
import { prisma } from "@/lib/prisma";
import { todayJakarta,timeJakarta } from "@/lib/time";
import { FakultatifError } from "./periode-rules";
import { wajibId,wajibTeks } from "./api-rules";
import { assertDualRoleDayChange } from "./dual-role-rules";
import { assertSwapPair,assertSwapVersions,assertSwapConflicts,assertSwapAction,type SwapAssignment } from "./swap-rules";

type Tx=Prisma.TransactionClient;
const assignmentInclude={shift:{include:{periode:{select:{status:true}},dispatch:{select:{id:true}}}},absensi:{select:{id:true}}} satisfies Prisma.PenugasanFakultatifInclude;
const guruWhere={aktif:true,OR:[{role:"GURU" as const},{rolesTambahan:{has:"GURU" as const}}]};
async function assertGuru(tx:Tx,ids:string[]){
  if(await tx.user.count({where:{...guruWhere,id:{in:ids}}})!==ids.length) throw new FakultatifError("AKSES_DITOLAK",403);
}
async function pair(tx:Tx,aId:string,bId:string){
  const [a,b]=await Promise.all([tx.penugasanFakultatif.findUnique({where:{id:aId},include:assignmentInclude}),tx.penugasanFakultatif.findUnique({where:{id:bId},include:assignmentInclude})]);
  if(!a||!b) throw new FakultatifError("PENUGASAN_TIDAK_DITEMUKAN",404);
  return [a,b] as const;
}
function checkPair(a:SwapAssignment,b:SwapAssignment,now:Date){
  assertSwapPair(a,b,todayJakarta(now),timeJakarta(now));
}
async function checkDestination(tx:Tx,a:SwapAssignment,b:SwapAssignment){
  const others=await tx.penugasanFakultatif.findMany({where:{userId:{in:[a.userId,b.userId]},shift:{periodeId:a.shift.periodeId,aktif:true,tanggal:{in:[a.shift.tanggal,b.shift.tanggal]}}},select:{id:true,userId:true,shift:true}});
  assertSwapConflicts(a,b,others);
  const izin=await tx.izin.findFirst({where:{status:"APPROVED",OR:[
    {userId:a.userId,tanggalMulai:{lte:b.shift.tanggal},tanggalAkhir:{gte:b.shift.tanggal}},
    {userId:b.userId,tanggalMulai:{lte:a.shift.tanggal},tanggalAkhir:{gte:a.shift.tanggal}},
  ]},select:{id:true}});
  if(izin) throw new FakultatifError("TUKAR_TUJUAN_MEMILIKI_IZIN",409);
  // On a day already in progress, avoid changing a dual-role user's attendance path after a regular scan.
  if(a.shift.tanggal.getTime()!==b.shift.tanggal.getTime()){
    const dual=await tx.user.count({where:{id:{in:[a.userId,b.userId]},OR:[{role:"STAFF"},{rolesTambahan:{has:"STAFF"}}]}});
    const today=todayJakarta();
    assertDualRoleDayChange(a.shift.tanggal,today,dual>0,true);
    assertDualRoleDayChange(b.shift.tanggal,today,dual>0,true);
    const regular=await tx.absensi.findFirst({where:{userId:{in:[a.userId,b.userId]},tanggal:{in:[a.shift.tanggal,b.shift.tanggal]},tipe:{in:["BERANGKAT","PULANG"]},user:{OR:[{role:"STAFF"},{rolesTambahan:{has:"STAFF"}}]}},select:{id:true}});
    if(regular) throw new FakultatifError("TUKAR_KEHADIRAN_STAF_SUDAH_TERCATAT",409);
  }
}
function snapshot(a:SwapAssignment,b:SwapAssignment){
  return {pengaju:{id:a.id,userId:a.userId,versi:a.versi,shiftId:a.shift.id},penerima:{id:b.id,userId:b.userId,versi:b.versi,shiftId:b.shift.id}};
}
export async function ajukanTukarShift(actorId:string,body:Record<string,unknown>){
  const aId=wajibId(body.penugasanPengajuId), bId=wajibId(body.penugasanPenerimaId), alasan=wajibTeks(body.alasan);
  return prisma.$transaction(async tx=>{
    const [a,b]=await pair(tx,aId,bId);
    if(a.userId!==actorId) throw new FakultatifError("AKSES_DITOLAK",403);
    checkPair(a,b,new Date());
    await assertGuru(tx,[a.userId,b.userId]);
    await checkDestination(tx,a,b);
    const pending=await tx.tukarShiftFakultatif.findFirst({where:{status:"MENUNGGU",OR:[{penugasanPengajuId:{in:[a.id,b.id]}},{penugasanPenerimaId:{in:[a.id,b.id]}}]},select:{id:true}});
    if(pending) throw new FakultatifError("TUKAR_MASIH_MENUNGGU",409);
    checkPair(a,b,new Date());
    const r=await tx.tukarShiftFakultatif.create({data:{pengajuId:a.userId,penerimaId:b.userId,penugasanPengajuId:a.id,penugasanPenerimaId:b.id,versiPengaju:a.versi,versiPenerima:b.versi,alasan}});
    await tx.auditFakultatif.create({data:{periodeId:a.shift.periodeId,actorId,aksi:"TUKAR_SHIFT_DIAJUKAN",entityType:"TUKAR_SHIFT",entityId:r.id,alasan,sesudah:snapshot(a,b)}});
    return r;
  },{isolationLevel:"Serializable"});
}
export async function tanggapiTukarShift(actorId:string,id:string,body:Record<string,unknown>){
  const aksi=wajibTeks(body.aksi,20);
  const catatan=body.catatan===undefined||body.catatan===""?undefined:wajibTeks(body.catatan);
  return prisma.$transaction(async tx=>{
    await assertGuru(tx,[actorId]);
    const r=await tx.tukarShiftFakultatif.findUnique({where:{id}});
    if(!r) throw new FakultatifError("TUKAR_TIDAK_DITEMUKAN",404);
    assertSwapAction(actorId,r,aksi);
    const [a,b]=await pair(tx,r.penugasanPengajuId,r.penugasanPenerimaId);
    const sebelum=snapshot(a,b);
    let status:"DISETUJUI"|"DITOLAK"|"DIBATALKAN"|"KEDALUWARSA"=aksi==="BATALKAN"?"DIBATALKAN":"DITOLAK";
    let sesudah=sebelum;
    if(aksi==="SETUJUI"){
      try{checkPair(a,b,new Date());assertSwapVersions(a,b,r);}
      catch(e){if(!(e instanceof FakultatifError))throw e;status="KEDALUWARSA";}
      if(status!=="KEDALUWARSA"){
        await assertGuru(tx,[a.userId,b.userId]);
        await checkDestination(tx,a,b);
        checkPair(a,b,new Date());
        const first=await tx.penugasanFakultatif.update({where:{id:a.id,versi:a.versi,userId:a.userId},data:{userId:b.userId,versi:{increment:1}}});
        const second=await tx.penugasanFakultatif.update({where:{id:b.id,versi:b.versi,userId:b.userId},data:{userId:a.userId,versi:{increment:1}}});
        sesudah=snapshot({...a,...first},{...b,...second});
        status="DISETUJUI";
      }
    }
    const now=new Date();
    const result=await tx.tukarShiftFakultatif.update({where:{id,status:"MENUNGGU"},data:{status,catatanTanggapan:catatan,...(aksi==="BATALKAN"?{dibatalkanAt:now}:{ditanggapiAt:now})}});
    await tx.auditFakultatif.create({data:{periodeId:a.shift.periodeId,actorId,aksi:"TUKAR_SHIFT_"+status,entityType:"TUKAR_SHIFT",entityId:id,alasan:catatan,sebelum:{...sebelum,status:r.status},sesudah:{...sesudah,status}}});
    return result;
  },{isolationLevel:"Serializable"});
}
const slotSelect={id:true,userId:true,user:{select:{nama:true,guru:{select:{sapaan:true}}}},shift:{select:{id:true,nama:true,periodeId:true,tanggal:true,jamMulai:true,jamSelesai:true,jamBukaScan:true}}} satisfies Prisma.PenugasanFakultatifSelect;
export async function daftarTukarShift(actorId:string){
  return prisma.$transaction(async tx=>{
    const actor=await tx.user.findUnique({where:{id:actorId},select:{aktif:true,role:true,rolesTambahan:true}});
    if(!actor?.aktif) throw new FakultatifError("AKSES_DITOLAK",403);
    const roles=[actor.role,...actor.rolesTambahan];
    const guru=roles.includes("GURU"),management=roles.includes("ADMIN")||roles.includes("PIMPINAN");
    if(!guru&&!management) throw new FakultatifError("AKSES_DITOLAK",403);
    const now=new Date(),tanggal=todayJakarta(now),jam=timeJakarta(now);
    const assignments=guru?await tx.penugasanFakultatif.findMany({where:{user:guruWhere,absensi:{is:null},shift:{aktif:true,periode:{status:"PUBLISHED"},dispatch:{is:null},tanggal:{gte:tanggal}}},select:slotSelect,orderBy:[{shift:{tanggal:"asc"}},{shift:{jamMulai:"asc"}},{user:{nama:"asc"}}]}):[];
    const available=assignments.filter(p=>p.shift.tanggal>tanggal || p.shift.jamBukaScan>jam);
    const history=await tx.tukarShiftFakultatif.findMany({where:management?{}:{OR:[{pengajuId:actorId},{penerimaId:actorId}]},select:{id:true,status:true,alasan:true,catatanTanggapan:true,pengajuId:true,penerimaId:true,createdAt:true,pengaju:{select:{nama:true}},penerima:{select:{nama:true}},penugasanPengaju:{select:{shift:{select:{nama:true,tanggal:true,jamMulai:true,jamSelesai:true}}}},penugasanPenerima:{select:{shift:{select:{nama:true,tanggal:true,jamMulai:true,jamSelesai:true}}}}},orderBy:{createdAt:"desc"},take:100});
    return {actorId,guru,management,saya:available.filter(p=>p.userId===actorId),kandidat:available.filter(p=>p.userId!==actorId),history};
  },{isolationLevel:"RepeatableRead"});
}
