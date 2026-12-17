import { jalurAbsensi, statusTargetShift } from "./attendance-rules";
import { resolveModeOperasional, type PeriodeMode } from "./mode";

export type ReportShiftStatus = "HADIR" | "TERLAMBAT" | "IZIN" | "SAKIT" | "ALPHA" | "BELUM_ABSEN" | "BELUM_WAKTUNYA";
export type ReportShiftPhase = "SELESAI" | "BERLANGSUNG" | "MENDATANG";

export type ReportShift = {
  penugasanId: string;
  userId: string;
  nama: string;
  nip: string;
  periodeId: string;
  periode: string;
  shiftId: string;
  shift: string;
  tanggal: string;
  jamMulai: string;
  jamSelesai: string;
  jamBukaScan: string;
  jamTutupScan: string;
  status: ReportShiftStatus;
  fase: ReportShiftPhase;
  waktuScan: string | null;
};

export function efDateKeys(dates: readonly Date[], periods: readonly PeriodeMode[]) {
  return new Set(dates.filter(date => resolveModeOperasional(date, periods).mode === "FAKULTATIF").map(date => date.toISOString().slice(0, 10)));
}

export const reportUserDateKey = (userId: string, tanggal: string) => `${userId}:${tanggal}`;

export function assignmentCounts(rows: readonly { userId: string; tanggal: string }[]) {
  const counts = new Map<string, number>();
  for (const row of rows) {
    const key = reportUserDateKey(row.userId, row.tanggal);
    counts.set(key, (counts.get(key) ?? 0) + 1);
  }
  return counts;
}

export function regularAttendanceRequired(ef: boolean, roles: readonly string[], shifts: number) {
  const path = jalurAbsensi(ef ? "FAKULTATIF" : "REGULER", true, roles, shifts);
  return path === "REGULER" || path === "STAFF";
}

export function reportShiftOutcome(input: {
  tanggal: string; today: string; jam: string; buka: string; tutup: string;
  existing: Exclude<ReportShiftStatus, "BELUM_ABSEN" | "BELUM_WAKTUNYA"> | null;
  izin: "IZIN" | "SAKIT" | null;
}): { fase: ReportShiftPhase; status: ReportShiftStatus } {
  const { tanggal, today, jam, buka, tutup, existing, izin } = input;
  const closed = tanggal < today || (tanggal === today && jam >= tutup && !(tutup === "22:30" && jam === tutup));
  const future = tanggal > today || (tanggal === today && jam < buka);
  const fase = closed ? "SELESAI" : future ? "MENDATANG" : "BERLANGSUNG";
  if (tanggal > today) return { fase, status: "BELUM_WAKTUNYA" };
  const status = statusTargetShift(existing, izin, tanggal < today ? "23:59" : jam, tutup);
  if (status === "BELUM") return { fase, status: future ? "BELUM_WAKTUNYA" : "BELUM_ABSEN" };
  return { fase, status: status as ReportShiftStatus };
}

export function summarizeReportShifts(rows: readonly Pick<ReportShift, "status" | "fase">[]) {
  const counts = { HADIR: 0, TERLAMBAT: 0, IZIN: 0, SAKIT: 0, ALPHA: 0, BELUM_ABSEN: 0, BELUM_WAKTUNYA: 0 };
  let selesai = 0, berlangsung = 0, mendatang = 0, hadirSelesai = 0;
  for (const row of rows) {
    counts[row.status]++;
    if (row.fase === "SELESAI") {
      selesai++;
      if (row.status === "HADIR" || row.status === "TERLAMBAT") hadirSelesai++;
    } else if (row.fase === "BERLANGSUNG") berlangsung++;
    else mendatang++;
  }
  return {
    total: rows.length, selesai, berlangsung, mendatang, ...counts,
    hadirSelesai,
    persentaseKehadiran: selesai ? Math.round(hadirSelesai / selesai * 10000) / 100 : null,
  };
}

export function groupReportShifts(rows: readonly ReportShift[], key: "userId" | "shiftId") {
  const groups = new Map<string, ReportShift[]>();
  for (const row of rows) {
    const group = groups.get(row[key]) ?? [];
    group.push(row);
    groups.set(row[key], group);
  }
  return Array.from(groups.values(), group => ({
    first: group[0]!,
    summary: summarizeReportShifts(group),
  }));
}
