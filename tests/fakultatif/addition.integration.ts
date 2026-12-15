import assert from "node:assert/strict";
async function main(){
  assert.equal(process.env.EDU_INTEGRATION_TEST,"1");
  assert.ok(process.env.EDU_TEST_MARKER);
  const url=new URL(process.env.DATABASE_URL??"");
  assert.equal(url.hostname,"127.0.0.1");
  assert.equal(url.pathname,"/edupresence_test");
  const {prisma}=await import("../../src/lib/prisma");
  try{
    const guard=await prisma.$queryRaw<Array<{database:string;marker:string}>>`SELECT current_database()::text AS database, marker FROM public.edu_integration_guard`;
    assert.deepEqual(guard,[{database:"edupresence_test",marker:process.env.EDU_TEST_MARKER}]);
    assert.equal(process.env.FAKULTATIF_PUBLISH_ENABLED,"true");
    const {todayJakarta}=await import("../../src/lib/time");
    const {buatPeriodeFakultatif,publikasiPeriodeFakultatif}=await import("../../src/lib/fakultatif/periode-management");
    const {buatJadwalBerulang}=await import("../../src/lib/fakultatif/bulk-management");
    const {getModeOperasional}=await import("../../src/lib/fakultatif/periode");
    const {getFakultatifDashboard}=await import("../../src/lib/fakultatif/dashboard");
    const admin="add-admin",guru="add-guru",staff="add-staff",dual="add-dual";
    await prisma.user.createMany({data:[
      {id:admin,role:"ADMIN" as const},{id:guru,role:"GURU" as const},{id:staff,role:"STAFF" as const},{id:dual,role:"STAFF" as const,rolesTambahan:["GURU" as const]}
    ].map(u=>({...u,nama:u.id,nip:u.id,password:"dummy",aktif:true}))});
    const date=(n:number)=>new Date(todayJakarta().getTime()+n*86400000);
    const day=(n:number)=>date(n).toISOString().slice(0,10);
    const p=await buatPeriodeFakultatif(admin,{nama:"Published Additions Acceptance",tanggalMulai:day(80),tanggalSelesai:day(85),batasAbsensi:"22:30"});
    const payload=(n:number,userIds=[guru,dual])=>({tanggalMulai:day(n),tanggalSelesai:day(n),shifts:[{nama:"Pagi",jamMulai:"06:30",jamSelesai:"11:00",userIds}],alasan:"Tambahan jadwal"});
    await buatJadwalBerulang(admin,p.id,payload(80));
    await publikasiPeriodeFakultatif(admin,p.id);
    const original=await prisma.shiftFakultatif.findMany({where:{periodeId:p.id},include:{penugasan:true}});
    const unchanged=async()=>assert.deepEqual(await prisma.shiftFakultatif.findMany({where:{id:original[0].id},include:{penugasan:true}}),original);
    let n=0;const pass=(s:string)=>console.log("PASS: ADD-INT-"+(++n)+" "+s);
    await assert.rejects(()=>buatJadwalBerulang(guru,p.id,payload(81)),/AKSES_DITOLAK/);
    pass("Only admin may add published roster");
    await assert.rejects(()=>buatJadwalBerulang(admin,p.id,{...payload(81),alasan:""}),/ALASAN_PERUBAHAN_WAJIB_DIISI/);
    await assert.rejects(()=>buatJadwalBerulang(admin,p.id,payload(81,[staff])),/PENUGASAN_GURU_TIDAK_VALID/);
    pass("Reason and eligible roster required");
    await assert.rejects(()=>buatJadwalBerulang(admin,p.id,payload(80)),/BULK_TANGGAL_SUDAH_TERISI/);
    await assert.rejects(()=>buatJadwalBerulang(admin,p.id,payload(86)),/SHIFT_DI_LUAR_PERIODE/);
    await unchanged();
    pass("Existing dates and dates outside period denied");
    await prisma.absensi.create({data:{userId:dual,tanggal:date(82),tipe:"BERANGKAT",status:"HADIR",sumber:"MANUAL",waktuScan:new Date(day(82)+"T07:00:00+07:00")}});
    await assert.rejects(()=>buatJadwalBerulang(admin,p.id,payload(82)),/TAMBAHAN_KONFLIK_ABSENSI/);
    pass("Existing non-leave attendance is protected");
    const result=await buatJadwalBerulang(admin,p.id,payload(81));
    assert.deepEqual(result,{jumlahShift:1,jumlahPenugasan:2});
    const current=await prisma.periodeFakultatif.findUniqueOrThrow({where:{id:p.id}});
    assert.equal(current.status,"PUBLISHED");
    assert.deepEqual(current.tanggalSelesai,p.tanggalSelesai);
    await unchanged();
    pass("New future empty date added without rewriting old schedule");
    const audit=await prisma.auditFakultatif.findFirstOrThrow({where:{periodeId:p.id,aksi:"SHIFT_TAMBAHAN_PUBLISHED"}});
    assert.equal(audit.actorId,admin);assert.equal(audit.alasan,"Tambahan jadwal");
    assert.equal((await getModeOperasional(date(81))).mode,"FAKULTATIF");
    const dashboard=await getFakultatifDashboard(dual,date(81),new Date(day(81)+"T07:00:00+07:00"));
    assert.equal(dashboard?.jalurKehadiran,"SHIFT");
    assert.equal(dashboard?.fakultatifTargets.length,1);
    pass("Audit, mode and dashboard follow added shifts");
    const concurrent=await Promise.allSettled([buatJadwalBerulang(admin,p.id,payload(83)),buatJadwalBerulang(admin,p.id,payload(83))]);
    assert.equal(concurrent.filter(x=>x.status==="fulfilled").length,1);
    assert.equal(await prisma.shiftFakultatif.count({where:{periodeId:p.id,tanggal:date(83)}}),1);
    pass("Concurrent addition cannot duplicate a date");
    await assert.rejects(()=>buatJadwalBerulang(admin,p.id,payload(81)),/BULK_TANGGAL_SUDAH_TERISI/);
    assert.equal(await prisma.shiftFakultatif.count({where:{periodeId:p.id}}),3);
    await unchanged();
    pass("Replay blocked, original data preserved");
    assert.equal(n,8);
    console.log("P10 PUBLISHED ADDITIONS INTEGRATION: 8/8 PASS");
  }finally{await prisma.$disconnect();}
}
main().catch(error=>{console.error("P10 ADDITIONS INTEGRATION FAILED",error);process.exitCode=1;});
