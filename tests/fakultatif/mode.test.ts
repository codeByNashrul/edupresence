import assert from "node:assert/strict";
import { test } from "node:test";

import { todayJakarta } from "../../src/lib/time";

import {
  resolveModeOperasional,
  getKebijakanOperasional,
  type PeriodeMode,
} from "../../src/lib/fakultatif/mode";

function tanggal(value: string): Date {
  return new Date(`${value}T00:00:00.000Z`);
}

const periode: PeriodeMode = {
  id: "periode-test",
  nama: "Efektif Fakultatif Test",
  tanggalMulai: tanggal("2026-12-14"),
  tanggalSelesai: tanggal("2026-12-20"),
  batasAbsensi: "22:30",
  status: "PUBLISHED",
};

test("MODE-01 No period defaults to REGULER", () => {
  const result = resolveModeOperasional(
    tanggal("2026-12-14"),
    [],
  );

  assert.equal(result.mode, "REGULER");
  assert.equal(result.periode, null);
});

test("MODE-02 Draft period remains REGULER", () => {
  const result = resolveModeOperasional(
    tanggal("2026-12-14"),
    [{ ...periode, status: "DRAFT" }],
  );

  assert.equal(result.mode, "REGULER");
});

test("MODE-03 Future period remains REGULER", () => {
  assert.equal(
    resolveModeOperasional(
      tanggal("2026-12-13"),
      [periode],
    ).mode,
    "REGULER",
  );
});

test("MODE-04 First day activates FAKULTATIF", () => {
  const result = resolveModeOperasional(
    tanggal("2026-12-14"),
    [periode],
  );

  assert.equal(result.mode, "FAKULTATIF");
  assert.equal(result.periode?.id, periode.id);
});

test("MODE-05 Active period returns FAKULTATIF", () => {
  assert.equal(
    resolveModeOperasional(
      tanggal("2026-12-17"),
      [periode],
    ).mode,
    "FAKULTATIF",
  );
});

test("MODE-06 Last day remains FAKULTATIF", () => {
  assert.equal(
    resolveModeOperasional(
      tanggal("2026-12-20"),
      [periode],
    ).mode,
    "FAKULTATIF",
  );
});

test("MODE-07 Automatically returns to REGULER", () => {
  assert.equal(
    resolveModeOperasional(
      tanggal("2026-12-21"),
      [periode],
    ).mode,
    "REGULER",
  );
});

test("MODE-08 Cancelled period remains REGULER", () => {
  assert.equal(
    resolveModeOperasional(
      tanggal("2026-12-15"),
      [{ ...periode, status: "DIBATALKAN" }],
    ).mode,
    "REGULER",
  );
});

test("MODE-09 Overlapping published periods fail", () => {
  assert.throws(
    () =>
      resolveModeOperasional(
        tanggal("2026-12-15"),
        [
          periode,
          { ...periode, id: "periode-lain" },
        ],
      ),
    /PERIODE_FAKULTATIF_OVERLAP/,
  );
});

test("MODE-10 Draft overlap does not activate", () => {
  assert.equal(
    resolveModeOperasional(
      tanggal("2026-12-15"),
      [
        periode,
        {
          ...periode,
          id: "draft",
          status: "DRAFT",
        },
      ],
    ).mode,
    "FAKULTATIF",
  );
});

test("MODE-11 Jakarta midnight activates period", () => {
  const before = todayJakarta(
    new Date("2026-12-13T16:59:59Z"),
  );

  const after = todayJakarta(
    new Date("2026-12-13T17:00:00Z"),
  );

  assert.equal(
    resolveModeOperasional(before, [periode]).mode,
    "REGULER",
  );

  assert.equal(
    resolveModeOperasional(after, [periode]).mode,
    "FAKULTATIF",
  );
});

test("MODE-12 Jakarta midnight ends period", () => {
  const before = todayJakarta(
    new Date("2026-12-20T16:59:59Z"),
  );

  const after = todayJakarta(
    new Date("2026-12-20T17:00:00Z"),
  );

  assert.equal(
    resolveModeOperasional(before, [periode]).mode,
    "FAKULTATIF",
  );

  assert.equal(
    resolveModeOperasional(after, [periode]).mode,
    "REGULER",
  );
});

test("MODE-13 Regular policy", () => {
  assert.deepEqual(
    getKebijakanOperasional("REGULER"),
    {
      monitoringKbm: true,
      absensiJamMengajar: true,
      tukarJadwalMengajar: true,
      monitoringFakultatif: false,
      absensiShift: false,
      tukarShift: false,
      absensiStaff: true,
    },
  );
});

test("MODE-14 Fakultatif policy", () => {
  assert.deepEqual(
    getKebijakanOperasional("FAKULTATIF"),
    {
      monitoringKbm: false,
      absensiJamMengajar: false,
      tukarJadwalMengajar: false,
      monitoringFakultatif: true,
      absensiShift: true,
      tukarShift: true,
      absensiStaff: true,
    },
  );
});

test("MODE-15 Reject non-normalized date", () => {
  assert.throws(
    () =>
      resolveModeOperasional(
        new Date("2026-12-14T07:00:00Z"),
        [periode],
      ),
    /TANGGAL_OPERASIONAL_TIDAK_VALID/,
  );
});

test("MODE-16 Reject invalid date", () => {
  assert.throws(
    () =>
      resolveModeOperasional(
        new Date("invalid"),
        [],
      ),
    /TANGGAL_OPERASIONAL_TIDAK_VALID/,
  );
});
