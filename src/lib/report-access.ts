import { prisma } from "@/lib/prisma";

type ReportSession = { user?: { id?: string; role?: string } | null } | null;

export function hasReportRole(actor: { aktif: boolean; role: string; rolesTambahan: readonly string[] } | null) {
  return !!actor?.aktif && [actor.role, ...actor.rolesTambahan].some(role => role === "ADMIN" || role === "PIMPINAN");
}

// JWT roles can be stale. Check the active employee's current database roles
// for both the JSON report and its downloadable workbook.
export async function reportAccessStatus(session: ReportSession): Promise<200 | 401 | 403> {
  if (!session?.user?.id) return 401;
  if (session.user.role === "ORTU") return 403;
  const actor = await prisma.user.findUnique({
    where: { id: session.user.id },
    select: { aktif: true, role: true, rolesTambahan: true },
  });
  return hasReportRole(actor) ? 200 : 403;
}
