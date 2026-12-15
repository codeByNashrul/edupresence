import { prisma } from "@/lib/prisma";
import { todayJakarta,timeJakarta } from "@/lib/time";
import { getModeOperasional } from "./periode";
import { namaPendamping } from "./monitoring-rules";
import { dailyFakultatifStatus,statusForDate,summarizeDaily,type DailyStatus } from "./dashboard-rules";
import { FakultatifError } from "./periode-rules";

export async function getFakultatifDashboard(userId:string,tanggal:Date,now=new Date()){
  return prisma.$transaction(async tx=>{
    const mode=await getModeOperasional(tanggal,tx);
    if(mode.mode==="REGULER")return null;
    const actor=await tx.user.findUnique({where:{id:userId},select:{aktif:true,role:true,rolesTambahan:true}});
    if(!actor?.aktif)throw new FakultatifError("AKSES_DITOLAK",403);
    const roles=[actor.role,...actor.rolesTambahan];
    const management=roles.includes("ADMIN")||roles.includes("PIMPINAN");
    const guru=roles.includes("GURU"),staff=roles.includes("STAFF");
    if(!management&&!guru&&!staff)throw new FakultatifError("AKSES_DITOLAK",403);
    const today=todayJakarta(now),jam=timeJakarta(now);
    const shifts=await tx.penugasanFakultatif.findMany({
      where:{...(management?{}:{userId}),shift:{periodeId:mode.periode.id,tanggal,aktif:true},user:{aktif:true,OR:[{role:"GURU"},{rolesTambahan:{has:"GURU"}}]}},
      include:{shift:true,absensi:true,user:{select:{nama:true,guru:{select:{sapaan:true}},izin:{where:{status:"APPROVED",tanggalMulai:{lte:tanggal},tanggalAkhir:{gte:tanggal}},select:{jenisIzin:true},orderBy:{createdAt:"desc"},take:1}}}},
      orderBy:[{shift:{jamMulai:"asc"}},{user:{nama:"asc"}}],
    });
    const rows=shifts.map(p=>{
      const status=statusForDate(p.absensi?.status??null,p.user.izin[0]?.jenisIzin??null,tanggal,today,jam,p.shift.jamTutupScan);
      return {id:p.id,shiftId:p.shiftId,userId:p.userId,tipe:"FAKULTATIF",label:"Pendampingan "+p.shift.nama,detail:p.shift.jamMulai+" – "+p.shift.jamSelesai+" WIB",status,waktuScan:p.absensi?.waktuScan??null,ruangan:p.absensi?.sumber==="QR"?"QR Absen Berangkat":null,nama:namaPendamping(p.user.nama,p.user.guru?.sapaan),shift:p.shift.nama,jamMulai:p.shift.jamMulai,jamSelesai:p.shift.jamSelesai};
    });
    const byUser=new Map<string,DailyStatus[]>();
    for(const row of rows)byUser.set(row.userId,[...(byUser.get(row.userId)??[]),row.status]);
    const guruStatuses=Array.from(byUser.values(),dailyFakultatifStatus);
    const staffStatuses:DailyStatus[]=[];
    let totalSiswa=0,siswaHadir=0,siswaTerlambat=0;
    if(management){
      const staffRows=await tx.user.findMany({where:{aktif:true,OR:[{role:"STAFF"},{rolesTambahan:{has:"STAFF"}}],id:{notIn:[...byUser.keys()]}},select:{absensi:{where:{tanggal,tipe:"BERANGKAT"},select:{status:true},orderBy:{createdAt:"desc"},take:1},izin:{where:{status:"APPROVED",tanggalMulai:{lte:tanggal},tanggalAkhir:{gte:tanggal}},select:{jenisIzin:true},orderBy:{createdAt:"desc"},take:1}}});
      for(const s of staffRows)staffStatuses.push(s.absensi[0]?.status??(s.izin[0]?.jenisIzin==="SAKIT"?"SAKIT":s.izin[0]?"IZIN":"BELUM"));
      totalSiswa=await tx.siswa.count({where:{aktif:true}});
      const siswa=await tx.absensiSiswa.findMany({where:{tanggal},select:{status:true}});
      siswaHadir=siswa.filter(s=>s.status==="HADIR").length;
      siswaTerlambat=siswa.filter(s=>s.status==="TERLAMBAT").length;
    }
    const g=summarizeDaily(management?guruStatuses:[]),s=summarizeDaily(staffStatuses),all=summarizeDaily(management?[...guruStatuses,...staffStatuses]:[]);
    return {
      modeOperasional:"FAKULTATIF" as const,tanggalDashboard:tanggal.toISOString().slice(0,10),namaPeriodeFakultatif:mode.periode.nama,
      jalurKehadiran:management?"MANAJEMEN":rows.length?"SHIFT":staff?"STAFF":"TANPA_SHIFT",
      fakultatifTargets:management?[]:rows,
      totalGuru:g.total,totalStaff:s.total,totalSiswa,totalPegawaiUnik:all.total,
      pegawaiHadirUnik:all.hadir,pegawaiTerlambatUnik:all.terlambat,pegawaiTidakHadirUnik:all.tidakHadir,pegawaiIzinUnik:all.izin,pegawaiSakitUnik:all.sakit,pegawaiAlphaUnik:all.alpha,pegawaiHadirFisikUnik:all.hadirFisik,pegawaiTercatatUnik:all.tercatat,pegawaiBelumTercatatUnik:all.belumTercatat,
      persentaseKehadiranFisik:all.persentaseKehadiranFisik,persentaseStatusTercatat:all.persentaseStatusTercatat,kehadiranPegawai:all,
      guruHadir:g.hadir,guruTerlambat:g.terlambat,guruTidakHadir:g.tidakHadir,guruIzin:g.izin,guruSakit:g.sakit,guruAlpha:g.alpha,guruTercatat:g.tercatat,guruBelumTercatat:g.belumTercatat,
      staffHadir:s.hadir,staffTerlambat:s.terlambat,staffTidakHadir:s.tidakHadir,staffIzin:s.izin,staffSakit:s.sakit,staffAlpha:s.alpha,staffTercatat:s.tercatat,staffBelumTercatat:s.belumTercatat,
      siswaHadir,siswaTerlambat,siswaTidakHadir:Math.max(totalSiswa-siswaHadir-siswaTerlambat,0),
      jadwal:management?rows.map(r=>({id:r.id,guru:r.nama,guruId:r.userId,mapel:"Pendampingan "+r.shift,kelas:r.shift,ruangan:r.ruangan??"Pendampingan",jamMulai:r.jamMulai,jamSelesai:r.jamSelesai,status:r.status,waktuScan:r.waktuScan})):[],
    };
  },{isolationLevel:"RepeatableRead"});
}
