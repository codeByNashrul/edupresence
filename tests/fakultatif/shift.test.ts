import assert from "node:assert/strict";
import { test } from "node:test";

import {
  validasiShift,
  validasiDaftarGuru,
  shiftBertabrakan,
  assertShiftBelumDibuka,
} from "../../src/lib/fakultatif/shift-rules";

import {
  parseTanggal,
} from "../../src/lib/fakultatif/periode-rules";

import type {
  PeriodeMode,
} from "../../src/lib/fakultatif/mode";

const periode: PeriodeMode = {
  id: "test-period",
  nama: "Fakultatif Test",
  tanggalMulai: parseTanggal("2026-12-14"),
  tanggalSelesai: parseTanggal("2026-12-20"),
  batasAbsensi: "22:30",
  status: "DRAFT",
};

const pagi = {
  nama: "Pagi",
  tanggal: "2026-12-14",
  jamMulai: "07:00",
  jamSelesai: "12:00",
  jamBukaScan: "06:45",
  jamBatasHadir: "07:30",
  jamTutupScan: "12:00",
  jamMonitoring: "07:30",
};

const siang = {
  nama: "Siang",
  tanggal: "2026-12-14",
  jamMulai: "12:00",
  jamSelesai: "17:00",
  jamBukaScan: "12:00",
  jamBatasHadir: "12:30",
  jamTutupScan: "17:00",
  jamMonitoring: "12:30",
};

const malam = {
  nama: "Malam",
  tanggal: "2026-12-14",
  jamMulai: "17:00",
  jamSelesai: "22:30",
  jamBukaScan: "17:00",
  jamBatasHadir: "17:30",
  jamTutupScan: "22:30",
  jamMonitoring: "17:30",
};

test("SH-01 Valid dynamic shifts", () => {
  for (const shift of [pagi, siang, malam]) {
    assert.equal(
      validasiShift(shift, periode).nama,
      shift.nama,
    );
  }
});

test("SH-02 Reject empty shift name", () => {
  assert.throws(
    () => validasiShift({ ...pagi, nama: " " }, periode),
    /NAMA_SHIFT_TIDAK_VALID/,
  );
});

test("SH-03 Reject date outside period", () => {
  assert.throws(
    () => validasiShift(
      { ...pagi, tanggal: "2026-12-21" },
      periode,
    ),
    /SHIFT_DI_LUAR_PERIODE/,
  );
});

test("SH-04 Reject invalid time", () => {
  assert.throws(
    () => validasiShift(
      { ...pagi, jamMulai: "07:99" },
      periode,
    ),
    /FORMAT_JAM_TIDAK_VALID/,
  );
});

test("SH-05 Reject reversed shift hours", () => {
  assert.throws(
    () => validasiShift(
      { ...pagi, jamSelesai: "06:00" },
      periode,
    ),
    /URUTAN_JAM_SHIFT_TIDAK_VALID/,
  );
});

test("SH-06 Reject invalid scan window", () => {
  assert.throws(
    () => validasiShift(
      { ...pagi, jamBukaScan: "07:15" },
      periode,
    ),
    /JENDELA_SCAN_TIDAK_VALID/,
  );
});

test("SH-07 Reject scan cutoff exceeding 22:30", () => {
  assert.throws(
    () => validasiShift(
      {
        ...malam,
        jamTutupScan: "22:31",
        jamSelesai: "22:31",
      },
      periode,
    ),
    /SHIFT_MELEBIHI_BATAS/,
  );
});

test("SH-08 Reject scan exceeding period cutoff", () => {
  assert.throws(
    () => validasiShift(
      malam,
      { ...periode, batasAbsensi: "21:00" },
    ),
    /SHIFT_MELEBIHI_BATAS/,
  );
});

test("SH-09 Reject monitoring before attendance deadline", () => {
  assert.throws(
    () => validasiShift(
      { ...pagi, jamMonitoring: "07:15" },
      periode,
    ),
    /JAM_MONITORING_TIDAK_VALID/,
  );
});

test("SH-10 Allow adjacent non-overlapping shifts", () => {
  assert.equal(
    shiftBertabrakan(
      validasiShift(pagi, periode),
      validasiShift(siang, periode),
    ),
    false,
  );
});

test("SH-11 Detect overlapping shift hours", () => {
  assert.equal(
    shiftBertabrakan(
      validasiShift(pagi, periode),
      validasiShift(
        {
          ...siang,
          jamMulai: "11:30",
          jamBukaScan: "11:30",
        },
        periode,
      ),
    ),
    true,
  );
});

test("SH-12 Detect overlapping scan windows", () => {
  assert.equal(
    shiftBertabrakan(
      validasiShift(pagi, periode),
      validasiShift(
        { ...siang, jamBukaScan: "11:45" },
        periode,
      ),
    ),
    true,
  );
});

test("SH-13 Same hours on different dates allowed", () => {
  assert.equal(
    shiftBertabrakan(
      validasiShift(pagi, periode),
      validasiShift(
        { ...pagi, tanggal: "2026-12-15" },
        periode,
      ),
    ),
    false,
  );
});

test("SH-14 Reject duplicate teacher assignment IDs", () => {
  assert.throws(
    () => validasiDaftarGuru(["guru-a", "guru-a"]),
    /GURU_DUPLIKAT/,
  );
});

test("SH-15 Accept valid teacher list", () => {
  assert.deepEqual(
    validasiDaftarGuru(["guru-a", "guru-b"]),
    ["guru-a", "guru-b"],
  );
});

test("SH-16 Reject invalid teacher ID", () => {
  assert.throws(
    () => validasiDaftarGuru([""]),
    /USER_ID_TIDAK_VALID/,
  );
});

test("SH-17 Allow shift changes before scan opens", () => {
  assert.doesNotThrow(
    () => assertShiftBelumDibuka(
      validasiShift(pagi, periode),
      parseTanggal("2026-12-14"),
      "06:44",
    ),
  );
});

test("SH-18 Reject shift changes when scan opens", () => {
  assert.throws(
    () => assertShiftBelumDibuka(
      validasiShift(pagi, periode),
      parseTanggal("2026-12-14"),
      "06:45",
    ),
    /SHIFT_SUDAH_DIBUKA/,
  );
});

test("SH-19 Reject retroactive shift changes", () => {
  assert.throws(
    () => assertShiftBelumDibuka(
      validasiShift(pagi, periode),
      parseTanggal("2026-12-15"),
      "00:00",
    ),
    /SHIFT_SUDAH_DIBUKA/,
  );
});

test("SH-20 Final 22:30 minute cannot overlap", () => {
  const a = validasiShift(malam, periode);

  assert.equal(
    shiftBertabrakan(a, {
      tanggal: a.tanggal,
      jamMulai: "22:30",
      jamSelesai: "23:00",
      jamBukaScan: "22:30",
      jamTutupScan: "22:30",
    }),
    true,
  );
});
