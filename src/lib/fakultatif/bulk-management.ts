import { prisma } from "@/lib/prisma";
import { todayJakarta, timeJakarta } from "@/lib/time";
import { FakultatifError, assertPeriodeDraft } from "./periode-rules";
import { assertShiftBelumDibuka } from "./shift-rules";
import { buildBulk } from "./bulk-rules";

export async function buatJadwalBerulang(actorId: string, periodeId: string, input: Record<string, unknown>) {
  return prisma.$transaction(async tx => {
    const actor = await tx.user.findUnique({where: {id: actorId}, select: {aktif: true, role: true}});
    if (!actor?.aktif || actor.role !== "ADMIN") throw new FakultatifError("AKSES_DITOLAK", 403);
    const periode = await tx.periodeFakultatif.findUnique({where: {id: periodeId}});
    if (!periode) throw new FakultatifError("PERIODE_TIDAK_DITEMUKAN", 404);
    assertPeriodeDraft(periode);
    const plan = buildBulk(input, periode);
    const now = new Date();
    for (const shift of plan.shifts) assertShiftBelumDibuka(shift, todayJakarta(now), timeJakarta(now));
    const existing = await tx.shiftFakultatif.findFirst({where: {periodeId, tanggal: {gte: plan.from, lte: plan.to}}, select: {id: true}});
    if (existing) throw new FakultatifError("BULK_TANGGAL_SUDAH_TERISI", 409);
    const userIds = [...new Set(plan.shifts.flatMap(s => s.userIds))];
    const users = await tx.user.count({where: {id: {in: userIds}, aktif: true, OR: [{role: {in: ["GURU", "STAFF"]}}, {rolesTambahan: {hasSome: ["GURU", "STAFF"]}}]}});
    if (users !== userIds.length) throw new FakultatifError("PENUGASAN_GURU_TIDAK_VALID", 409);
    let total = 0;
    for (const {userIds, ...data} of plan.shifts) {
      const shift = await tx.shiftFakultatif.create({data: {...data, periodeId, penugasan: {create: userIds.map(userId => ({userId}))}}});
      total += userIds.length;
      await tx.auditFakultatif.create({data: {actorId, periodeId, aksi: "SHIFT_DIBUAT_BULK", entityType: "SHIFT", entityId: shift.id, sesudah: {...data, tanggal: data.tanggal.toISOString().slice(0, 10), userIds}}});
    }
    return {jumlahShift: plan.shifts.length, jumlahPenugasan: total};
  }, {isolationLevel: "Serializable", timeout: 30000});
}
