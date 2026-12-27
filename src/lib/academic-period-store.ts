import type { Prisma } from "@/generated/prisma/client";
import { prisma } from "@/lib/prisma";
import { ACADEMIC_START_PREFIX, parseAcademicStartId, validAcademicStart, type AcademicStart } from "@/lib/academic-period";

// Dedicated, deterministic SEMESTER markers in the existing academic calendar.
// Ordinary calendar entries are never interpreted as operational settings.
type CalendarReader = Pick<Prisma.TransactionClient,"kalenderAkademik">;
export async function loadAcademicStarts(db: CalendarReader = prisma): Promise<AcademicStart[]> {
  const markers = await db.kalenderAkademik.findMany({
    where: {id:{startsWith:ACADEMIC_START_PREFIX},tipe:"SEMESTER"},
    select:{id:true,tanggalMulai:true},
  });
  return markers.filter(marker=>marker.id.startsWith(ACADEMIC_START_PREFIX)).map(marker=>{
    const period = parseAcademicStartId(marker.id);
    const tanggalMulai = marker.tanggalMulai.toISOString().slice(0,10);
    if (!period || !validAcademicStart(period,tanggalMulai)) throw new Error("Konfigurasi periode akademik tidak valid");
    return {...period,tanggalMulai};
  });
}
