import assert from "node:assert/strict";
import { test } from "node:test";
import type { Role, Prisma } from "../../src/generated/prisma/client";

const date = (s: string) => new Date(s + "T00:00:00Z");
const now = new Date("2026-12-16T12:00:00+07:00");
const from = "2026-12-14", to = "2026-12-20";
const employee = (id: string, role: Role, rolesTambahan: Role[] = [], aktif = true, roleTransitions: {id:number;tanggal:Date;beforeRoles:Role[];afterRoles:Role[]}[] = []) => ({ id, nama: id, nip: id, role, rolesTambahan, aktif, roleTransitions });
const employees = [
  employee("guru", "GURU"), employee("idle", "GURU"), employee("dual", "STAFF", ["GURU"]),
  employee("dual-idle", "GURU", ["STAFF"]), employee("staff", "STAFF"), employee("inactive", "GURU", [], false),
  employee("admin", "ADMIN"), employee("pimpinan", "PIMPINAN"), employee("staff-manager", "STAFF", ["PIMPINAN"]),
  employee("revoked", "GURU"), employee("inactive-admin", "ADMIN", [], false),
];
const period = { id: "ef", nama: "EF", status: "PUBLISHED", tanggalMulai: date("2026-12-15"), tanggalSelesai: date(to), batasAbsensi: "22:30" };
const draft = { ...period, id: "draft", status: "DRAFT" };
const makeAssignment = (id: string, userId: string, tanggal: string, jamMulai: string, jamSelesai: string, status: string | null = null, p = period, aktif = true) => ({
  id, userId, shiftId: id + "-shift",
  shift: { id: id + "-shift", nama: id, tanggal: date(tanggal), periodeId: p.id, periode: p, jamMulai, jamSelesai, jamBukaScan: jamMulai, jamTutupScan: jamSelesai, aktif },
  absensi: status ? { status, waktuScan: new Date(tanggal + "T" + jamMulai + ":00+07:00") } : null,
});
const assignments = [
  makeAssignment("past-scan", "guru", "2026-12-15", "06:30", "11:00", "HADIR"),
  makeAssignment("past-absence", "guru", "2026-12-15", "11:00", "16:00"),
  makeAssignment("holiday-leave", "dual", "2026-12-15", "11:00", "16:00"),
  makeAssignment("today-dual", "dual", "2026-12-16", "11:00", "16:00"),
  makeAssignment("future-sunday", "guru", "2026-12-20", "06:30", "11:00"),
  makeAssignment("ignore-draft", "guru", "2026-12-16", "06:30", "11:00", null, draft),
  makeAssignment("ignore-disabled", "dual-idle", "2026-12-16", "06:30", "11:00", null, period, false),
  makeAssignment("ignore-inactive", "inactive", "2026-12-16", "06:30", "11:00"),
];
const jadwalDays: string[] = [];
const roles = (u: typeof employees[number]) => [u.role, ...u.rolesTambahan];
const record = (userId: string, tanggal: string, status = "HADIR") => ({ userId, tanggal: date(tanggal), status, waktuScan: new Date(tanggal + "T07:00:00+07:00") });

// A read-only fixture at the Prisma boundary. No real connection or credentials.
const mock = {
  user: {
    findMany: async ({ where }: { where: Prisma.UserWhereInput }) => employees.filter(u => u.aktif && (!where.id || where.id === u.id) && u.id !== "revoked" && u.id !== "staff-manager" &&
      (JSON.stringify(where.OR).includes('"GURU"') && roles(u).includes("GURU") || JSON.stringify(where.OR).includes('"STAFF"') && roles(u).includes("STAFF"))),
    findUnique: async ({ where }: { where: {id: string} }) => employees.find(u => u.id === where.id) ?? null,
  },
  periodeFakultatif: { findMany: async ({where}: {where: {status: string; tanggalMulai: {lte: Date}; tanggalSelesai: {gte: Date}}}) => {
    assert.equal(where.status, "PUBLISHED");
    return [period, draft].filter(p => p.status === where.status && p.tanggalMulai <= where.tanggalMulai.lte && p.tanggalSelesai >= where.tanggalSelesai.gte);
  }},
  penugasanFakultatif: { findMany: async ({where}: {where: {userId: {in: string[]}; user: {aktif: boolean}; shift: {aktif: boolean; periodeId: {in: string[]}; tanggal: {gte: Date; lte: Date}}}}) => {
    assert.equal(where.shift.aktif, true); assert.equal(where.user.aktif, true);
    return assignments.filter(a => where.userId.in.includes(a.userId) && a.shift.aktif && where.shift.periodeId.in.includes(a.shift.periodeId) && a.shift.tanggal >= where.shift.tanggal.gte && a.shift.tanggal <= where.shift.tanggal.lte);
  }},
  kalenderAkademik: { findMany: async () => [{ id: "holiday", judul: "Libur", tipe: "LIBUR_SEKOLAH", tanggalMulai: date("2026-12-15"), tanggalSelesai: date("2026-12-15") }] },
  absensi: { findMany: async ({where}: {where: {tipe: string; userId: {in: string[]}}}) => where.tipe === "BERANGKAT" ? [
    record("guru", from), record("guru", "2026-12-16"), record("dual", "2026-12-16"), record("staff", "2026-12-16"), record("dual-idle", "2026-12-16"),
  ].filter(r => where.userId.in.includes(r.userId)) : [] },
  izin: { findMany: async ({where}: {where: {userId: {in: string[]}; status: string}}) => {
    assert.equal(where.status, "APPROVED");
    return [{ id: "leave", userId: "dual", jenisIzin: "SAKIT", tanggalMulai: date("2026-12-15"), tanggalAkhir: date("2026-12-15"), createdAt: date(from) }].filter(r => where.userId.in.includes(r.userId));
  }},
  jadwal: { findMany: async () => [{
    id: "kbm", guruId: "g", kelasId: "k", mataPelajaranId: "m", ruanganId: "r", hari: "SENIN", jamMulai: "07:00", jamSelesai: "08:00", tahunAjaran: "2026/2027", semester: "GANJIL", aktif: true,
    guru: { id: "g", userId: "guru", sapaan: null, user: { id: "guru", nama: "guru", noWa: null, aktif: true } },
    kelas: {id: "k", nama: "Kelas"}, mataPelajaran: {id: "m", nama: "Mapel"}, ruangan: {id: "r", nama: "Ruang"},
  }] },
  tukarJadwal: { findMany: async ({where}: {where: {OR: [{tanggalJadwalPengaju: Date}]}}) => { jadwalDays.push(where.OR[0].tanggalJadwalPengaju.toISOString().slice(0, 10)); return []; } },
  $transaction: async (fn: (tx: unknown) => Promise<unknown>, options: {isolationLevel: string}) => { assert.equal(options.isolationLevel, "RepeatableRead"); return fn(mock); },
};
Object.assign(globalThis, { prisma: mock });

test("V2 mixed range: shift-specific source, no regular double count, holidays, KBM and Sunday", async () => {
  const { getLaporanV2 } = await import("../../src/lib/laporan-v2");
  const report = await getLaporanV2({ periode: "mingguan", tanggal: "2026-12-16" }, now);
  assert.equal(report.period.to, to);
  assert.deepEqual(jadwalDays, [from]);
  const find = (id: string) => report.pegawai.find(p => p.userId === id)!;
  assert.equal(find("guru").kehadiran.hariKerjaSeharusnya, 1);
  assert.equal(find("idle").kehadiran.hariKerjaSeharusnya, 1);
  assert.equal(find("dual").kehadiran.hariKerjaSeharusnya, 1);
  assert.equal(find("dual-idle").kehadiran.hariKerjaSeharusnya, 2);
  assert.equal(find("staff").kehadiran.hariKerjaSeharusnya, 2);
  assert.equal(report.summary.pegawai.kewajibanKehadiran, 7);
  assert.equal(find("guru").mengajar.pertemuanTerjadwal, 1);
  assert.equal(report.fakultatif.summary.total, 5);
  assert.equal(report.fakultatif.summary.selesai, 3);
  assert.equal(report.fakultatif.summary.persentaseKehadiran, 33.33);
  assert.equal(report.fakultatif.detail.find(r => r.penugasanId === "today-dual")?.status, "BELUM_ABSEN");
  assert.equal(report.fakultatif.detail.find(r => r.penugasanId === "holiday-leave")?.status, "SAKIT");
  assert.equal(report.fakultatif.detail.find(r => r.penugasanId === "future-sunday")?.status, "BELUM_WAKTUNYA");
  assert.equal(report.fakultatif.detail.find(r => r.penugasanId === "past-absence")?.status, "ALPHA");
});
test("V2 scope and employee filters apply to both regular and EF", async () => {
  const { getLaporanV2 } = await import("../../src/lib/laporan-v2");
  const report = await getLaporanV2({ periode: "custom", from, to, scope: "staff", userId: "dual" }, now);
  assert.deepEqual(report.pegawai.map(u => u.userId), ["dual"]);
  assert.equal(report.fakultatif.summary.total, 2);
  assert.ok(report.fakultatif.detail.every(r => r.userId === "dual"));
  assert.equal(report.summary.pegawai.kewajibanKehadiran, 1);
  await assert.rejects(getLaporanV2({ periode: "custom", from, to, scope: "staff", userId: "guru" }, now), /PEGAWAI_NOT_FOUND/);
});
test("future-only EF range has schedule but no expected regular obligation", async () => {
  const { getLaporanV2 } = await import("../../src/lib/laporan-v2");
  const report = await getLaporanV2({ periode: "harian", tanggal: to }, now);
  assert.equal(report.period.effectiveTo, null);
  assert.equal(report.summary.pegawai.kewajibanKehadiran, 0);
  assert.equal(report.fakultatif.summary.total, 1);
  assert.equal(report.fakultatif.summary.persentaseKehadiran, null);
});
test("shared RBAC checks live employee roles, inactive/revoked users and parent sessions", async () => {
  const { reportAccessStatus } = await import("../../src/lib/report-access");
  assert.equal(await reportAccessStatus(null), 401);
  for (const id of ["admin", "pimpinan", "staff-manager"]) assert.equal(await reportAccessStatus({user:{id, role:"STAFF"}}), 200);
  for (const id of ["guru", "staff", "revoked", "inactive-admin", "missing"]) assert.equal(await reportAccessStatus({user:{id, role:"ADMIN"}}), 403);
  assert.equal(await reportAccessStatus({user:{id:"admin",role:"ORTU"}}), 403);
});

test("demoted teacher remains in historic EF and KBM reports, but not future Guru scope", async () => {
  const {getLaporanV2}=await import("../../src/lib/laporan-v2");
  const target=employees.find(u=>u.id==="guru")!;
  target.role="STAFF";
  target.roleTransitions=[{id:1,tanggal:date("2026-12-17"),beforeRoles:["GURU"],afterRoles:["STAFF"]}];
  try {
    const historical=await getLaporanV2({periode:"custom",from:"2026-12-14",to:"2026-12-16",scope:"guru",userId:"guru"},new Date("2026-12-19T12:00:00+07:00"));
    assert.equal(historical.pegawai[0].mengajar.pertemuanTerjadwal,1);
    assert.equal(historical.fakultatif.summary.total,2);
    assert.deepEqual(historical.pegawai[0].roles,{guru:true,staff:false});
    const next=await getLaporanV2({periode:"harian",tanggal:"2026-12-18",scope:"staff",userId:"guru"},new Date("2026-12-19T12:00:00+07:00"));
    assert.deepEqual(next.pegawai[0].roles,{guru:false,staff:true});
    assert.equal(next.pegawai[0].kehadiran.hariKerjaSeharusnya,1);
    assert.equal(next.fakultatif.summary.total,0);
    await assert.rejects(getLaporanV2({periode:"harian",tanggal:"2026-12-18",scope:"guru",userId:"guru"},new Date("2026-12-19T12:00:00+07:00")),/PEGAWAI_NOT_FOUND/);
  } finally {target.role="GURU";target.roleTransitions=[];}
});
