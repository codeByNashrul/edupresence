import { SapaanGuru } from "@/generated/prisma/client";
import { NextResponse } from "next/server";
import bcrypt from "bcryptjs";

import { prisma } from "@/lib/prisma";
import { auth } from "@/lib/auth";

export const dynamic = "force-dynamic";
export const revalidate = 0;

const ROLE_PEMBACA_GURU = ["ADMIN", "PIMPINAN", "GURU", "STAFF"] as const;

function parseSapaan(value: unknown): SapaanGuru | null {
  if (typeof value !== "string") return null;

  const normalized = value.trim().toUpperCase();

  if (normalized === SapaanGuru.USTADZ || normalized === SapaanGuru.USTADZAH) {
    return normalized as SapaanGuru;
  }

  return null;
}

// GET — ambil semua guru
export async function GET() {
  try {
    const session = await auth();

    if (!session?.user) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    if (
      !ROLE_PEMBACA_GURU.includes(
        session.user.role as (typeof ROLE_PEMBACA_GURU)[number],
      )
    ) {
      return NextResponse.json(
        { error: "Anda tidak memiliki akses ke data guru" },
        { status: 403 },
      );
    }

    const users = await prisma.user.findMany({
      where: {
        OR: [{ role: "GURU" }, { rolesTambahan: { has: "GURU" } }],
        aktif: true,
      },
      select: {
        id: true,
        nama: true,
        nip: true,
        noWa: true,
        aktif: true,
        role: true,
        rolesTambahan: true,
        guru: {
          select: {
            id: true,
            sapaan: true,
          },
        },
      },
      orderBy: {
        nama: "asc",
      },
    });

    const guru = users.map((user) => ({
      id: user.id,
      nama: user.nama,
      nip: user.nip,
      noWa: user.noWa,
      aktif: user.aktif,
      role: user.role,
      rolesTambahan: user.rolesTambahan,
      guru: user.guru ? { id: user.guru.id } : null,
      sapaan: user.guru?.sapaan ?? null,
    }));

    return NextResponse.json(guru, {
      headers: {
        "Cache-Control": "no-store, no-cache, must-revalidate",
      },
    });
  } catch (error) {
    console.error("GET_GURU_ERROR:", error);

    return NextResponse.json(
      { error: "Gagal mengambil data guru" },
      { status: 500 },
    );
  }
}

// POST — tambah guru baru, hanya ADMIN
export async function POST(req: Request) {
  try {
    const session = await auth();

    if (!session?.user) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    if (session.user.role !== "ADMIN") {
      return NextResponse.json(
        { error: "Hanya admin yang dapat menambah guru" },
        { status: 403 },
      );
    }

    const body = await req.json();

    const nama = typeof body.nama === "string" ? body.nama.trim() : "";
    const nip = typeof body.nip === "string" ? body.nip.trim() : "";

    const noWa =
      typeof body.noWa === "string" && body.noWa.trim()
        ? body.noWa.trim()
        : null;

    const password = typeof body.password === "string" ? body.password : "";
    const sapaan = parseSapaan(body.sapaan);

    if (!nama) {
      return NextResponse.json(
        { error: "Nama guru wajib diisi" },
        { status: 400 },
      );
    }

    if (!nip) {
      return NextResponse.json({ error: "NIP wajib diisi" }, { status: 400 });
    }

    if (!sapaan) {
      return NextResponse.json(
        { error: "Sapaan wajib dipilih: Ustadz atau Ustadzah" },
        { status: 400 },
      );
    }

    if (password.length < 6) {
      return NextResponse.json(
        { error: "Password minimal 6 karakter" },
        { status: 400 },
      );
    }

    const existing = await prisma.user.findUnique({
      where: { nip },
      select: { id: true },
    });

    if (existing) {
      return NextResponse.json(
        { error: "NIP sudah terdaftar" },
        { status: 409 },
      );
    }

    const hashedPassword = await bcrypt.hash(password, 12);

    const user = await prisma.user.create({
      data: {
        nama,
        nip,
        noWa,
        password: hashedPassword,
        role: "GURU",
        aktif: true,
        guru: {
          create: {
            sapaan,
          },
        },
      },
      select: {
        id: true,
        nama: true,
        nip: true,
        noWa: true,
        aktif: true,
        guru: {
          select: {
            sapaan: true,
          },
        },
      },
    });

    return NextResponse.json(
      {
        id: user.id,
        nama: user.nama,
        nip: user.nip,
        noWa: user.noWa,
        aktif: user.aktif,
        sapaan: user.guru?.sapaan ?? null,
      },
      { status: 201 },
    );
  } catch (error) {
    console.error("POST_GURU_ERROR:", error);

    return NextResponse.json(
      { error: "Gagal menambahkan guru" },
      { status: 500 },
    );
  }
}
