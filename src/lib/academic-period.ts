import { todayJakarta } from "./time";

export type SemesterAkademik = "GANJIL" | "GENAP";
export type AcademicPeriod = { tahunAjaran: string; semester: SemesterAkademik };
export type AcademicStart = AcademicPeriod & { tanggalMulai: string };
export const ACADEMIC_START_PREFIX = "academic-start:";
export const CONFIRMED_START: AcademicStart = { tahunAjaran: "2026/2027", semester: "GENAP", tanggalMulai: "2026-12-28" };

export function parseAcademicPeriod(tahunAjaran: unknown, semester: unknown): AcademicPeriod | null {
  if (typeof tahunAjaran !== "string" || (semester !== "GANJIL" && semester !== "GENAP")) return null;
  const years = /^(\d{4})\/(\d{4})$/.exec(tahunAjaran);
  if (!years || Number(years[2]) !== Number(years[1]) + 1) return null;
  return { tahunAjaran, semester };
}
export function academicStartId(period: AcademicPeriod) {
  return ACADEMIC_START_PREFIX + period.tahunAjaran.split("/")[0] + ":" + period.semester;
}
export function parseAcademicStartId(id: string): AcademicPeriod | null {
  const match = /^academic-start:(\d{4}):(GANJIL|GENAP)$/.exec(id);
  return match ? parseAcademicPeriod(`${match[1]}/${Number(match[1]) + 1}`, match[2]) : null;
}
export function standardAcademicStart(period: AcademicPeriod): string {
  const year = Number(period.tahunAjaran.split("/")[0]);
  return period.semester === "GANJIL" ? `${year}-07-01` : `${year + 1}-01-01`;
}
export function validAcademicStart(period: AcademicPeriod, date: unknown): date is string {
  if (typeof date !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(date)) return false;
  const value = new Date(date + "T00:00:00Z");
  if (!Number.isFinite(value.getTime()) || value.toISOString().slice(0,10) !== date) return false;
  // Bound each semester's start to a 45-day window; adjacent semesters cannot overlap.
  return Math.abs(value.getTime() - Date.parse(standardAcademicStart(period) + "T00:00:00Z")) <= 45 * 86400000;
}
export function academicStartForPeriod(period: AcademicPeriod, overrides: readonly AcademicStart[] = []): string {
  return overrides.find(item => sameAcademicPeriod(item,period))?.tanggalMulai
    ?? (sameAcademicPeriod(period, CONFIRMED_START) ? CONFIRMED_START.tanggalMulai : standardAcademicStart(period));
}
/** Date is UTC-normalized school calendar day. Use latest effective boundary, including late/early transitions. */
export function academicPeriodForDate(date: Date, overrides: readonly AcademicStart[] = []): AcademicPeriod {
  const key = date.toISOString().slice(0,10);
  const year = date.getUTCFullYear();
  let latest: AcademicStart | undefined;
  for (let start = year - 2; start <= year + 1; start++) {
    for (const semester of ["GANJIL","GENAP"] as const) {
      const period = {tahunAjaran:`${start}/${start+1}`,semester};
      const tanggalMulai = academicStartForPeriod(period,overrides);
      if (tanggalMulai <= key && (!latest || tanggalMulai > latest.tanggalMulai)) latest = {...period,tanggalMulai};
    }
  }
  if (!latest) throw new Error("Periode akademik tidak ditemukan");
  return {tahunAjaran:latest.tahunAjaran,semester:latest.semester};
}
export function currentAcademicPeriod(now = new Date(), overrides: readonly AcademicStart[] = []): AcademicPeriod {
  return academicPeriodForDate(todayJakarta(now),overrides);
}
export function resolveAcademicPeriod(tahunAjaran: unknown, semester: unknown, fallback: AcademicPeriod): AcademicPeriod | null {
  return tahunAjaran == null && semester == null ? fallback : parseAcademicPeriod(tahunAjaran, semester);
}
export function sameAcademicPeriod(a: AcademicPeriod, b: AcademicPeriod): boolean {
  return a.tahunAjaran === b.tahunAjaran && a.semester === b.semester;
}
export function academicPeriodsForDates(dates: readonly Date[], overrides: readonly AcademicStart[] = []): AcademicPeriod[] {
  const periods = new Map<string,AcademicPeriod>();
  for (const date of dates) {
    const period = academicPeriodForDate(date,overrides);
    periods.set(academicStartId(period),period);
  }
  return [...periods.values()];
}
