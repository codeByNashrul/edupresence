export type ModeOperasional =
  | "REGULER"
  | "FAKULTATIF";

export type PeriodeMode = {
  id: string;
  nama: string;
  tanggalMulai: Date;
  tanggalSelesai: Date;
  batasAbsensi: string;
  status: "DRAFT" | "PUBLISHED" | "DIBATALKAN";
};

export type KonteksOperasional =
  | {
      mode: "REGULER";
      tanggal: Date;
      periode: null;
    }
  | {
      mode: "FAKULTATIF";
      tanggal: Date;
      periode: PeriodeMode;
    };

export function assertTanggalOperasional(tanggal: Date): void {
  if (
    !Number.isFinite(tanggal.getTime()) ||
    tanggal.getUTCHours() !== 0 ||
    tanggal.getUTCMinutes() !== 0 ||
    tanggal.getUTCSeconds() !== 0 ||
    tanggal.getUTCMilliseconds() !== 0
  ) {
    throw new Error("TANGGAL_OPERASIONAL_TIDAK_VALID");
  }
}

export function resolveModeOperasional(
  tanggal: Date,
  periodeList: readonly PeriodeMode[],
): KonteksOperasional {
  assertTanggalOperasional(tanggal);

  const waktu = tanggal.getTime();

  const periodeAktif = periodeList.filter(
    (periode) =>
      periode.status === "PUBLISHED" &&
      periode.tanggalMulai.getTime() <= waktu &&
      periode.tanggalSelesai.getTime() >= waktu,
  );

  if (periodeAktif.length > 1) {
    throw new Error("PERIODE_FAKULTATIF_OVERLAP");
  }

  if (periodeAktif.length === 0) {
    return {
      mode: "REGULER",
      tanggal,
      periode: null,
    };
  }

  return {
    mode: "FAKULTATIF",
    tanggal,
    periode: periodeAktif[0]!,
  };
}

export function getKebijakanOperasional(
  mode: ModeOperasional,
) {
  return {
    monitoringKbm: mode === "REGULER",
    absensiJamMengajar: mode === "REGULER",
    tukarJadwalMengajar: mode === "REGULER",

    monitoringFakultatif: mode === "FAKULTATIF",
    absensiShift: mode === "FAKULTATIF",
    tukarShift: mode === "FAKULTATIF",

    absensiStaff: true,
  };
}
