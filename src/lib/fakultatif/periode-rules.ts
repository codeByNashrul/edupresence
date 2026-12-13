import {
  assertTanggalOperasional,
  type PeriodeMode,
} from "./mode";

export class FakultatifError extends Error {
  constructor(
    public readonly code: string,
    public readonly statusCode: number = 400,
  ) {
    super(code);
    this.name = "FakultatifError";
  }
}

export type PeriodeInput = {
  nama: unknown;
  tanggalMulai: unknown;
  tanggalSelesai: unknown;
  batasAbsensi: unknown;
};

export function parseTanggal(value: unknown): Date {
  if (
    typeof value !== "string" ||
    !/^\d{4}-\d{2}-\d{2}$/.test(value)
  ) {
    throw new FakultatifError("TANGGAL_TIDAK_VALID");
  }

  const result = new Date(`${value}T00:00:00.000Z`);

  if (
    !Number.isFinite(result.getTime()) ||
    result.toISOString().slice(0, 10) !== value
  ) {
    throw new FakultatifError("TANGGAL_TIDAK_VALID");
  }

  return result;
}

export function isValidTime(
  value: unknown,
): value is string {
  return (
    typeof value === "string" &&
    /^([01]\d|2[0-3]):[0-5]\d$/.test(value)
  );
}

export function validasiPeriode(
  input: PeriodeInput,
  hariIni: Date,
) {
  assertTanggalOperasional(hariIni);

  if (
    typeof input.nama !== "string" ||
    input.nama.trim().length === 0 ||
    input.nama.trim().length > 150
  ) {
    throw new FakultatifError("NAMA_PERIODE_TIDAK_VALID");
  }

  const tanggalMulai = parseTanggal(input.tanggalMulai);
  const tanggalSelesai = parseTanggal(input.tanggalSelesai);

  if (tanggalMulai < hariIni) {
    throw new FakultatifError("PERIODE_MASA_LALU");
  }

  if (tanggalMulai > tanggalSelesai) {
    throw new FakultatifError("URUTAN_TANGGAL_TIDAK_VALID");
  }

  if (
    !isValidTime(input.batasAbsensi) ||
    input.batasAbsensi > "22:30"
  ) {
    throw new FakultatifError("BATAS_ABSENSI_TIDAK_VALID");
  }

  return {
    nama: input.nama.trim(),
    tanggalMulai,
    tanggalSelesai,
    batasAbsensi: input.batasAbsensi,
  };
}

export function assertPeriodeDraft(
  periode: Pick<PeriodeMode, "status">,
) {
  if (periode.status !== "DRAFT") {
    throw new FakultatifError("PERIODE_BUKAN_DRAFT", 409);
  }
}

type ShiftPublikasi = {
  tanggal: Date;
  jamBukaScan: string;
  jamTutupScan: string;
  jumlahPenugasan: number;
  aktif: boolean;
};

export function validasiPublikasi(
  periode: PeriodeMode,
  shifts: readonly ShiftPublikasi[],
  hariIni: Date,
  jamSekarang: string,
) {
  assertPeriodeDraft(periode);
  assertTanggalOperasional(hariIni);

  if (!isValidTime(jamSekarang)) {
    throw new FakultatifError("WAKTU_TIDAK_VALID");
  }

  if (periode.tanggalMulai < hariIni) {
    throw new FakultatifError("PERIODE_MASA_LALU", 409);
  }

  const shiftsAktif = shifts.filter((shift) => shift.aktif);

  if (shiftsAktif.length === 0) {
    throw new FakultatifError("SHIFT_BELUM_TERSEDIA", 409);
  }

  for (const shift of shiftsAktif) {
    if (
      shift.tanggal < periode.tanggalMulai ||
      shift.tanggal > periode.tanggalSelesai
    ) {
      throw new FakultatifError("SHIFT_DI_LUAR_PERIODE", 409);
    }

    if (shift.jamTutupScan > periode.batasAbsensi) {
      throw new FakultatifError("SHIFT_MELEBIHI_BATAS", 409);
    }

    if (shift.jumlahPenugasan < 1) {
      throw new FakultatifError("SHIFT_BELUM_MEMILIKI_GURU", 409);
    }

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
}

export function validasiPembatalan(
  periode: PeriodeMode,
  hariIni: Date,
) {
  assertTanggalOperasional(hariIni);

  if (periode.status === "DRAFT") {
    return;
  }

  if (
    periode.status === "PUBLISHED" &&
    periode.tanggalMulai > hariIni
  ) {
    return;
  }

  throw new FakultatifError(
    "PERIODE_TIDAK_DAPAT_DIBATALKAN",
    409,
  );
}
