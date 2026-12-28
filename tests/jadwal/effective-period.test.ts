import assert from "node:assert/strict";
import { test } from "node:test";
import type { Prisma } from "../../src/generated/prisma/client";

const base = {
  guruId: "g", kelasId: "k", mataPelajaranId: "m", ruanganId: "r",
  hari: "SENIN", jamMulai: "07:10", jamSelesai: "08:20", aktif: true,
  tahunAjaran: "2026/2027",
  guru: { id: "g", userId: "u", sapaan: null, user: { id: "u", nama: "Guru", noWa: null, aktif: true, role: "GURU", rolesTambahan: [] } },
  kelas: { id: "k", nama: "IX-A" },
  mataPelajaran: { id: "m", nama: "IPA" },
  ruangan: { id: "r", nama: "Kelas IX-A" },
};
const rows = [
  {...base, id:"old", semester:"GANJIL"},
  {...base, id:"new", semester:"GENAP"},
  {...base, id:"wrong-year", semester:"GENAP", tahunAjaran:"2025/2026"},
  {...base, id:"inactive", semester:"GENAP", aktif:false},
];
const queries: Prisma.JadwalWhereInput[] = [];
let markers: {id:string;tanggalMulai:Date}[]=[];
const mock = {
  jadwal: { findMany: async ({where}: {where: Prisma.JadwalWhereInput}) => {
    queries.push(where);
    return rows.filter(row => row.aktif === where.aktif && row.hari === where.hari &&
      row.semester === where.semester && row.tahunAjaran === where.tahunAjaran);
  }},
  tukarJadwal: { findMany: async () => [] },
  kalenderAkademik: { findMany: async () => markers },
};
Object.assign(globalThis, { prisma: mock });

test("effective schedule used by QR, KBM and V2 report does not mix active semesters", async () => {
  const { getJadwalEfektif } = await import("../../src/lib/jadwal-efektif");
  for (const [date, id] of [["2026-12-21","old"], ["2026-12-28","new"], ["2027-01-04","new"]]) {
    const result = await getJadwalEfektif({tanggal:new Date(date+"T00:00:00Z"),userId:"u"});
    assert.deepEqual(result.map(row=>row.jadwalId),[id]);
  }
  assert.deepEqual(queries,[
    {aktif:true,hari:"SENIN",tahunAjaran:"2026/2027",semester:"GANJIL"},
    {aktif:true,hari:"SENIN",tahunAjaran:"2026/2027",semester:"GENAP"},
    {aktif:true,hari:"SENIN",tahunAjaran:"2026/2027",semester:"GENAP"},
  ]);
});

test("persisted semester marker is read by the effective schedule, without data changes", async () => {
  const { getJadwalEfektif } = await import("../../src/lib/jadwal-efektif");
  markers=[{id:"academic-start:2026:GENAP",tanggalMulai:new Date("2027-01-04T00:00:00Z")}];
  const prior=await getJadwalEfektif({tanggal:new Date("2026-12-28T00:00:00Z"),userId:"u"});
  const after=await getJadwalEfektif({tanggal:new Date("2027-01-04T00:00:00Z"),userId:"u"});
  assert.deepEqual(prior.map(row=>row.jadwalId),["old"]);
  assert.deepEqual(after.map(row=>row.jadwalId),["new"]);
  markers=[];
});

test("retained profile is excluded from live KBM and kept for historical reporting",async()=>{
  const {getJadwalEfektif}=await import("../../src/lib/jadwal-efektif");
  base.guru.user.role="STAFF";
  try {
    const tanggal=new Date("2026-12-21T00:00:00Z");
    assert.equal((await getJadwalEfektif({tanggal})).length,0);
    assert.deepEqual((await getJadwalEfektif({tanggal,historicalReport:true})).map(r=>r.jadwalId),["old"]);
  } finally {base.guru.user.role="GURU";}
});
