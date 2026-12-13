import {
  FakultatifError,
  type PeriodeInput,
} from "./periode-rules";

import type { ShiftInput } from "./shift-rules";

export type JsonBody = Record<string, unknown>;

export async function bacaJson(
  req: Request,
): Promise<JsonBody> {
  const contentType =
    req.headers.get("content-type") ?? "";

  if (
    contentType.split(";")[0].trim().toLowerCase()
      !== "application/json"
  ) {
    throw new FakultatifError(
      "CONTENT_TYPE_TIDAK_VALID", 415,
    );
  }

  let body: unknown;

  try {
    body = await req.json();
  } catch {
    throw new FakultatifError("JSON_TIDAK_VALID");
  }

  if (
    !body ||
    typeof body !== "object" ||
    Array.isArray(body)
  ) {
    throw new FakultatifError(
      "REQUEST_BODY_TIDAK_VALID",
    );
  }

  return body as JsonBody;
}

export function wajibId(value: unknown): string {
  if (
    typeof value !== "string" ||
    !value.trim() ||
    value.length > 128
  ) {
    throw new FakultatifError("ID_TIDAK_VALID");
  }

  return value.trim();
}

export function wajibTeks(
  value: unknown,
  maxLength = 500,
): string {
  if (
    typeof value !== "string" ||
    !value.trim() ||
    value.trim().length > maxLength
  ) {
    throw new FakultatifError("TEKS_TIDAK_VALID");
  }

  return value.trim();
}

export function ambilInputPeriode(
  body: JsonBody,
): PeriodeInput {
  return {
    nama: body.nama,
    tanggalMulai: body.tanggalMulai,
    tanggalSelesai: body.tanggalSelesai,
    batasAbsensi: body.batasAbsensi,
  };
}

export function ambilInputShift(
  body: JsonBody,
): ShiftInput {
  return {
    nama: body.nama,
    tanggal: body.tanggal,
    jamMulai: body.jamMulai,
    jamSelesai: body.jamSelesai,
    jamBukaScan: body.jamBukaScan,
    jamBatasHadir: body.jamBatasHadir,
    jamTutupScan: body.jamTutupScan,
    jamMonitoring: body.jamMonitoring,
  };
}

export function mapApiError(error: unknown) {
  if (error instanceof FakultatifError) {
    return {
      status: error.statusCode,
      code: error.code,
    };
  }

  const code =
    error &&
    typeof error === "object" &&
    "code" in error
      ? error.code
      : undefined;

  switch (code) {
    case "P2002":
      return {
        status: 409,
        code: "DATA_DUPLIKAT",
      };

    case "P2003":
      return {
        status: 409,
        code: "REFERENSI_DATA_TIDAK_VALID",
      };

    case "P2004":
      return {
        status: 409,
        code: "KONFLIK_INTEGRITAS_DATA",
      };

    case "P2025":
      return {
        status: 404,
        code: "DATA_TIDAK_DITEMUKAN",
      };

    case "P2034":
      return {
        status: 409,
        code: "KONFLIK_TRANSAKSI_COBA_LAGI",
      };

    default:
      return {
        status: 500,
        code: "INTERNAL_SERVER_ERROR",
      };
  }
}
