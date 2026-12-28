import assert from "node:assert/strict";

async function main() {
  assert.equal(process.env.EDU_INTEGRATION_TEST, "1");
  assert.ok(process.env.EDU_TEST_MARKER);
  for (const name of ["DATABASE_URL", "DIRECT_URL"]) {
    const url = new URL(process.env[name] ?? "");
    assert.equal(url.hostname, "127.0.0.1");
    assert.equal(url.pathname, "/edupresence_test");
  }
  const { prisma } = await import("../../src/lib/prisma");
  const day = (d: string) => new Date(d + "T00:00:00Z");
  const now = new Date("2026-12-28T14:00:00+07:00");
  const admin = "role-int-admin", user = "role-int-dual", guru = "role-int-guru";
  const regular = "2026-12-14", ef = "2026-12-15";
  try {
    const guard = await prisma.$queryRaw<Array<{ db: string; marker: string }>>`
      SELECT current_database()::text AS db, marker FROM public.edu_integration_guard
    `;
    assert.deepEqual(guard, [{db: "edupresence_test", marker: process.env.EDU_TEST_MARKER}]);
    if (process.argv.includes("--seed-baseline")) {
      await prisma.user.createMany({data: [
        {id: admin, nama: "Synthetic Admin", nip: admin, password: "synthetic", role: "ADMIN"},
        {id: user, nama: "Synthetic Dual", nip: user, password: "synthetic", role: "GURU", rolesTambahan: ["STAFF"]},
      ]});
      await prisma.guru.create({data: {id: guru, userId: user, sapaan: "USTADZAH"}});
      await prisma.kelas.create({data: {id:"role-int-class", nama:"Synthetic IX", tingkat:"9"}});
      await prisma.mataPelajaran.create({data: {id:"role-int-mapel", nama:"Synthetic IPA", kode:"INT"}});
      await prisma.ruangan.create({data: {id:"role-int-room", nama:"Synthetic Room", kodeQr:"INT-QR"}});
      await prisma.jadwal.create({data:{id:"role-int-old", guruId:guru, kelasId:"role-int-class", mataPelajaranId:"role-int-mapel", ruanganId:"role-int-room", hari:"SENIN", jamMulai:"07:10", jamSelesai:"08:20", semester:"GANJIL", tahunAjaran:"2026/2027"}});
      await prisma.absensi.createMany({data:[
        {id:"role-int-arrival", userId:user, tipe:"BERANGKAT", status:"HADIR", tanggal:day(regular), waktuScan:new Date(regular+"T06:50:00+07:00")},
        {id:"role-int-teaching", userId:user, tipe:"JAM_MENGAJAR", status:"HADIR", jadwalId:"role-int-old", ruanganId:"role-int-room", tanggal:day(regular), waktuScan:new Date(regular+"T07:10:00+07:00")},
      ]});
      await prisma.periodeFakultatif.create({data:{id:"role-int-ef", nama:"Synthetic EF", tanggalMulai:day(ef), tanggalSelesai:day(ef), status:"PUBLISHED"}});
      await prisma.shiftFakultatif.create({data:{id:"role-int-shift", periodeId:"role-int-ef", tanggal:day(ef), nama:"Pagi", jamMulai:"07:00", jamSelesai:"12:00", jamBukaScan:"06:45", jamBatasHadir:"07:15", jamTutupScan:"12:00", jamMonitoring:"07:15"}});
      await prisma.penugasanFakultatif.create({data:{id:"role-int-assignment", shiftId:"role-int-shift", userId:user}});
      await prisma.absensiFakultatif.create({data:{id:"role-int-ef-attendance", penugasanId:"role-int-assignment", status:"HADIR", waktuScan:new Date(ef+"T07:00:00+07:00")}});
      console.log("PASS: historical records seeded before migration");
      return;
    }
    const {changeEmployeeRoles} = await import("../../src/lib/employee-role-service");
    const {getLaporanV2} = await import("../../src/lib/laporan-v2");
    const {assertActiveGuruIds} = await import("../../src/lib/schedule-role-guard");
    const {routeScanFakultatif} = await import("../../src/lib/fakultatif/attendance");
    const {rolesOnDate, roleHistorySelect} = await import("../../src/lib/employee-role-history");
    assert.equal(await prisma.employeeRoleTransition.count(), 0);
    const read = () => getLaporanV2({periode:"custom",from:regular,to:ef,scope:"guru",userId:user}, now);
    const before = await read();
    assert.equal(before.pegawai.length, 1);
    assert.equal(before.pegawai[0].mengajar.HADIR, 1);
    assert.ok(before.fakultatif.detail.length > 0);
    const old = await prisma.absensi.findMany({where:{userId:user},orderBy:{id:"asc"}});
    const oldEf = await prisma.absensiFakultatif.findUniqueOrThrow({where:{id:"role-int-ef-attendance"}});
    const change = (actor = admin, expected: ("GURU"|"STAFF")[] = ["GURU","STAFF"]) => prisma.$transaction(
      tx => changeEmployeeRoles(tx, actor, user, ["STAFF"], expected, null, now), {isolationLevel:"Serializable"});
    await assert.rejects(() => change(user), {status:403});
    const previous = await prisma.jadwal.findUniqueOrThrow({where:{id:"role-int-old"}});
    const current = await prisma.jadwal.create({data:{guruId:guru,kelasId:previous.kelasId,mataPelajaranId:previous.mataPelajaranId,ruanganId:previous.ruanganId,hari:previous.hari,jamMulai:previous.jamMulai,jamSelesai:previous.jamSelesai,semester:"GENAP",tahunAjaran:"2026/2027"}});
    await assert.rejects(() => change(), {status:409});
    assert.equal(await prisma.employeeRoleTransition.count(), 0);
    await prisma.jadwal.update({where:{id:current.id},data:{aktif:false}});
    const futureEf = await prisma.periodeFakultatif.create({data:{nama:"Synthetic Future EF",tanggalMulai:day("2026-12-29"),tanggalSelesai:day("2026-12-29"),status:"PUBLISHED"}});
    const futureShift = await prisma.shiftFakultatif.create({data:{periodeId:futureEf.id,tanggal:day("2026-12-29"),nama:"Pagi",jamMulai:"07:00",jamSelesai:"12:00",jamBukaScan:"06:45",jamBatasHadir:"07:15",jamTutupScan:"12:00",jamMonitoring:"07:15"}});
    await prisma.penugasanFakultatif.create({data:{shiftId:futureShift.id,userId:user}});
    await assert.rejects(() => change(), {status:409});
    await prisma.shiftFakultatif.update({where:{id:futureShift.id},data:{aktif:false}});
    await change();
    await assert.rejects(() => change(), {status:409});
    const updated = await prisma.user.findUniqueOrThrow({where:{id:user},include:{guru:true,roleTransitions:roleHistorySelect}});
    assert.equal(updated.role,"STAFF");
    assert.deepEqual(updated.rolesTambahan,[]);
    assert.equal(updated.guru?.id,guru);
    assert.equal(updated.roleTransitions.length,1);
    assert.deepEqual(rolesOnDate(updated,regular),["GURU","STAFF"]);
    assert.deepEqual(rolesOnDate(updated,"2026-12-29"),["STAFF"]);
    assert.deepEqual(await prisma.absensi.findMany({where:{userId:user},orderBy:{id:"asc"}}),old);
    assert.deepEqual(await prisma.absensiFakultatif.findUniqueOrThrow({where:{id:oldEf.id}}),oldEf);
    assert.deepEqual(await prisma.jadwal.findUniqueOrThrow({where:{id:previous.id}}),previous);
    const after = await read();
    assert.deepEqual(after.pegawai,before.pegawai);
    assert.deepEqual(after.fakultatif,before.fakultatif);
    await assert.rejects(() => assertActiveGuruIds(prisma,[guru]), /bukan Guru aktif/);
    assert.equal((await routeScanFakultatif(user,"ABSEN_BERANGKAT",new Date("2026-12-29T07:00:00+07:00"))).jalur,"STAFF");
    await assert.rejects(() => getLaporanV2({periode:"custom",from:"2026-12-29",to:"2026-12-29",scope:"guru",userId:user},new Date("2026-12-29T14:00:00+07:00")), /PEGAWAI_NOT_FOUND/);
    assert.equal((await getLaporanV2({periode:"custom",from:"2026-12-29",to:"2026-12-29",scope:"staff",userId:user},new Date("2026-12-29T14:00:00+07:00"))).pegawai.length,1);
    console.log("PASS: migrated history, role transition, RBAC, stale write, schedule and EF guards, old reports, staff scan routing and new role report");
  } finally {
    await prisma.$disconnect();
  }
}
main().catch(error => { console.error(error); process.exitCode = 1; });
