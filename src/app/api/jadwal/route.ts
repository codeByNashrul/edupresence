import { assertActiveGuruIds, ScheduleRoleError } from "@/lib/schedule-role-guard";
import { loadAcademicStarts } from "@/lib/academic-period-store";
import { NextResponse } from "next/server";
import { Prisma, Role } from "@/generated/prisma/client";

import { prisma } from "@/lib/prisma";
import { auth } from "@/lib/auth";
import { todayJakarta } from "@/lib/time";
import { academicPeriodForDate, resolveAcademicPeriod, sameAcademicPeriod } from "@/lib/academic-period";

export async function GET(req: Request) {
  try {
    const session = await auth();

    if (!session?.user?.id) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const role = session.user.role as Role | undefined;

    const allowedRoles: Role[] = [
      Role.ADMIN,
      Role.PIMPINAN,
      Role.GURU,
      Role.PIKET,
    ];

    if (!role || !allowedRoles.includes(role)) {
      return NextResponse.json(
        { error: "Anda tidak memiliki akses ke jadwal" },
        { status: 403 },
      );
    }

    const tanggal = todayJakarta();
    const current = academicPeriodForDate(tanggal, await loadAcademicStarts());
    const params = new URL(req.url).searchParams;
    const period = resolveAcademicPeriod(params.get("tahunAjaran"), params.get("semester"), current);
    if (!period) {
      return NextResponse.json({ error: "Periode akademik tidak valid" }, { status: 400 });
    }
    const where: Prisma.JadwalWhereInput = {
      aktif: true,
      ...period,
    };

    // Guru hanya melihat jadwalnya sendiri
    if (role === Role.GURU) {
      where.guru = {
        userId: session.user.id,
      };
    }

    const jadwal = await prisma.jadwal.findMany({
      where,
      include: {
        guru: {
          include: {
            user: { omit: { password: true } },
          },
        },
        kelas: true,
        mataPelajaran: true,
        ruangan: true,
        absensi: {
          where: {
            tanggal,
            tipe: "JAM_MENGAJAR",
          },
          orderBy: {
            waktuScan: "desc",
          },
          take: 1,
        },
      },
      orderBy: [{ hari: "asc" }, { jamMulai: "asc" }],
    });

    const result = jadwal.map((item) => {
      const absensiHariIni = sameAcademicPeriod(period, current) ? item.absensi[0] ?? null : null;

      return {
        ...item,
        absensiHariIni: absensiHariIni
          ? {
              status: absensiHariIni.status,
              waktuScan: absensiHariIni.waktuScan,
            }
          : null,
      };
    });

    return NextResponse.json(result, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    console.error("JADWAL_GET_ERROR:", error);

    return NextResponse.json({ error: "Server error" }, { status: 500 });
  }
}

export async function POST(req: Request) {
  try {
    const session = await auth();

    if (!session?.user?.id) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    if (session.user.role !== Role.ADMIN) {
      return NextResponse.json(
        { error: "Hanya admin yang dapat menambah jadwal" },
        { status: 403 },
      );
    }

    const body: unknown = await req.json();

    if (!body || typeof body !== "object") {
      return NextResponse.json({ error: "Data tidak valid" }, { status: 400 });
    }

    const {
      guruId,
      kelasId,
      mataPelajaranId,
      ruanganId,
      hari,
      jamMulai,
      jamSelesai,
      tahunAjaran,
      semester,
    } = body as {
      guruId?: string;
      kelasId?: string;
      mataPelajaranId?: string;
      ruanganId?: string;
      hari?: Prisma.JadwalCreateInput["hari"];
      jamMulai?: string;
      jamSelesai?: string;
      tahunAjaran?: unknown;
      semester?: unknown;
    };

    if (
      !guruId ||
      !kelasId ||
      !mataPelajaranId ||
      !ruanganId ||
      !hari ||
      !jamMulai ||
      !jamSelesai
    ) {
      return NextResponse.json(
        { error: "Semua data jadwal wajib diisi" },
        { status: 400 },
      );
    }

    const period = resolveAcademicPeriod(tahunAjaran, semester, academicPeriodForDate(todayJakarta(), await loadAcademicStarts()));
    if (!period) return NextResponse.json({ error: "Periode akademik tidak valid" }, { status: 400 });
    const jadwal = await prisma.$transaction(async tx => {
      await assertActiveGuruIds(tx,[guruId]);
      return tx.jadwal.create({
        data: {
          guruId,
          kelasId,
          mataPelajaranId,
          ruanganId,
          hari,
          jamMulai,
          jamSelesai,
          ...period,
        },
        include: {
          guru: {
            include: {
              user: { omit: { password: true } },
            },
          },
          kelas: true,
          mataPelajaran: true,
          ruangan: true,
        },
      });
    }, {isolationLevel:"Serializable"});

    return NextResponse.json(jadwal, {
      status: 201,
    });
  } catch (error) {
    if (error instanceof ScheduleRoleError) return NextResponse.json({error:error.message},{status:409});
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2034") return NextResponse.json({error:"Data berubah bersamaan. Muat ulang dan coba lagi."},{status:409});
    console.error("JADWAL_POST_ERROR:", error);

    return NextResponse.json({ error: "Server error" }, { status: 500 });
  }
}
