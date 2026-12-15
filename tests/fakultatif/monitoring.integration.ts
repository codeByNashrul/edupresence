import assert from "node:assert/strict";
async function main(){
  assert.equal(process.env.EDU_INTEGRATION_TEST,"1");
  assert.ok(process.env.EDU_TEST_MARKER);
  const url=new URL(process.env.DATABASE_URL??"");
  assert.equal(url.hostname,"127.0.0.1");
  assert.equal(url.pathname,"/edupresence_test");
  const {prisma}=await import("../../src/lib/prisma");
  const originalFetch=globalThis.fetch;
  let sends=0;
  try{
    const guard=await prisma.$queryRaw<Array<{database:string;marker:string}>>`SELECT current_database()::text AS database, marker FROM public.edu_integration_guard`;
    assert.deepEqual(guard,[{database:"edupresence_test",marker:process.env.EDU_TEST_MARKER}]);
    assert.equal(process.env.FAKULTATIF_PUBLISH_ENABLED,"true");
    // Never contact external provider in this test.
    let fail=false;
    globalThis.fetch=async (input,init)=>{
      assert.equal(String(input),"https://api.fonnte.com/send");
      assert.equal(init?.method,"POST");
      sends++;
      if(fail)throw new Error("Simulated network timeout");
      return new Response(JSON.stringify({status:true,id:["test-id"],requestid:"test-request"}),{status:200,headers:{"Content-Type":"application/json"}});
    };
    process.env.FONNTE_TOKEN="test-not-real";
    process.env.FONNTE_KBM_GROUP_ID="test-not-real";
    const {todayJakarta}=await import("../../src/lib/time");
    const {buatPeriodeFakultatif,publikasiPeriodeFakultatif}=await import("../../src/lib/fakultatif/periode-management");
    const {buatJadwalBerulang}=await import("../../src/lib/fakultatif/bulk-management");
    const {runFakultatifMonitoring}=await import("../../src/lib/fakultatif/monitoring");
    const {buildStaffAttendanceRecap}=await import("../../src/lib/rekap-kehadiran-staff");
    const {processMonitoringKbmDispatch}=await import("../../src/lib/monitoring-kbm-dispatch");
    const {routeScanFakultatif}=await import("../../src/lib/fakultatif/attendance");
    const admin="p6-admin",guru="p6-guru",dual="p6-dual",staff="p6-staff",idle="p6-idle",sick="p6-sick",leave="p6-leave";
    await prisma.user.createMany({data:[
      {id:admin,role:"ADMIN" as const},{id:guru,role:"GURU" as const},{id:dual,role:"STAFF" as const,rolesTambahan:["GURU" as const]},
      {id:staff,role:"STAFF" as const},{id:idle,role:"GURU" as const,rolesTambahan:["STAFF" as const]},{id:sick,role:"GURU" as const},{id:leave,role:"GURU" as const}
    ].map(x=>({...x,nama:x.id,nip:x.id,password:"dummy",aktif:true}))});
    const tanggal=new Date(todayJakarta().getTime()+50*86400000);
    const day=tanggal.toISOString().slice(0,10);
    const at=(jam:string)=>new Date(day+"T"+jam+":00+07:00");
    const p=await buatPeriodeFakultatif(admin,{nama:"P6 Monitoring acceptance",tanggalMulai:day,tanggalSelesai:day,batasAbsensi:"22:30"});
    await buatJadwalBerulang(admin,p.id,{tanggalMulai:day,tanggalSelesai:day,shifts:[{nama:"Pagi",jamMulai:"06:30",jamSelesai:"11:00",userIds:[guru,dual,sick,leave]},{nama:"Malam",jamMulai:"19:30",jamSelesai:"22:30",userIds:[guru]}]});
    let passed=0;
    const pass=(label:string)=>console.log("PASS: MON-INT-"+(++passed)+" "+label);
    assert.equal((await runFakultatifMonitoring(at("07:00"),true)).action,"SKIP_REGULER");
    pass("Draft stays regular");
    await publikasiPeriodeFakultatif(admin,p.id);
    const regular=await prisma.monitoringKbmDispatch.create({data:{tanggal,hari:"SENIN",label:"Jam 1 - 2",jamMulai:"07:10",jamSelesai:"08:20",midpoint:"07:45",pesan:"MUST NOT SEND",payload:{},status:"READY"}});
    assert.equal((await processMonitoringKbmDispatch(regular.id)).action,"SKIP_FAKULTATIF");
    assert.equal(sends,0);
    pass("KBM dispatch is guarded");
    const recap=await buildStaffAttendanceRecap(tanggal);
    assert.ok(recap.staff.some(s=>s.nama===staff));
    assert.ok(recap.staff.some(s=>s.nama===idle));
    assert.ok(!recap.staff.some(s=>s.nama===dual));
    pass("Staff recap excludes assigned dual role only");
    await prisma.izin.createMany({data:[{userId:sick,jenisIzin:"SAKIT",tanggalMulai:tanggal,tanggalAkhir:tanggal,keterangan:"test",status:"APPROVED"},{userId:leave,jenisIzin:"IZIN",tanggalMulai:tanggal,tanggalAkhir:tanggal,keterangan:"test",status:"APPROVED"}]});
    await routeScanFakultatif(guru,"ABSEN_BERANGKAT",at("06:31"));
    const preview=await runFakultatifMonitoring(at("07:00"),true);
    const morning=preview.results.find(x=>"snapshot" in x&&x.snapshot?.payload.shift==="Pagi");
    assert.ok(morning&&"snapshot" in morning&&morning.snapshot);
    const rows=morning.snapshot.payload.rows;
    assert.equal(rows.find(x=>x.nama===guru)?.status,"HADIR");
    assert.equal(rows.find(x=>x.nama===dual)?.status,"BELUM");
    assert.equal(rows.find(x=>x.nama===sick)?.status,"SAKIT");
    assert.equal(rows.find(x=>x.nama===leave)?.status,"IZIN");
    assert.equal(sends,0);
    assert.equal(await prisma.fakultatifDispatch.count({where:{shift:{periodeId:p.id}}}),0);
    pass("Dry run includes actual roster, attendance and leave, no writes/sends");
    process.env.FAKULTATIF_MONITORING_SEND_ENABLED="false";
    assert.equal((await runFakultatifMonitoring(at("07:00"))).action,"HOLD");
    assert.equal(sends,0);
    pass("Send flag default hold");
    process.env.FAKULTATIF_MONITORING_SEND_ENABLED="true";
    await Promise.all([runFakultatifMonitoring(at("07:00")),runFakultatifMonitoring(at("07:00"))]);
    await runFakultatifMonitoring(at("07:01"));
    assert.equal(sends,1);
    assert.equal(await prisma.fakultatifDispatch.count({where:{shift:{periodeId:p.id},status:"QUEUED"}}),1);
    pass("Concurrent and repeated cron sends once");
    fail=true;
    await runFakultatifMonitoring(at("20:00"));
    await runFakultatifMonitoring(at("20:01"));
    assert.equal(sends,2);
    assert.equal(await prisma.fakultatifDispatch.count({where:{shift:{periodeId:p.id},status:"UNKNOWN"}}),1);
    pass("Uncertain provider outcome not retried");
    const after=new Date(tanggal.getTime()+86400000);
    assert.equal((await runFakultatifMonitoring(new Date(at("07:00").getTime()+86400000))).action,"SKIP_REGULER");
    assert.ok((await buildStaffAttendanceRecap(after)).staff.some(s=>s.nama===dual));
    pass("Automatic regular mode and staff roster restoration");
    assert.equal(passed,8);
    console.log("P6 MONITORING INTEGRATION: 8/8 PASS");
  }finally{globalThis.fetch=originalFetch;await prisma.$disconnect();}
}
main().catch(error=>{console.error("P6 MONITORING INTEGRATION FAILED",error);process.exitCode=1;});
