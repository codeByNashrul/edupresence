import assert from "node:assert/strict";
import { test } from "node:test";

import {
  assertLifecycleShift,
  assertRosterTidakBentrok,
  validasiAlasanPerubahan,
} from "../../src/lib/fakultatif/shift-rules";

import {
  parseTanggal,
} from "../../src/lib/fakultatif/periode-rules";

const hariIni = parseTanggal("2026-12-13");

const pagi = {
  tanggal: parseTanggal("2026-12-14"),
  jamMulai: "07:00",
  jamSelesai: "12:00",
  jamBukaScan: "06:45",
  jamTutupScan: "12:00",
};

const siang = {
  ...pagi,
  jamMulai: "12:00",
  jamSelesai: "17:00",
  jamBukaScan: "12:00",
  jamTutupScan: "17:00",
};

test("LIFE-01 Allow future draft shift changes", () => {
  assert.doesNotThrow(() =>
    assertLifecycleShift(
      { status: "DRAFT" },
      pagi, hariIni, "10:00", false,
    ),
  );
});

test("LIFE-02 Reject published shift deactivation", () => {
  assert.throws(
    () => assertLifecycleShift(
      { status: "PUBLISHED" },
      pagi, hariIni, "10:00", false,
    ),
    /PERIODE_BUKAN_DRAFT/,
  );
});

test("LIFE-03 Reject cancelled period changes", () => {
  assert.throws(
    () => assertLifecycleShift(
      { status: "DIBATALKAN" },
      pagi, hariIni, "10:00", false,
    ),
    /PERIODE_BUKAN_DRAFT/,
  );
});

test("LIFE-04 Reject shift with history", () => {
  assert.throws(
    () => assertLifecycleShift(
      { status: "DRAFT" },
      pagi, hariIni, "10:00", true,
    ),
    /SHIFT_MEMILIKI_RIWAYAT/,
  );
});

test("LIFE-05 Reject shift after scan opens", () => {
  assert.throws(
    () => assertLifecycleShift(
      { status: "DRAFT" },
      pagi,
      parseTanggal("2026-12-14"),
      "06:45",
      false,
    ),
    /SHIFT_SUDAH_DIBUKA/,
  );
});

test("LIFE-06 Normalize valid reason", () => {
  assert.equal(
    validasiAlasanPerubahan(
      "  Penyesuaian jadwal  ", true,
    ),
    "Penyesuaian jadwal",
  );
});

test("LIFE-07 Reject missing required reason", () => {
  assert.throws(
    () => validasiAlasanPerubahan(undefined, true),
    /ALASAN_PERUBAHAN_WAJIB_DIISI/,
  );
});

test("LIFE-08 Reject invalid reason type", () => {
  assert.throws(
    () => validasiAlasanPerubahan(123, false),
    /ALASAN_PERUBAHAN_TIDAK_VALID/,
  );
});

test("LIFE-09 Allow absent optional reason", () => {
  assert.equal(
    validasiAlasanPerubahan(undefined, false),
    undefined,
  );
});

test("LIFE-10 Reject excessively long reason", () => {
  assert.throws(
    () => validasiAlasanPerubahan(
      "x".repeat(501), true,
    ),
    /ALASAN_PERUBAHAN_WAJIB_DIISI/,
  );
});

test("LIFE-11 Allow adjacent roster assignments", () => {
  assert.doesNotThrow(() =>
    assertRosterTidakBentrok([
      { ...pagi, userIds: ["guru-a"] },
      { ...siang, userIds: ["guru-a"] },
    ]),
  );
});

test("LIFE-12 Reject overlapping roster assignments", () => {
  assert.throws(
    () => assertRosterTidakBentrok([
      { ...pagi, userIds: ["guru-a"] },
      {
        ...siang,
        jamBukaScan: "11:45",
        userIds: ["guru-a"],
      },
    ]),
    /PENUGASAN_SHIFT_BENTROK/,
  );
});

test("LIFE-13 Allow parallel shifts for different teachers", () => {
  assert.doesNotThrow(() =>
    assertRosterTidakBentrok([
      { ...pagi, userIds: ["guru-a"] },
      { ...pagi, userIds: ["guru-b"] },
    ]),
  );
});

test("LIFE-14 Allow same teacher on different dates", () => {
  assert.doesNotThrow(() =>
    assertRosterTidakBentrok([
      { ...pagi, userIds: ["guru-a"] },
      {
        ...pagi,
        tanggal: parseTanggal("2026-12-15"),
        userIds: ["guru-a"],
      },
    ]),
  );
});
