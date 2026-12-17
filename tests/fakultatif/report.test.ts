import assert from "node:assert/strict";
import { test } from "node:test";
import ExcelJS from "exceljs";
import { assignmentCounts, efDateKeys, reportShiftOutcome, regularAttendanceRequired, reportUserDateKey, summarizeReportShifts, type ReportShift } from "../../src/lib/fakultatif/report-rules";
import { addFakultatifReportSheets } from "../../src/lib/fakultatif/report-excel";
import type { PeriodeMode } from "../../src/lib/fakultatif/mode";

const date = (s: string) => new Date(s + "T00:00:00Z");
const period: PeriodeMode = { id: "ef", nama: "EF", tanggalMulai: date("2026-12-15"), tanggalSelesai: date("2026-12-20"), status: "PUBLISHED", batasAbsensi: "22:30" };
const base = { tanggal: "2026-12-16", today: "2026-12-16", jam: "12:00", buka: "11:00", tutup: "16:00", existing: null, izin: null } as const;

test("EF days inclusive, independent of holidays; draft/cancelled ignored", () => {
  const days = ["2026-12-14", "2026-12-15", "2026-12-20", "2026-12-21"].map(date);
  assert.deepEqual([...efDateKeys(days, [period])], ["2026-12-15", "2026-12-20"]);
  for (const status of ["DRAFT", "DIBATALKAN"] as const) assert.equal(efDateKeys(days, [{ ...period, status }]).size, 0);
  assert.throws(() => efDateKeys(days, [period, { ...period, id: "other" }]), /OVERLAP/);
});
test("regular daily obligations match scan across both dual role orders", () => {
  for (const roles of [["GURU"], ["STAFF"], ["GURU", "STAFF"], ["STAFF", "GURU"]]) assert.equal(regularAttendanceRequired(false, roles, 3), true);
  assert.equal(regularAttendanceRequired(true, ["GURU"], 0), false);
  assert.equal(regularAttendanceRequired(true, ["GURU"], 1), false);
  assert.equal(regularAttendanceRequired(true, ["STAFF"], 0), true);
  for (const roles of [["GURU", "STAFF"], ["STAFF", "GURU"]]) {
    assert.equal(regularAttendanceRequired(true, roles, 0), true);
    assert.equal(regularAttendanceRequired(true, roles, 2), false);
  }
});
test("multiple shifts are counted per user/date, not globally", () => {
  const counts = assignmentCounts([{ userId: "a", tanggal: "2026-12-16" }, { userId: "a", tanggal: "2026-12-16" }, { userId: "b", tanggal: "2026-12-17" }]);
  assert.equal(counts.get(reportUserDateKey("a", "2026-12-16")), 2);
  assert.equal(counts.get(reportUserDateKey("a", "2026-12-17")), undefined);
});
test("scan precedence, approved leave, and late status", () => {
  assert.deepEqual(reportShiftOutcome({ ...base, existing: "HADIR", izin: "SAKIT" }), { fase: "BERLANGSUNG", status: "HADIR" });
  assert.equal(reportShiftOutcome({ ...base, existing: "TERLAMBAT" }).status, "TERLAMBAT");
  assert.equal(reportShiftOutcome({ ...base, izin: "SAKIT" }).status, "SAKIT");
  assert.equal(reportShiftOutcome({ ...base, izin: "IZIN" }).status, "IZIN");
});
test("future, open, regular cutoff and 22:30 inclusive cutoff", () => {
  assert.deepEqual(reportShiftOutcome({ ...base, tanggal: "2026-12-17", izin: "IZIN" }), { fase: "MENDATANG", status: "BELUM_WAKTUNYA" });
  assert.deepEqual(reportShiftOutcome({ ...base, jam: "10:59" }), { fase: "MENDATANG", status: "BELUM_WAKTUNYA" });
  assert.deepEqual(reportShiftOutcome({ ...base, jam: "11:00" }), { fase: "BERLANGSUNG", status: "BELUM_ABSEN" });
  assert.deepEqual(reportShiftOutcome({ ...base, jam: "16:00" }), { fase: "SELESAI", status: "ALPHA" });
  assert.equal(reportShiftOutcome({ ...base, tutup: "22:30", jam: "22:30" }).fase, "BERLANGSUNG");
  assert.equal(reportShiftOutcome({ ...base, tutup: "22:30", jam: "22:31" }).status, "ALPHA");
  assert.equal(reportShiftOutcome({ ...base, tanggal: "2026-12-15" }).status, "ALPHA");
});
test("closed denominator excludes open and future even if open has scan", () => {
  const rows = [
    reportShiftOutcome({ ...base, jam: "16:00", existing: "HADIR" }),
    reportShiftOutcome({ ...base, jam: "16:00" }),
    reportShiftOutcome({ ...base, existing: "HADIR" }),
    reportShiftOutcome({ ...base, tanggal: "2026-12-17" }),
  ];
  const result = summarizeReportShifts(rows);
  assert.equal(result.total, 4);
  assert.equal(result.selesai, 2);
  assert.equal(result.hadirSelesai, 1);
  assert.equal(result.persentaseKehadiran, 50);
  assert.equal(result.HADIR, 2);
  assert.equal(result.ALPHA, 1);
  assert.equal(summarizeReportShifts(rows.slice(2)).persentaseKehadiran, null);
  assert.equal(summarizeReportShifts([]).persentaseKehadiran, null);
});
test("Excel round trip contains matching EF summary and separate assignment details", async () => {
  const fixture: ReportShift = { penugasanId: "p1", userId: "u1", nama: "Guru A", nip: "001", periodeId: "ef", periode: "EF", shiftId: "s1", shift: "Pagi", tanggal: "2026-12-15", jamMulai: "06:30", jamSelesai: "11:00", jamBukaScan: "06:30", jamTutupScan: "11:00", fase: "SELESAI", status: "HADIR", waktuScan: "2026-12-15T00:00:00Z" };
  const rows: ReportShift[] = [fixture, { ...fixture, penugasanId: "p2", shiftId: "s2", shift: "Siang", status: "ALPHA", waktuScan: null }, { ...fixture, penugasanId: "p3", shiftId: "s3", tanggal: "2026-12-20", fase: "MENDATANG", status: "BELUM_WAKTUNYA", waktuScan: null }];
  const workbook = new ExcelJS.Workbook();
  addFakultatifReportSheets(workbook, rows, { from: "2026-12-14", to: "2026-12-20", today: "2026-12-16", jam: "12:00" });
  const read = new ExcelJS.Workbook();
  await read.xlsx.load(await workbook.xlsx.writeBuffer());
  const user = read.getWorksheet("Fakultatif Pendamping")!;
  assert.equal(user.getCell("B5").value, "001");
  assert.equal(user.getCell("C5").value, 3);
  assert.equal(user.getCell("D5").value, 2);
  assert.equal(user.getCell("O5").value, .5);
  assert.equal(user.getCell("O5").numFmt, "0.00%");
  assert.equal(read.getWorksheet("Fakultatif Shift")!.rowCount, 7);
  const detail = read.getWorksheet("Detail Fakultatif")!;
  assert.equal(detail.rowCount, 7);
  assert.equal(detail.getCell("M5").value, "p1");
  assert.match(String(detail.getCell("L5").value), /07:00:00/);
  assert.equal(detail.getCell("K7").value, "BELUM_WAKTUNYA");
});
