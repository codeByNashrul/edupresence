import { NextResponse } from "next/server";
import { Prisma } from "@/generated/prisma/client";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { parseEmployeeRoles, parseGreeting } from "@/lib/employee-roles";
import { changeEmployeeRoles, ChangeError } from "@/lib/employee-role-service";

export async function PATCH(req: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const session = await auth();
    if (!session?.user?.id) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    if (session.user.role !== "ADMIN") return NextResponse.json({ error: "Hanya admin yang dapat mengubah peran" }, { status: 403 });
    const body = await req.json().catch(() => null);
    const roles = parseEmployeeRoles(body?.roles);
    const expected = parseEmployeeRoles(body?.expectedRoles);
    const sapaan = parseGreeting(body?.sapaan);
    if (!roles || !expected || (roles.includes("GURU") && !sapaan)) {
      return NextResponse.json({ error: "Pilih minimal satu peran dan sapaan jika Guru dipilih." }, { status: 400 });
    }
    const { id } = await params;
    const result = await prisma.$transaction(async tx => {
      return changeEmployeeRoles(tx, session.user.id, id, roles, expected, sapaan);
    }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable });
    return NextResponse.json(result);
  } catch (error) {
    if (error instanceof ChangeError) return NextResponse.json({ error: error.message }, { status: error.status });
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2034") {
      return NextResponse.json({ error: "Data berubah bersamaan. Muat ulang dan coba lagi." }, { status: 409 });
    }
    console.error("CHANGE_EMPLOYEE_ROLES_ERROR", error);
    return NextResponse.json({ error: "Gagal memperbarui peran" }, { status: 500 });
  }
}
