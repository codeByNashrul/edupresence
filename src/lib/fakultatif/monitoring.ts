import { prisma } from "@/lib/prisma";
import type { Prisma } from "@/generated/prisma/client";
import { todayJakarta,timeJakarta } from "@/lib/time";
import { sendMonitoringKbmWhatsApp } from "@/lib/whatsapp";
import { getModeOperasional } from "./periode";
import { formatReminder,isDue,namaPendamping,reminderStatus } from "./monitoring-rules";

type Tx=Prisma.TransactionClient;
async function snapshot(tx:Tx,shiftId:string,now:Date){
  const tanggal=todayJakarta(now),jam=timeJakarta(now);
  const mode=await getModeOperasional(tanggal,tx);
  if(mode.mode!=="FAKULTATIF")return null;
  const shift=await tx.shiftFakultatif.findFirst({where:{id:shiftId,periodeId:mode.periode.id,tanggal,aktif:true},include:{
    penugasan:{where:{user:{aktif:true,OR:[{role:"GURU"},{rolesTambahan:{has:"GURU"}}]}},include:{
      absensi:true,user:{select:{nama:true,guru:{select:{sapaan:true}},izin:{where:{status:"APPROVED",tanggalMulai:{lte:tanggal},tanggalAkhir:{gte:tanggal}},orderBy:{createdAt:"desc"},take:1,select:{jenisIzin:true}}}}
    },orderBy:{user:{nama:"asc"}}}
  }});
  if(!shift||!shift.penugasan.length)return null;
  const rows=shift.penugasan.map(p=>({nama:namaPendamping(p.user.nama,p.user.guru?.sapaan),status:reminderStatus(p.absensi?.status??null,p.user.izin[0]?.jenisIzin??null,jam,shift.jamTutupScan)}));
  const payload={periode:mode.periode.nama,tanggal:tanggal.toISOString().slice(0,10),shift:shift.nama,mulai:shift.jamMulai,selesai:shift.jamSelesai,jam,rows};
  return {payload,pesan:formatReminder(payload),jamMonitoring:shift.jamMonitoring};
}
export async function runFakultatifMonitoring(now:Date=new Date(),dryRun=false){
  const tanggal=todayJakarta(now),jam=timeJakarta(now);
  const mode=await getModeOperasional(tanggal);
  if(mode.mode!=="FAKULTATIF")return {action:"SKIP_REGULER",results:[]};
  const shifts=await prisma.shiftFakultatif.findMany({where:{periodeId:mode.periode.id,tanggal,aktif:true},select:{id:true,jamMonitoring:true},orderBy:{jamMonitoring:"asc"}});
  if(dryRun){
    const results=await prisma.$transaction(async tx=>{
      return Promise.all(shifts.map(async s=>({shiftId:s.id,due:isDue(jam,s.jamMonitoring),snapshot:await snapshot(tx,s.id,now)})));
    },{isolationLevel:"RepeatableRead"});
    return {action:"DRY_RUN",results};
  }
  if(process.env.FAKULTATIF_MONITORING_SEND_ENABLED!=="true")return {action:"HOLD",results:[]};
  if(!process.env.FONNTE_TOKEN?.trim()||!process.env.FONNTE_KBM_GROUP_ID?.trim())throw new Error("FONNTE_BELUM_DIKONFIGURASI");
  const due=shifts.filter(s=>isDue(jam,s.jamMonitoring));
  const results=[];
  for(const s of due){
    try {
      const claimed=await prisma.$transaction(async tx=>{
        const existing=await tx.fakultatifDispatch.findUnique({where:{shiftId:s.id}});
        if(existing&&existing.status!=="READY")return {action:existing.status,id:existing.id,pesan:null};
        const current=await snapshot(tx,s.id,now);
        if(!current||!isDue(jam,current.jamMonitoring))return {action:"SKIP_SHIFT",id:null,pesan:null};
        // Snapshot and claim in one serializable transaction. No automatic retries after claim.
        const row=existing?await tx.fakultatifDispatch.update({where:{id:existing.id,status:"READY"},data:{status:"PROCESSING",attempts:{increment:1},pesan:current.pesan,payload:current.payload}}):
          await tx.fakultatifDispatch.create({data:{shiftId:s.id,status:"PROCESSING",attempts:1,pesan:current.pesan,payload:current.payload}});
        return {action:"CLAIMED",id:row.id,pesan:row.pesan};
      },{isolationLevel:"Serializable"});
      if(claimed.action!=="CLAIMED"||!claimed.id||!claimed.pesan){results.push({shiftId:s.id,action:claimed.action});continue;}
      // Unknown outcome is deliberately not retried, including network timeout.
      try{
        const response=await sendMonitoringKbmWhatsApp(claimed.pesan);
        await prisma.fakultatifDispatch.update({where:{id:claimed.id,status:"PROCESSING"},data:{status:"QUEUED",queuedAt:new Date(),providerMessageId:response.messageIds[0]===undefined?null:String(response.messageIds[0]),requestId:response.requestId===null?null:String(response.requestId),error:null}});
        results.push({shiftId:s.id,action:"QUEUED"});
      }catch{
        await prisma.fakultatifDispatch.updateMany({where:{id:claimed.id,status:"PROCESSING"},data:{status:"UNKNOWN",error:"Hasil pengiriman belum terkonfirmasi; periksa Fonnte sebelum tindakan manual."}});
        results.push({shiftId:s.id,action:"UNKNOWN"});
      }
    }catch(error){
      const code=error&&typeof error==="object"&&"code" in error?error.code:null;
      if(code==="P2002"||code==="P2034"||code==="P2025"){results.push({shiftId:s.id,action:"CONFLICT_RECHECK"});continue;}
      console.error("FAKULTATIF_MONITORING_ERROR",{shiftId:s.id,name:error instanceof Error?error.name:"UNKNOWN"});
      results.push({shiftId:s.id,action:"ERROR"});
    }
  }
  return {action:due.length?"PROCESSED":"NO_MATCH",results};
}
