import assert from "node:assert/strict";

async function main() {
  assert.equal(process.env.EDU_INTEGRATION_TEST, "1");
  assert.ok(process.env.EDU_TEST_MARKER);
  const url = new URL(process.env.DATABASE_URL ?? "");
  assert.equal(url.hostname, "127.0.0.1");
  assert.equal(url.pathname, "/edupresence_test");
  const { prisma } = await import("../../src/lib/prisma");
  try {
    const guard = await prisma.$queryRaw<Array<{database:string;marker:string}>>`SELECT current_database()::text AS database, marker FROM public.edu_integration_guard`;
    assert.deepEqual(guard,[{database:"edupresence_test",marker:process.env.EDU_TEST_MARKER}]);
    assert.equal(process.env.FAKULTATIF_PUBLISH_ENABLED,"true");
    const { todayJakarta } = await import("../../src/lib/time");
    const { buatPeriodeFakultatif, publikasiPeriodeFakultatif } = await import("../../src/lib/fakultatif/periode-management");
    const { buatJadwalBerulang } = await import("../../src/lib/fakultatif/bulk-management");
    const { routeScanFakultatif, targetFakultatif } = await import("../../src/lib/fakultatif/attendance");
    const admin="p4-admin",guru="p4-guru",dual="p4-dual",staff="p4-staff",idle="p4-idle",inactive="p4-inactive",dualIdle="p4-dual-idle";
    const fixtures = [
      {id:admin,role:"ADMIN" as const},{id:guru,role:"GURU" as const},
      {id:dual,role:"STAFF" as const,rolesTambahan:["GURU" as const]},
      {id:staff,role:"STAFF" as const},{id:idle,role:"GURU" as const},
      {id:inactive,role:"GURU" as const,aktif:false},
      {id:dualIdle,role:"GURU" as const,rolesTambahan:["STAFF" as const]},
    ];
    await prisma.user.createMany({data:fixtures.map(f=>({nama:f.id,nip:f.id,password:"dummy",aktif:true,...f}))});
    const tanggal = new Date(todayJakarta().getTime()+30*86400000).toISOString().slice(0,10);
    const at=(jam:string)=>new Date(tanggal+"T"+jam+":00+07:00");
    const p = await buatPeriodeFakultatif(admin,{nama:"P4 QR acceptance",tanggalMulai:tanggal,tanggalSelesai:tanggal,batasAbsensi:"22:30"});
    await buatJadwalBerulang(admin,p.id,{tanggalMulai:tanggal,tanggalSelesai:tanggal,shifts:[
      {nama:"Pagi",jamMulai:"06:30",jamSelesai:"11:00",userIds:[guru,dual]},
      {nama:"Siang",jamMulai:"11:00",jamSelesai:"16:00",userIds:[guru]},
      {nama:"Malam",jamMulai:"19:30",jamSelesai:"22:30",userIds:[guru]},
    ]});
    const qr="ABSEN_BERANGKAT";
    let count=0;
    function pass(label:string){console.log("PASS: QR-"+(++count)+" "+label);}
    assert.equal((await routeScanFakultatif(guru,qr,at("06:30"))).jalur,"REGULER");
    pass("Draft does not intercept regular attendance");
    await publikasiPeriodeFakultatif(admin,p.id);
    assert.equal((await targetFakultatif(guru,at("06:30"))).targets?.length,3);
    assert.equal((await targetFakultatif(idle,at("06:30"))).targets?.length,0);
    pass("Only assigned guru receives shift targets");
    assert.equal((await routeScanFakultatif(staff,qr,at("07:00"))).jalur,"STAFF");
    assert.equal((await routeScanFakultatif(dualIdle,qr,at("07:00"))).jalur,"STAFF");
    assert.equal((await targetFakultatif(dual,at("07:00"))).jalur,"SHIFT");
    pass("Staff fallback and dual role priority");
    await assert.rejects(()=>routeScanFakultatif(idle,qr,at("06:30")),/Tidak ada penugasan/);
    await assert.rejects(()=>routeScanFakultatif(inactive,qr,at("06:30")),/Akun tidak aktif/);
    await assert.rejects(()=>routeScanFakultatif(guru,"ABSEN_PULANG",at("06:30")),/Gunakan QR/);
    pass("Invalid actors and QR denied");
    const morning=await routeScanFakultatif(guru,qr,at("07:00"));
    assert.equal(morning.hasil?.status,"HADIR");
    assert.equal(morning.hasil?.namaShift,"Pagi");
    await assert.rejects(()=>routeScanFakultatif(guru,qr,at("07:01")),/sudah tercatat/);
    pass("Morning attendance and duplicate rejection");
    const noon=await routeScanFakultatif(guru,qr,at("11:00"));
    assert.equal(noon.hasil?.namaShift,"Siang");
    await assert.rejects(()=>routeScanFakultatif(guru,qr,at("17:00")),/di luar waktu/);
    pass("Adjacent shifts and closed gap");
    await assert.rejects(()=>routeScanFakultatif(guru,qr,at("22:31")),/di luar waktu/);
    const night=await routeScanFakultatif(guru,qr,at("22:30"));
    assert.equal(night.hasil?.status,"HADIR");
    assert.equal(night.hasil?.namaShift,"Malam");
    pass("Final minute recorded HADIR, after cutoff denied");
    const races=await Promise.allSettled([routeScanFakultatif(dual,qr,at("07:01")),routeScanFakultatif(dual,qr,at("07:01"))]);
    assert.equal(races.filter(r=>r.status==="fulfilled").length,1);
    const winner=races.find(r=>r.status==="fulfilled");
    assert.equal(winner?.value.hasil?.status,"HADIR");
    assert.equal(await prisma.absensiFakultatif.count({where:{penugasan:{userId:dual}}}),1);
    pass("Concurrent scans persist exactly once");
    const targets=(await targetFakultatif(guru,at("22:31"))).targets;
    assert.deepEqual(targets?.map(t=>t.status),["HADIR","HADIR","HADIR"]);
    assert.equal(await prisma.absensi.count({where:{userId:{in:[guru,dual]}}}),0);
    pass("Targets reflect scan and no regular duplicate records");
    const tomorrow=new Date(at("07:00").getTime()+86400000);
    assert.equal((await routeScanFakultatif(guru,qr,tomorrow)).jalur,"REGULER");
    pass("Automatic return to regular mode");
    assert.equal(count,10);
    console.log("P4 QR INTEGRATION: 10/10 PASS");
  } finally {await prisma.$disconnect();}
}
main().catch(error=>{console.error("P4 QR INTEGRATION FAILED",error);process.exitCode=1;});
