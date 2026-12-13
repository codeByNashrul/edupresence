import assert from "node:assert/strict";

async function main() {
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
    const {ajukanTukarShift,tanggapiTukarShift,daftarTukarShift}=await import("../../src/lib/fakultatif/swap-management");
    const {targetFakultatif,routeScanFakultatif}=await import("../../src/lib/fakultatif/attendance");
    const admin="p5-admin",a="p5-a",b="p5-b",c="p5-c",staff="p5-staff";
    await prisma.user.createMany({data:[{id:admin,role:"ADMIN" as const},{id:a,role:"GURU" as const},{id:b,role:"GURU" as const},{id:c,role:"GURU" as const},{id:staff,role:"STAFF" as const}].map(u=>({...u,nama:u.id,nip:u.id,password:"dummy",aktif:true}))});
    const date=(offset:number)=>new Date(todayJakarta().getTime()+offset*86400000).toISOString().slice(0,10);
    const from=date(40),to=date(41);
    const p=await buatPeriodeFakultatif(admin,{nama:"P5 exchange acceptance",tanggalMulai:from,tanggalSelesai:to,batasAbsensi:"22:30"});
    await buatJadwalBerulang(admin,p.id,{tanggalMulai:from,tanggalSelesai:to,shifts:[
      {nama:"Pagi",jamMulai:"06:30",jamSelesai:"11:00",userIds:[a,c]},
      {nama:"Malam",jamMulai:"19:30",jamSelesai:"22:30",userIds:[b]},
    ]});
    const rows=await prisma.penugasanFakultatif.findMany({where:{shift:{periodeId:p.id}},include:{shift:true}});
    const find=(userId:string,tanggal:string)=>{const r=rows.find(x=>x.userId===userId&&x.shift.tanggal.toISOString().slice(0,10)===tanggal);assert.ok(r);return r;};
    const a1=find(a,from),b2=find(b,to),a2=find(a,to),b1=find(b,from);
    const body={penugasanPengajuId:a1.id,penugasanPenerimaId:b2.id,alasan:"Tukar hari"};
    let passed=0;
    const pass=(s:string)=>console.log("PASS: SWAP-INT-"+(++passed)+" "+s);
    await assert.rejects(()=>ajukanTukarShift(a,body),/TERKUNCI/);
    pass("Draft cannot be exchanged");
    await publikasiPeriodeFakultatif(admin,p.id);
    await assert.rejects(()=>ajukanTukarShift(c,body),/AKSES_DITOLAK/);
    await assert.rejects(()=>daftarTukarShift(staff),/AKSES_DITOLAK/);
    pass("Ownership and staff RBAC");
    const r=await ajukanTukarShift(a,body);
    assert.equal(r.status,"MENUNGGU");
    assert.equal((await prisma.penugasanFakultatif.findUniqueOrThrow({where:{id:a1.id}})).userId,a);
    await assert.rejects(()=>ajukanTukarShift(a,body),/MASIH_MENUNGGU/);
    pass("Pending request does not change ownership; duplicate denied");
    assert.ok((await daftarTukarShift(b)).history.some(x=>x.id===r.id));
    assert.ok(!(await daftarTukarShift(c)).history.some(x=>x.id===r.id));
    await assert.rejects(()=>tanggapiTukarShift(a,r.id,{aksi:"SETUJUI"}),/AKSES_DITOLAK/);
    pass("Only recipient approves, third-party history hidden");
    const approved=await tanggapiTukarShift(b,r.id,{aksi:"SETUJUI"});
    assert.equal(approved.status,"DISETUJUI");
    assert.equal((await prisma.penugasanFakultatif.findUniqueOrThrow({where:{id:a1.id}})).userId,b);
    assert.equal((await prisma.penugasanFakultatif.findUniqueOrThrow({where:{id:b2.id}})).userId,a);
    assert.equal((await prisma.penugasanFakultatif.findUniqueOrThrow({where:{id:a1.id}})).versi,a1.versi+1);
    await assert.rejects(()=>tanggapiTukarShift(b,r.id,{aksi:"SETUJUI"}),/SUDAH_SELESAI/);
    pass("Atomic exchange, version increment, no replay");
    const at=new Date(to+"T19:30:00+07:00");
    assert.ok((await targetFakultatif(a,at)).targets?.some(x=>x.penugasanId===b2.id));
    assert.equal((await routeScanFakultatif(a,"ABSEN_BERANGKAT",at)).hasil?.status,"HADIR");
    pass("QR and targets follow new owner");
    const r2=await ajukanTukarShift(a,{penugasanPengajuId:a2.id,penugasanPenerimaId:b1.id,alasan:"Uji batal"});
    assert.equal((await tanggapiTukarShift(a,r2.id,{aksi:"BATALKAN"})).status,"DIBATALKAN");
    pass("Cancellation preserves assignment");
    assert.ok(await prisma.auditFakultatif.count({where:{entityId:r.id,aksi:"TUKAR_SHIFT_DISETUJUI"}}));
    pass("Approval audited");
    assert.equal(passed,8);
    console.log("P5 SWAP INTEGRATION: 8/8 PASS");
  }finally{await prisma.$disconnect();}
}
main().catch(e=>{console.error("P5 SWAP INTEGRATION FAILED",e);process.exitCode=1;});
