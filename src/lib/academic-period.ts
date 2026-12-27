import { todayJakarta } from "./time";

export type SemesterAkademik = "GANJIL" | "GENAP";
export type AcademicPeriod = { tahunAjaran: string; semester: SemesterAkademik };

/** Date must be a UTC-normalized school calendar date (not a raw instant). */
export function academicPeriodForDate(date: Date): AcademicPeriod {
  const year = date.getUTCFullYear();
  const start = date.getUTCMonth() >= 6 ? year : year - 1;
  return { tahunAjaran: `${start}/${start + 1}`, semester: date.getUTCMonth() >= 6 ? "GANJIL" : "GENAP" };
}

export function currentAcademicPeriod(now = new Date()): AcademicPeriod {
  return academicPeriodForDate(todayJakarta(now));
}

export function parseAcademicPeriod(tahunAjaran: unknown, semester: unknown): AcademicPeriod | null {
  if (typeof tahunAjaran !== "string" || (semester !== "GANJIL" && semester !== "GENAP")) return null;
  const years = /^(\d{4})\/(\d{4})$/.exec(tahunAjaran);
  if (!years || Number(years[2]) !== Number(years[1]) + 1) return null;
  return { tahunAjaran, semester };
}

/** Legacy callers with neither parameter use the current period. Partial/invalid input never falls back. */
export function resolveAcademicPeriod(tahunAjaran: unknown, semester: unknown, fallback: AcademicPeriod): AcademicPeriod | null {
  return tahunAjaran == null && semester == null ? fallback : parseAcademicPeriod(tahunAjaran, semester);
}

export function sameAcademicPeriod(a: AcademicPeriod, b: AcademicPeriod): boolean {
  return a.tahunAjaran === b.tahunAjaran && a.semester === b.semester;
}

export function academicPeriodsForDates(dates: readonly Date[]): AcademicPeriod[] {
  const periods = new Map<string, AcademicPeriod>();
  for (const date of dates) {
    const period = academicPeriodForDate(date);
    periods.set(`${period.tahunAjaran}:${period.semester}`, period);
  }
  return [...periods.values()];
}
