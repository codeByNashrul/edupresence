import assert from "node:assert/strict";
import { test } from "node:test";

import {
  parseTanggal,
  validasiPeriode,
  validasiPublikasi,
  validasiPembatalan,
  assertPeriodeDraft,
} from "../../src/lib/fakultatif/periode-rules";

import type { PeriodeMode } from "../../src/lib/fakultatif/mode";

const hariIni = parseTanggal("2026-12-13");

const input = {
  nama: "Efektif Fakultatif",
  tanggalMulai: "2026-12-14",
  tanggalSelesai: "2026-12-20",
  batasAbsensi: "22:30",
};

const periode: PeriodeMode = {
  id: "periode-test",
  ...validasiPeriode(input, hariIni),
  status: "DRAFT",
};

const shift = {
  tanggal: parseTanggal("2026-12-14"),
  jamBukaScan: "06:45",
  jamTutupScan: "12:00",
  jumlahPenugasan: 2,
  aktif: true,
};

test("PER-01 Valid period", () => {
  assert.equal(
    validasiPeriode(input, hariIni).nama,
    input.nama,
  );
});

test("PER-02 Reject empty name", () => {
  assert.throws(
    () => validasiPeriode({ ...input, nama: " " }, hariIni),
    /NAMA_PERIODE_TIDAK_VALID/,
  );
});

test("PER-03 Reject impossible date", () => {
  assert.throws(
    () => parseTanggal("2026-02-30"),
    /TANGGAL_TIDAK_VALID/,
  );
});

test("PER-04 Reject past start date", () => {
  assert.throws(
    () => validasiPeriode(
      { ...input, tanggalMulai: "2026-12-12" },
      hariIni,
    ),
    /PERIODE_MASA_LALU/,
  );
});

test("PER-05 Reject reversed dates", () => {
  assert.throws(
    () => validasiPeriode(
      { ...input, tanggalSelesai: "2026-12-13" },
      hariIni,
    ),
    /URUTAN_TANGGAL_TIDAK_VALID/,
  );
});

test("PER-06 Reject cutoff after 22:30", () => {
  assert.throws(
    () => validasiPeriode(
      { ...input, batasAbsensi: "22:31" },
      hariIni,
    ),
    /BATAS_ABSENSI_TIDAK_VALID/,
  );
});

test("PER-07 Reject invalid time format", () => {
  assert.throws(
    () => validasiPeriode(
      { ...input, batasAbsensi: "22:60" },
      hariIni,
    ),
    /BATAS_ABSENSI_TIDAK_VALID/,
  );
});

test("PER-08 Published period cannot be edited", () => {
  assert.throws(
    () => assertPeriodeDraft(
      { ...periode, status: "PUBLISHED" },
    ),
    /PERIODE_BUKAN_DRAFT/,
  );
});

test("PER-09 Publish valid draft", () => {
  assert.doesNotThrow(
    () => validasiPublikasi(
      periode, [shift], hariIni, "10:00",
    ),
  );
});

test("PER-10 Reject publication without shifts", () => {
  assert.throws(
    () => validasiPublikasi(
      periode, [], hariIni, "10:00",
    ),
    /SHIFT_BELUM_TERSEDIA/,
  );
});

test("PER-11 Reject publication with unassigned shift", () => {
  assert.throws(
    () => validasiPublikasi(
      periode,
      [{ ...shift, jumlahPenugasan: 0 }],
      hariIni,
      "10:00",
    ),
    /SHIFT_BELUM_MEMILIKI_GURU/,
  );
});

test("PER-12 Reject shift outside period", () => {
  assert.throws(
    () => validasiPublikasi(
      periode,
      [{ ...shift, tanggal: parseTanggal("2026-12-21") }],
      hariIni,
      "10:00",
    ),
    /SHIFT_DI_LUAR_PERIODE/,
  );
});

test("PER-13 Reject shift exceeding period cutoff", () => {
  assert.throws(
    () => validasiPublikasi(
      { ...periode, batasAbsensi: "11:00" },
      [shift],
      hariIni,
      "10:00",
    ),
    /SHIFT_MELEBIHI_BATAS/,
  );
});

test("PER-14 Same-day publication before scan opens", () => {
  assert.doesNotThrow(
    () => validasiPublikasi(
      periode,
      [shift],
      parseTanggal("2026-12-14"),
      "06:44",
    ),
  );
});

test("PER-15 Reject publication when scan already opens", () => {
  assert.throws(
    () => validasiPublikasi(
      periode,
      [shift],
      parseTanggal("2026-12-14"),
      "06:45",
    ),
    /SHIFT_SUDAH_DIBUKA/,
  );
});

test("PER-16 Allow draft cancellation", () => {
  assert.doesNotThrow(
    () => validasiPembatalan(periode, hariIni),
  );
});

test("PER-17 Allow future published period cancellation", () => {
  assert.doesNotThrow(
    () => validasiPembatalan(
      { ...periode, status: "PUBLISHED" },
      hariIni,
    ),
  );
});

test("PER-18 Reject active period cancellation", () => {
  assert.throws(
    () => validasiPembatalan(
      { ...periode, status: "PUBLISHED" },
      parseTanggal("2026-12-15"),
    ),
    /PERIODE_TIDAK_DAPAT_DIBATALKAN/,
  );
});

test("PER-19 Reject historical period cancellation", () => {
  assert.throws(
    () => validasiPembatalan(
      { ...periode, status: "PUBLISHED" },
      parseTanggal("2026-12-21"),
    ),
    /PERIODE_TIDAK_DAPAT_DIBATALKAN/,
  );
});

test("PER-20 Inactive shifts cannot satisfy publication", () => {
  assert.throws(
    () => validasiPublikasi(
      periode,
      [{ ...shift, aktif: false }],
      hariIni,
      "10:00",
    ),
    /SHIFT_BELUM_TERSEDIA/,
  );
});
