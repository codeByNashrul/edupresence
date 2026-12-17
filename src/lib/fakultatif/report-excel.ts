import type ExcelJS from "exceljs";
import { groupReportShifts, summarizeReportShifts, type ReportShift } from "./report-rules";

const labels = ["Penugasan", "Selesai", "Berlangsung", "Mendatang", "Hadir", "Terlambat", "Izin", "Sakit", "Alpha", "Belum Absen", "Belum Waktunya", "Hadir (selesai)", "% Hadir (selesai)"];
const values = (s: ReturnType<typeof summarizeReportShifts>) => [
  s.total, s.selesai, s.berlangsung, s.mendatang, s.HADIR, s.TERLAMBAT, s.IZIN, s.SAKIT, s.ALPHA,
  s.BELUM_ABSEN, s.BELUM_WAKTUNYA, s.hadirSelesai,
  s.persentaseKehadiran === null ? null : s.persentaseKehadiran / 100,
];
export function addFakultatifReportSheets(workbook: ExcelJS.Workbook, rows: readonly ReportShift[], range: {from: string; to: string; today: string; jam: string}) {
  function sheet(name: string, headers: string[], widths: number[]) {
    const ws = workbook.addWorksheet(name, { views: [{ state: "frozen", ySplit: 4 }] });
    ws.columns = headers.map((_, i) => ({ width: widths[i] ?? 16 }));
    ws.mergeCells(1, 1, 1, headers.length);
    ws.getCell("A1").value = `${name} · ${range.from} s.d. ${range.to}`;
    ws.getCell("A1").font = { bold: true, size: 15 };
    ws.mergeCells(2, 1, 2, headers.length);
    ws.getCell("A2").value = `Per ${range.today} ${range.jam} WIB · Persentase: hadir/terlambat pada penugasan selesai saja; status lain mencakup semua penugasan.`;
    ws.addRow([]);
    const header = ws.addRow(headers);
    header.eachCell(cell => {
      cell.font = { bold: true, color: { argb: "FFFFFFFF" } };
      cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FF4F46E5" } };
      cell.alignment = { wrapText: true, vertical: "middle" };
    });
    header.height = 32;
    return ws;
  }
  const users = sheet("Fakultatif Pendamping", ["Pendamping", "NIP", ...labels], [30, 18]);
  for (const { first, summary } of groupReportShifts(rows, "userId")) {
    users.addRow([first.nama, first.nip, ...values(summary)]);
  }
  users.autoFilter = { from: { row: 4, column: 1 }, to: { row: 4, column: 2 + labels.length } };
  const total = users.addRow(["TOTAL", null, ...values(summarizeReportShifts(rows))]);
  total.font = { bold: true };
  users.getColumn(2 + labels.length).numFmt = "0.00%";

  const shifts = sheet("Fakultatif Shift", ["Periode", "Tanggal", "Shift", "Mulai", "Selesai Shift", ...labels], [30, 15, 25, 12, 14]);
  for (const { first, summary } of groupReportShifts(rows, "shiftId")) {
    shifts.addRow([first.periode, first.tanggal, first.shift, first.jamMulai, first.jamSelesai, ...values(summary)]);
  }
  shifts.autoFilter = { from: { row: 4, column: 1 }, to: { row: 4, column: 5 + labels.length } };
  shifts.getColumn(5 + labels.length).numFmt = "0.00%";

  const detail = sheet("Detail Fakultatif", ["Periode", "Tanggal", "Shift", "Mulai", "Selesai Shift", "Pendamping", "NIP", "Buka Scan", "Tutup Scan", "Fase", "Status", "Waktu Scan WIB", "ID Penugasan"], [30, 15, 25, 12, 14, 30, 18, 14, 14, 17, 18, 25, 30]);
  for (const row of rows) {
    const scan = row.waktuScan ? new Intl.DateTimeFormat("sv-SE", { timeZone: "Asia/Jakarta", dateStyle: "short", timeStyle: "medium" }).format(new Date(row.waktuScan)) : null;
    detail.addRow([row.periode, row.tanggal, row.shift, row.jamMulai, row.jamSelesai, row.nama, row.nip, row.jamBukaScan, row.jamTutupScan, row.fase, row.status, scan, row.penugasanId]);
  }
  detail.autoFilter = { from: "A4", to: "M4" };
}
