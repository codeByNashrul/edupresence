import { FakultatifError, parseTanggal } from "./periode-rules";
import { validasiShift, validasiDaftarGuru, assertRosterTidakBentrok } from "./shift-rules";
import type { PeriodeMode } from "./mode";

export function normalizeTime(value: unknown): string {
  if (typeof value !== "string") throw new FakultatifError("FORMAT_JAM_TIDAK_VALID");
  const m = value.trim().match(/^([01]?\d|2[0-3])[:.]([0-5]\d)$/);
  if (!m) throw new FakultatifError("FORMAT_JAM_TIDAK_VALID");
  return `${m[1].padStart(2, "0")}:${m[2]}`;
}

export function deriveShiftTimes(start: unknown, end: unknown, monitoring?: unknown) {
  const jamMulai = normalizeTime(start);
  const jamSelesai = normalizeTime(end);
  const minutes = (s: string) => Number(s.slice(0, 2)) * 60 + Number(s.slice(3));
  const a = minutes(jamMulai), b = minutes(jamSelesai);
  if (b <= a) throw new FakultatifError("URUTAN_JAM_SHIFT_TIDAK_VALID");
  const cutoff = Math.min(a + 30, b - 1);
  const jamBatasHadir = `${String(Math.floor(cutoff / 60)).padStart(2, "0")}:${String(cutoff % 60).padStart(2, "0")}`;
  const jamMonitoring = monitoring === undefined ? jamBatasHadir : normalizeTime(monitoring);
  if (jamMonitoring < jamBatasHadir || jamMonitoring > jamSelesai) throw new FakultatifError("JAM_MONITORING_TIDAK_VALID");
  return { jamMulai, jamSelesai, jamBukaScan: jamMulai, jamBatasHadir, jamTutupScan: jamSelesai, jamMonitoring };
}

export function rosterKey(name: string) {
  return name.split(",")[0].replace(/\*+\s*$/, "").trim().replace(/^(ustadzah|ustadz)\s+/i, "").replace(/\s+/g, " ").toLowerCase();
}

export function buildBulk(input: Record<string, unknown>, periode: PeriodeMode) {
  const from = parseTanggal(input.tanggalMulai), to = parseTanggal(input.tanggalSelesai);
  if (from > to || from < periode.tanggalMulai || to > periode.tanggalSelesai) throw new FakultatifError("SHIFT_DI_LUAR_PERIODE");
  const days = (to.getTime() - from.getTime()) / 86400000 + 1;
  if (days > 31 || !Array.isArray(input.shifts) || input.shifts.length < 1 || input.shifts.length > 8) throw new FakultatifError("BULK_LIMIT");
  const templates = input.shifts.map((raw: unknown) => {
    if (!raw || typeof raw !== "object" || Array.isArray(raw)) throw new FakultatifError("REQUEST_BODY_TIDAK_VALID");
    const s = raw as Record<string, unknown>;
    const userIds = validasiDaftarGuru(s.userIds);
    if (!userIds.length) throw new FakultatifError("SHIFT_BELUM_MEMILIKI_GURU");
    const times = deriveShiftTimes(s.jamMulai, s.jamSelesai, s.jamMonitoring);
    const shift = validasiShift({ nama: s.nama, tanggal: from.toISOString().slice(0, 10), ...times }, periode);
    return { ...shift, userIds };
  });
  if (new Set(templates.map(s => s.nama.toLowerCase())).size !== templates.length || new Set(templates.map(s => `${s.jamMulai}-${s.jamSelesai}`)).size !== templates.length) throw new FakultatifError("DATA_DUPLIKAT", 409);
  assertRosterTidakBentrok(templates);
  if (days * templates.reduce((n, s) => n + s.userIds.length, 0) > 2000) throw new FakultatifError("BULK_LIMIT");
  const shifts = Array.from({length: days}, (_, i) => templates.map(s => ({...s, tanggal: new Date(from.getTime() + i * 86400000)}))).flat();
  return { from, to, shifts };
}
