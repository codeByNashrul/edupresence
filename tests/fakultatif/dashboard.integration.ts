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
    const {getFakultatifDashboard}=await import("../../src/lib/fakultatif/dashboard");
    const {routeScanFakultatif}=await import("../../src/lib/fakultatif/attendance");
    const admin="p8-admin",guru="p8-guru",dual="p8-dual",idle="p8-idle",staff="p8-staff",dualIdle="p8-dual-idle";
    await prisma.user.createMany({data:[
      {id:admin,role:"ADMIN" as const},{id:guru,role:"GURU" as const},{id:dual,role:"GURU" as const,rolesTambahan:["STAFF" as const]},{id:idle,role:"GURU" as const},{id:staff,role:"STAFF" as const},{id:dualIdle,role:"STAFF" as const,rolesTambahan:["GURU" as const]}
    ].map(u=>({...u,nama:u.id,nip:u.id,password:"dummy",aktif:true}))});
    const tanggal=new Date(todayJakarta().getTime()+60*86400000),day=tanggal.toISOString().slice(0,10);
    const at=(jam:string)=>new Date(day+"T"+jam+":00+07:00");
    const p=await buatPeriodeFakultatif(admin,{nama:"P8 Dashboard",tanggalMulai:day,tanggalSelesai:day,batasAbsensi:"22:30"});
    await buatJadwalBerulang(admin,p.id,{tanggalMulai:day,tanggalSelesai:day,shifts:[
      {nama:"Pagi",jamMulai:"06:30",jamSelesai:"11:00",userIds:[guru,dual]},
      {nama:"Malam",jamMulai:"19:30",jamSelesai:"22:30",userIds:[guru]}
    ]});
    let n=0;const pass=(s:string)=>console.log("PASS: DASH-INT-"+(++n)+" "+s);
    assert.equal(await getFakultatifDashboard(admin,tanggal,at("07:00")),null);
    pass("Draft leaves regular dashboard unchanged");
    await publikasiPeriodeFakultatif(admin,p.id);
    const requireView=async(id:string,now=at("07:00"),date=tanggal)=>{const d=await getFakultatifDashboard(id,date,now);assert.ok(d);return d;};
    const mine=await requireView(guru);
    assert.equal(mine.jalurKehadiran,"SHIFT");assert.equal(mine.fakultatifTargets.length,2);assert.ok(mine.fakultatifTargets.every(t=>t.userId===guru));
    assert.equal(mine.jadwal.length,0);
    pass("Teacher sees own shifts only");
    assert.equal((await requireView(idle)).jalurKehadiran,"TANPA_SHIFT");
    assert.equal((await requireView(dualIdle)).jalurKehadiran,"STAFF");
    assert.equal((await requireView(staff)).jalurKehadiran,"STAFF");
    assert.equal((await requireView(dual)).jalurKehadiran,"SHIFT");
    pass("No assignment and dual role routing");
    const m=await requireView(admin);
    assert.equal(m.totalGuru,2);assert.equal(m.jadwal.length,3);assert.equal(m.totalPegawaiUnik,m.totalGuru+m.totalStaff);
    assert.equal(m.guruBelumTercatat,2);
    pass("Management denominator is unique assigned teachers, not shifts");
    await routeScanFakultatif(guru,"ABSEN_BERANGKAT",at("07:01"));
    await prisma.izin.create({data:{userId:dual,jenisIzin:"SAKIT",tanggalMulai:tanggal,tanggalAkhir:tanggal,keterangan:"test",status:"APPROVED"}});
    const latest=await requireView(admin,at("08:00"));
    assert.equal(latest.guruHadir,1);assert.equal(latest.guruSakit,1);assert.equal(latest.guruTercatat,2);
    assert.equal(latest.jadwal.find(j=>j.guruId===dual)?.status,"SAKIT");
    assert.equal(latest.jadwal.filter(j=>j.guruId===guru&&j.status==="BELUM").length,1);
    pass("Presence and leave counted, remaining shift still visible");
    const after=new Date(at("07:00").getTime()+86400000);
    const historical=await requireView(guru,after,tanggal);
    assert.deepEqual(historical.fakultatifTargets.map(t=>t.status),["HADIR","ALPHA"]);
    assert.equal(await getFakultatifDashboard(admin,new Date(tanggal.getTime()+86400000),after),null);
    pass("History and automatic regular restoration");
    assert.equal(n,6);
    console.log("P8 DASHBOARD INTEGRATION: 6/6 PASS");
  }finally{await prisma.$disconnect();}
}
main().catch(error=>{console.error("P8 DASHBOARD INTEGRATION FAILED",error);process.exitCode=1;});
