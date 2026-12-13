import type { Prisma } from "@/generated/prisma/client";
import { prisma } from "@/lib/prisma";
import { todayJakarta, timeJakarta } from "@/lib/time";
import { getModeOperasional } from "./periode";
import { jalurAbsensi, pilihShiftScan, statusScanShift, statusTargetShift } from "./attendance-rules";

export class FakultatifScanError extends Error {
  constructor(message: string, readonly status: number) { super(message); }
}

async function konteks(tx: Prisma.TransactionClient, userId: string, now: Date) {
  const tanggal = todayJakarta(now);
  const jam = timeJakarta(now);
  const mode = await getModeOperasional(tanggal, tx);
  const user = await tx.user.findUnique({where: {id: userId}, select: {aktif: true, role: true, rolesTambahan: true}});
  if (!user?.aktif) throw new FakultatifScanError("Akun tidak aktif atau tidak tersedia", 403);
  const roles = [user.role, ...user.rolesTambahan];
  const penugasan = mode.mode === "FAKULTATIF" && roles.includes("GURU")
    ? await tx.penugasanFakultatif.findMany({
      where: {userId, shift: {periodeId: mode.periode.id, tanggal, aktif: true}},
      include: {shift: true, absensi: true},
      orderBy: {shift: {jamMulai: "asc"}},
    }) : [];
  const jalur = jalurAbsensi(mode.mode, user.aktif, roles, penugasan.length);
  if (jalur === "DITOLAK") throw new FakultatifScanError("Absensi fakultatif hanya tersedia untuk guru dan staf yang berwenang", 403);
  return {tanggal, jam, mode, penugasan, jalur};
}

async function izinAktif(tx: Prisma.TransactionClient, userId: string, tanggal: Date) {
  return tx.izin.findFirst({
    where: {userId, status: "APPROVED", tanggalMulai: {lte: tanggal}, tanggalAkhir: {gte: tanggal}},
    select: {id: true, jenisIzin: true}, orderBy: {createdAt: "desc"},
  });
}

export async function routeScanFakultatif(userId: string, kodeQr: string, now: Date) {
  return prisma.$transaction(async tx => {
    const c = await konteks(tx, userId, now);
    if (c.jalur === "REGULER") return {jalur: c.jalur, hasil: null};
    if (c.jalur === "STAFF") {
      if (kodeQr !== "ABSEN_BERANGKAT" && kodeQr !== "ABSEN_PULANG") throw new FakultatifScanError("Absensi jam mengajar tidak berlaku selama fakultatif", 400);
      return {jalur: c.jalur, hasil: null};
    }
    if (c.jalur === "TANPA_SHIFT") throw new FakultatifScanError("Tidak ada penugasan pendampingan hari ini", 400);
    if (kodeQr !== "ABSEN_BERANGKAT") throw new FakultatifScanError("Gunakan QR Absen Berangkat untuk pendampingan fakultatif", 400);
    if (c.mode.mode !== "FAKULTATIF") throw new Error("MODE_INVALID");
    const izin = await izinAktif(tx, userId, c.tanggal);
    if (izin) throw new FakultatifScanError("Absensi tidak dapat dilakukan karena izin atau sakit telah tercatat hari ini", 409);
    const candidates = c.penugasan.map(p => ({...p.shift, assignment: p}));
    const slot = pilihShiftScan(candidates, c.jam, c.mode.periode.batasAbsensi);
    if (!slot) throw new FakultatifScanError("Belum atau sudah di luar waktu scan shift Anda", 400);
    if (slot.assignment.absensi) throw new FakultatifScanError("Absensi shift ini sudah tercatat", 409);
    const status = statusScanShift(c.jam, slot.jamBatasHadir);
    const a = await tx.absensiFakultatif.create({data: {penugasanId: slot.assignment.id, status, sumber: "QR", waktuScan: now}});
    return {jalur: c.jalur, hasil: {
      success: true, id: a.id, tipe: "FAKULTATIF", status, waktu: c.jam,
      ruangan: "QR Absen Berangkat", shiftId: slot.id, penugasanId: slot.assignment.id,
      namaShift: slot.nama, sumberJadwal: null, tukarJadwalId: null, ditukarDengan: null,
    }};
  }, {isolationLevel: "Serializable"});
}

export async function targetFakultatif(userId: string, now: Date) {
  return prisma.$transaction(async tx => {
    const c = await konteks(tx, userId, now);
    if (c.jalur === "REGULER" || c.jalur === "STAFF") return {jalur: c.jalur, targets: null};
    const izin = await izinAktif(tx, userId, c.tanggal);
    return {jalur: c.jalur, targets: c.penugasan.map(p => ({
      tipe: "FAKULTATIF", penugasanId: p.id, shiftId: p.shiftId,
      label: "Pendampingan " + p.shift.nama,
      detail: p.shift.jamMulai + " – " + p.shift.jamSelesai + " WIB",
      status: statusTargetShift(p.absensi?.status ?? null, izin?.jenisIzin ?? null, c.jam, p.shift.jamTutupScan),
      waktuScan: p.absensi?.waktuScan ?? null,
      ruangan: p.absensi?.sumber === "QR" ? "QR Absen Berangkat" : null,
      sumberStatus: p.absensi ? "ABSENSI" : izin ? "IZIN" : null,
      izinId: p.absensi ? null : izin?.id ?? null,
      jenisIzin: p.absensi ? null : izin?.jenisIzin ?? null,
    }))};
  }, {isolationLevel: "RepeatableRead"});
}
