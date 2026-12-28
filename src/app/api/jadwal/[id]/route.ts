import { assertActiveGuruIds, ScheduleRoleError } from "@/lib/schedule-role-guard";
import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { auth } from "@/lib/auth";
import { Prisma } from "@/generated/prisma/client";
import { parseAcademicPeriod } from "@/lib/academic-period";

export async function PUT(
  req: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  try {
    const { id } = await params;
    const session = await auth();
    if (!session || session.user.role !== "ADMIN") {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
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
    } = await req.json();
    const explicitPeriod = tahunAjaran !== undefined || semester !== undefined;
    const period = parseAcademicPeriod(tahunAjaran, semester);
    if (explicitPeriod && !period) return NextResponse.json({ error: "Periode akademik tidak valid" }, { status: 400 });

    const jadwal = await prisma.$transaction(async tx => {
      const existing = await tx.jadwal.findUnique({where:{id,...(period??{})},select:{guruId:true}});
      if (!existing) return null;
      await assertActiveGuruIds(tx,[guruId??existing.guruId]);
      return tx.jadwal.update({
        where: { id, ...(period ?? {}) },
        data: {
          guruId,
          kelasId,
          mataPelajaranId,
          ruanganId,
          hari,
          jamMulai,
          jamSelesai,
        },
        include: {
          guru: { include: { user: { omit: { password: true } } } },
          kelas: true,
          mataPelajaran: true,
          ruangan: true,
        },
      });
    }, {isolationLevel:"Serializable"});
    if (!jadwal) return NextResponse.json({error:"Jadwal tidak ditemukan pada periode yang dipilih"},{status:404});
    return NextResponse.json(jadwal);
  } catch (error) {
    if (error instanceof ScheduleRoleError) return NextResponse.json({error:error.message},{status:409});
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2034") return NextResponse.json({error:"Data berubah bersamaan. Muat ulang dan coba lagi."},{status:409});
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2025") {
      return NextResponse.json({ error: "Jadwal tidak ditemukan pada periode yang dipilih" }, { status: 404 });
    }
    return NextResponse.json({ error: "Server error" }, { status: 500 });
  }
}

export async function DELETE(
  req: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  try {
    const { id } = await params;
    const session = await auth();
    if (!session || session.user.role !== "ADMIN") {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const query = new URL(req.url).searchParams;
    const explicitPeriod = query.has("tahunAjaran") || query.has("semester");
    const period = parseAcademicPeriod(query.get("tahunAjaran"), query.get("semester"));
    if (explicitPeriod && !period) return NextResponse.json({ error: "Periode akademik tidak valid" }, { status: 400 });
    await prisma.jadwal.update({
      where: { id, ...(period ?? {}) },
      data: { aktif: false },
    });

    return NextResponse.json({ success: true });
  } catch (error) {
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2025") {
      return NextResponse.json({ error: "Jadwal tidak ditemukan pada periode yang dipilih" }, { status: 404 });
    }
    return NextResponse.json({ error: "Server error" }, { status: 500 });
  }
}
