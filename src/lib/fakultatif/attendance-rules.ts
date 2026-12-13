import type { ModeOperasional } from "./mode";

export type JalurAbsensi = "REGULER" | "STAFF" | "SHIFT" | "TANPA_SHIFT" | "DITOLAK";

export function jalurAbsensi(mode: ModeOperasional, aktif: boolean, roles: readonly string[], jumlahShift: number): JalurAbsensi {
  if (!aktif) return "DITOLAK";
  if (mode === "REGULER") return "REGULER";
  const guru = roles.includes("GURU");
  const staff = roles.includes("STAFF");
  if (guru && jumlahShift > 0) return "SHIFT";
  if (staff) return "STAFF";
  return guru ? "TANPA_SHIFT" : "DITOLAK";
}

export type ScanSlot = { jamBukaScan: string; jamTutupScan: string; jamBatasHadir: string };

export function pilihShiftScan<T extends ScanSlot>(slots: readonly T[], jam: string, batasPeriode: string): T | null {
  const matched = slots.filter(s =>
    jam >= s.jamBukaScan && jam <= batasPeriode &&
    (jam < s.jamTutupScan || (s.jamTutupScan === "22:30" && jam === "22:30"))
  );
  if (matched.length > 1) throw new Error("SHIFT_SCAN_AMBIGU");
  return matched[0] ?? null;
}

export function statusScanShift(jam: string, batas: string): "HADIR" | "TERLAMBAT" {
  return jam > batas ? "TERLAMBAT" : "HADIR";
}

export function statusTargetShift(existing: string | null, izin: string | null, jam: string, tutup: string) {
  if (existing) return existing;
  if (izin) return izin === "SAKIT" ? "SAKIT" : "IZIN";
  return jam >= tutup && !(tutup === "22:30" && jam === tutup) ? "ALPHA" : "BELUM";
}
