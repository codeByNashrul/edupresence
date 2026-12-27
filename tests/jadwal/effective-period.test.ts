import assert from "node:assert/strict";
import { test } from "node:test";
import type { Prisma } from "../../src/generated/prisma/client";

const base = {
  guruId: "g", kelasId: "k", mataPelajaranId: "m", ruanganId: "r",
  hari: "SENIN", jamMulai: "07:10", jamSelesai: "08:20", aktif: true,
  tahunAjaran: "2026/2027",
  guru: { id: "g", userId: "u", sapaan: null, user: { id: "u", nama: "Guru", noWa: null, aktif: true } },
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
const mock = {
  jadwal: { findMany: async ({where}: {where: Prisma.JadwalWhereInput}) => {
    queries.push(where);
    return rows.filter(row => row.aktif === where.aktif && row.hari === where.hari &&
      row.semester === where.semester && row.tahunAjaran === where.tahunAjaran);
  }},
  tukarJadwal: { findMany: async () => [] },
};
Object.assign(globalThis, { prisma: mock });

test("effective schedule used by QR, KBM and V2 report does not mix active semesters", async () => {
  const { getJadwalEfektif } = await import("../../src/lib/jadwal-efektif");
  for (const [date, id] of [["2026-12-28","old"], ["2027-01-04","new"]]) {
    const result = await getJadwalEfektif({tanggal:new Date(date+"T00:00:00Z"),userId:"u"});
    assert.deepEqual(result.map(row=>row.jadwalId),[id]);
  }
  assert.deepEqual(queries,[
    {aktif:true,hari:"SENIN",tahunAjaran:"2026/2027",semester:"GANJIL"},
    {aktif:true,hari:"SENIN",tahunAjaran:"2026/2027",semester:"GENAP"},
  ]);
});
