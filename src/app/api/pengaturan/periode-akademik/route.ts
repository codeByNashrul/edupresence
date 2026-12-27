import { NextResponse } from "next/server";
import { Prisma } from "@/generated/prisma/client";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { academicPeriodForDate, academicStartForPeriod, academicStartId, parseAcademicPeriod, validAcademicStart, CONFIRMED_START } from "@/lib/academic-period";
import { loadAcademicStarts } from "@/lib/academic-period-store";
import { todayJakarta } from "@/lib/time";

export async function GET() {
  try {
    const session = await auth();
    if (!session?.user) return NextResponse.json({error:"Unauthorized"},{status:401});
    const starts = await loadAcademicStarts();
    const today = todayJakarta();
    return NextResponse.json({current:academicPeriodForDate(today,starts),today:today.toISOString().slice(0,10),starts,confirmed:CONFIRMED_START},{headers:{"Cache-Control":"no-store"}});
  } catch(error) {
    console.error("ACADEMIC_PERIOD_GET",error);
    return NextResponse.json({error:"Gagal membaca periode akademik"},{status:500});
  }
}

class SettingError extends Error { constructor(public status:number,message:string){super(message);} }

export async function PUT(req:Request) {
  try {
    const session = await auth();
    if (!session?.user) return NextResponse.json({error:"Unauthorized"},{status:401});
    if (session.user.role !== "ADMIN") return NextResponse.json({error:"Hanya ADMIN yang dapat mengubah periode"},{status:403});
    const body = await req.json().catch(()=>null);
    const period = parseAcademicPeriod(body?.tahunAjaran,body?.semester);
    const date = body?.tanggalMulai;
    if (!period || !validAcademicStart(period,date)) return NextResponse.json({error:"Periode/tanggal tidak valid. Tanggal mulai maksimal 45 hari dari 1 Januari atau 1 Juli."},{status:400});
    await prisma.$transaction(async tx=>{
      const actor = await tx.user.findUnique({where:{id:session.user.id},select:{role:true,aktif:true}});
      if (!actor?.aktif || actor.role !== "ADMIN") throw new SettingError(403,"Akses ADMIN diperlukan");
      const starts = await loadAcademicStarts(tx);
      const previous = academicStartForPeriod(period,starts);
      const today = todayJakarta().toISOString().slice(0,10);
      if (body.expectedTanggalMulai !== previous) throw new SettingError(409,"Pengaturan telah berubah. Muat ulang terlebih dahulu.");
      if (previous === date) return;
      if (previous <= today || date <= today) throw new SettingError(409,"Periode yang sudah mulai tidak dapat diubah. Pilih tanggal mulai mendatang.");
      const [from,to] = [previous,date].sort().map(key=>new Date(key+"T00:00:00Z"));
      const [attendance,swap] = await Promise.all([
        tx.absensi.count({where:{tipe:"JAM_MENGAJAR",tanggal:{gte:from,lt:to}}}),
        tx.tukarJadwal.count({where:{status:{in:["MENUNGGU","DISETUJUI"]},OR:[{tanggalJadwalPengaju:{gte:from,lt:to}},{tanggalJadwalPenerima:{gte:from,lt:to}}]}}),
      ]);
      if (attendance || swap) throw new SettingError(409,"Rentang perubahan sudah memiliki absensi mengajar atau pertukaran jadwal. Selesaikan data terkait terlebih dahulu.");
      const id = academicStartId(period);
      const value = new Date(date+"T00:00:00Z");
      const data = {judul:`Mulai Semester ${period.semester==="GANJIL"?"Ganjil":"Genap"} ${period.tahunAjaran}`,deskripsi:"Tanggal efektif operasional EduPresence",tipe:"SEMESTER" as const,tanggalMulai:value,tanggalSelesai:value};
      await tx.kalenderAkademik.upsert({where:{id},create:{id,...data},update:data});
    },{isolationLevel:Prisma.TransactionIsolationLevel.Serializable});
    return NextResponse.json({success:true});
  } catch(error) {
    if (error instanceof SettingError) return NextResponse.json({error:error.message},{status:error.status});
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code==="P2034") return NextResponse.json({error:"Data berubah bersamaan, muat ulang dan coba lagi"},{status:409});
    console.error("ACADEMIC_PERIOD_PUT",error);
    return NextResponse.json({error:"Gagal menyimpan periode akademik"},{status:500});
  }
}
