import {
  FakultatifError,
  parseTanggal,
  isValidTime,
} from "./periode-rules";

import type { PeriodeMode } from "./mode";

export type ShiftInput = {
  nama: unknown;
  tanggal: unknown;
  jamMulai: unknown;
  jamSelesai: unknown;
  jamBukaScan: unknown;
  jamBatasHadir: unknown;
  jamTutupScan: unknown;
  jamMonitoring: unknown;
};

export type SlotShift = {
  tanggal: Date;
  jamMulai: string;
  jamSelesai: string;
  jamBukaScan: string;
  jamTutupScan: string;
};

function wajibJam(value: unknown): string {
  if (!isValidTime(value)) {
    throw new FakultatifError("FORMAT_JAM_TIDAK_VALID");
  }

  return value;
}

export function validasiShift(
  input: ShiftInput,
  periode: PeriodeMode,
) {
  if (
    typeof input.nama !== "string" ||
    !input.nama.trim() ||
    input.nama.trim().length > 100
  ) {
    throw new FakultatifError("NAMA_SHIFT_TIDAK_VALID");
  }

  const tanggal = parseTanggal(input.tanggal);

  if (
    tanggal < periode.tanggalMulai ||
    tanggal > periode.tanggalSelesai
  ) {
    throw new FakultatifError("SHIFT_DI_LUAR_PERIODE");
  }

  const jamMulai = wajibJam(input.jamMulai);
  const jamSelesai = wajibJam(input.jamSelesai);
  const jamBukaScan = wajibJam(input.jamBukaScan);
  const jamBatasHadir = wajibJam(input.jamBatasHadir);
  const jamTutupScan = wajibJam(input.jamTutupScan);
  const jamMonitoring = wajibJam(input.jamMonitoring);

  if (jamMulai >= jamSelesai) {
    throw new FakultatifError("URUTAN_JAM_SHIFT_TIDAK_VALID");
  }

  if (
    jamBukaScan > jamMulai ||
    jamMulai > jamBatasHadir ||
    jamBatasHadir > jamTutupScan ||
    jamBukaScan >= jamTutupScan ||
    jamTutupScan > jamSelesai
  ) {
    throw new FakultatifError("JENDELA_SCAN_TIDAK_VALID");
  }

  if (
    jamTutupScan > periode.batasAbsensi ||
    jamTutupScan > "22:30"
  ) {
    throw new FakultatifError("SHIFT_MELEBIHI_BATAS");
  }

  if (
    jamMonitoring < jamBatasHadir ||
    jamMonitoring > jamSelesai
  ) {
    throw new FakultatifError("JAM_MONITORING_TIDAK_VALID");
  }

  return {
    nama: input.nama.trim(),
    tanggal,
    jamMulai,
    jamSelesai,
    jamBukaScan,
    jamBatasHadir,
    jamTutupScan,
    jamMonitoring,
  };
}

function toMinutes(value: string): number {
  const [jam, menit] = value.split(":").map(Number);

  return jam * 60 + menit;
}

function batasAkhirScan(value: string): number {
  return toMinutes(value) + (value === "22:30" ? 1 : 0);
}

export function shiftBertabrakan(
  a: SlotShift,
  b: SlotShift,
): boolean {
  if (a.tanggal.getTime() !== b.tanggal.getTime()) {
    return false;
  }

  const bentrokJam =
    a.jamMulai < b.jamSelesai &&
    a.jamSelesai > b.jamMulai;

  const bentrokScan =
    toMinutes(a.jamBukaScan) < batasAkhirScan(b.jamTutupScan) &&
    batasAkhirScan(a.jamTutupScan) > toMinutes(b.jamBukaScan);

  return bentrokJam || bentrokScan;
}

export function assertShiftBelumDibuka(
  shift: Pick<SlotShift, "tanggal" | "jamBukaScan">,
  hariIni: Date,
  jamSekarang: string,
) {
  if (
    shift.tanggal < hariIni ||
    (
      shift.tanggal.getTime() === hariIni.getTime() &&
      jamSekarang >= shift.jamBukaScan
    )
  ) {
    throw new FakultatifError("SHIFT_SUDAH_DIBUKA", 409);
  }
}

export function validasiDaftarGuru(
  input: unknown,
): string[] {
  if (!Array.isArray(input) || input.length > 500) {
    throw new FakultatifError("DAFTAR_GURU_TIDAK_VALID");
  }

  const ids = input.map((id: unknown) => {
    if (
      typeof id !== "string" ||
      !id.trim() ||
      id.length > 128
    ) {
      throw new FakultatifError("USER_ID_TIDAK_VALID");
    }

    return id.trim();
  });

  if (new Set(ids).size !== ids.length) {
    throw new FakultatifError("GURU_DUPLIKAT");
  }

  return ids;
}

export function validasiAlasanPerubahan(
  alasan: unknown,
  wajib: boolean,
): string | undefined {
  if (alasan === undefined && !wajib) {
    return undefined;
  }

  if (
    typeof alasan !== "string" ||
    !alasan.trim() ||
    alasan.trim().length > 500
  ) {
    throw new FakultatifError(
      wajib
        ? "ALASAN_PERUBAHAN_WAJIB_DIISI"
        : "ALASAN_PERUBAHAN_TIDAK_VALID",
    );
  }

  return alasan.trim();
}

export function assertLifecycleShift(
  periode: Pick<PeriodeMode, "status">,
  shift: SlotShift,
  hariIni: Date,
  jamSekarang: string,
  memilikiRiwayat: boolean,
) {
  if (periode.status !== "DRAFT") {
    throw new FakultatifError(
      "PERIODE_BUKAN_DRAFT", 409,
    );
  }

  assertShiftBelumDibuka(
    shift, hariIni, jamSekarang,
  );

  if (memilikiRiwayat) {
    throw new FakultatifError(
      "SHIFT_MEMILIKI_RIWAYAT", 409,
    );
  }
}

export type RosterShift = SlotShift & {
  userIds: readonly string[];
};

export function assertRosterTidakBentrok(
  shifts: readonly RosterShift[],
) {
  const byUser = new Map<string, SlotShift[]>();

  for (const shift of shifts) {
    for (const userId of shift.userIds) {
      const jadwal = byUser.get(userId) ?? [];

      if (
        jadwal.some((item) =>
          shiftBertabrakan(item, shift),
        )
      ) {
        throw new FakultatifError(
          "PENUGASAN_SHIFT_BENTROK", 409,
        );
      }

      jadwal.push(shift);
      byUser.set(userId, jadwal);
    }
  }
}
