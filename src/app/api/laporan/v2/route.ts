import { NextResponse } from "next/server";

import { auth } from "@/lib/auth";
import { reportAccessStatus } from "@/lib/report-access";
import {
  getLaporanV2,
  type PeriodeLaporan,
  type ScopePegawai,
} from "@/lib/laporan-v2";

export const dynamic = "force-dynamic";
export const revalidate = 0;

const PERIODE_VALID = new Set<PeriodeLaporan>([
  "harian",
  "mingguan",
  "bulanan",
  "custom",
]);

const SCOPE_VALID = new Set<ScopePegawai>(["semua", "guru", "staff"]);

export async function GET(req: Request) {
  try {
    const access = await reportAccessStatus(await auth());
    if (access !== 200) {
      return NextResponse.json({ error: access === 401 ? "Unauthorized" : "Anda tidak memiliki akses laporan" }, { status: access });
    }

    const { searchParams } = new URL(req.url);

    const periodeRaw = searchParams.get("periode") ?? "bulanan";

    if (!PERIODE_VALID.has(periodeRaw as PeriodeLaporan)) {
      return NextResponse.json(
        { error: "Periode tidak valid" },
        { status: 400 },
      );
    }

    const scopeRaw = searchParams.get("scope") ?? "semua";

    if (!SCOPE_VALID.has(scopeRaw as ScopePegawai)) {
      return NextResponse.json(
        { error: "Scope pegawai tidak valid" },
        { status: 400 },
      );
    }

    const data = await getLaporanV2({
      periode: periodeRaw as PeriodeLaporan,

      tanggal: searchParams.get("tanggal"),

      from: searchParams.get("from"),

      to: searchParams.get("to"),

      scope: scopeRaw as ScopePegawai,

      userId: searchParams.get("userId"),
    });

    return NextResponse.json(data, {
      headers: {
        "Cache-Control": "private, no-store",
      },
    });
  } catch (error) {
    console.error("LAPORAN_V2_ERROR:", error);

    const message = error instanceof Error ? error.message : "UNKNOWN_ERROR";

    if (message === "CUSTOM_DATE_REQUIRED") {
      return NextResponse.json(
        {
          error: "Tanggal mulai dan tanggal selesai wajib diisi",
        },
        { status: 400 },
      );
    }

    if (message === "INVALID_DATE") {
      return NextResponse.json(
        {
          error: "Tanggal tidak valid",
        },
        { status: 400 },
      );
    }

    if (message === "INVALID_DATE_RANGE") {
      return NextResponse.json(
        {
          error: "Tanggal mulai tidak boleh setelah tanggal selesai",
        },
        { status: 400 },
      );
    }

    if (message === "DATE_RANGE_TOO_LARGE") {
      return NextResponse.json(
        {
          error: "Rentang custom maksimal 93 hari",
        },
        { status: 400 },
      );
    }

    if (message === "PEGAWAI_NOT_FOUND") {
      return NextResponse.json(
        {
          error: "Pegawai tidak ditemukan atau tidak aktif",
        },
        { status: 404 },
      );
    }

    return NextResponse.json(
      {
        error: "Gagal membuat laporan absensi",
      },
      { status: 500 },
    );
  }
}

