import assert from "node:assert/strict";

async function main() {
  assert.equal(
    process.env.EDU_INTEGRATION_TEST,
    "1",
    "Integration test must be explicitly enabled",
  );

  assert.ok(process.env.EDU_TEST_MARKER);

  const url = new URL(process.env.DATABASE_URL ?? "");

  assert.equal(url.hostname, "127.0.0.1");
  assert.equal(url.pathname, "/edupresence_test");

  const { prisma } = await import("../../src/lib/prisma");

  try {
    const connection = await prisma.$queryRaw<
      Array<{ database: string; marker: string }>
    >`
      SELECT
        current_database()::text AS database,
        marker
      FROM public.edu_integration_guard
    `;

    assert.equal(connection.length, 1);
    assert.equal(
      connection[0].database,
      "edupresence_test",
    );
    assert.equal(
      connection[0].marker,
      process.env.EDU_TEST_MARKER,
    );

    console.log("PASS: Verified isolated database connection");

    const {
      buatPeriodeFakultatif,
      ubahPeriodeFakultatif,
      publikasiPeriodeFakultatif,
      batalkanPeriodeFakultatif,
    } = await import(
      "../../src/lib/fakultatif/periode-management"
    );

    const {
      buatShiftFakultatif,
      ubahShiftFakultatif,
      aturPenugasanFakultatif,
      setStatusShiftFakultatif,
    } = await import(
      "../../src/lib/fakultatif/shift-management"
    );

    const { getModeOperasional } = await import(
      "../../src/lib/fakultatif/periode"
    );

    const { todayJakarta } = await import(
      "../../src/lib/time"
    );

    const today = todayJakarta();

    function date(offset: number) {
      return new Date(
        today.getTime() + offset * 86400000,
      );
    }

    function dateString(offset: number) {
      return date(offset).toISOString().slice(0, 10);
    }

    let passed = 0;

    function pass(message: string) {
      passed += 1;
      console.log(`PASS: INT-${passed} ${message}`);
    }

    const ADMIN = "int-admin";
    const GURU_A = "int-guru-a";
    const GURU_B = "int-guru-b";
    const STAFF = "int-staff";
    const INACTIVE = "int-inactive";
    const INACTIVE_ADMIN = "int-inactive-admin";

    await prisma.user.createMany({
      data: [
        {
          id: ADMIN,
          nama: "Admin Integration",
          nip: "INT-ADMIN",
          password: "dummy",
          role: "ADMIN",
          aktif: true,
        },
        {
          id: GURU_A,
          nama: "Guru A",
          nip: "INT-GURU-A",
          password: "dummy",
          role: "GURU",
          aktif: true,
        },
        {
          id: GURU_B,
          nama: "Guru B",
          nip: "INT-GURU-B",
          password: "dummy",
          role: "GURU",
          aktif: true,
        },
        {
          id: STAFF,
          nama: "Staff Integration",
          nip: "INT-STAFF",
          password: "dummy",
          role: "STAFF",
          aktif: true,
        },
        {
          id: INACTIVE,
          nama: "Guru Inaktif",
          nip: "INT-INACTIVE",
          password: "dummy",
          role: "GURU",
          aktif: false,
        },
        {
          id: INACTIVE_ADMIN,
          nama: "Admin Inaktif",
          nip: "INT-INACTIVE-ADMIN",
          password: "dummy",
          role: "ADMIN",
          aktif: false,
        },
      ],
    });

    const input = {
      nama: "Periode Integration",
      tanggalMulai: dateString(2),
      tanggalSelesai: dateString(4),
      batasAbsensi: "22:30",
    };

    const pagi = {
      nama: "Pagi",
      tanggal: dateString(2),
      jamMulai: "07:00",
      jamSelesai: "12:00",
      jamBukaScan: "06:45",
      jamBatasHadir: "07:30",
      jamTutupScan: "12:00",
      jamMonitoring: "07:30",
    };

    const siang = {
      nama: "Siang",
      tanggal: dateString(2),
      jamMulai: "12:00",
      jamSelesai: "17:00",
      jamBukaScan: "12:00",
      jamBatasHadir: "12:30",
      jamTutupScan: "17:00",
      jamMonitoring: "12:30",
    };

    assert.equal(
      (await getModeOperasional(date(2))).mode,
      "REGULER",
    );
    pass("No published period defaults to REGULER");

    await assert.rejects(
      () => buatPeriodeFakultatif(GURU_A, input),
      /AKSES_DITOLAK/,
    );
    pass("Teacher cannot create period");

    await assert.rejects(
      () => buatPeriodeFakultatif(INACTIVE_ADMIN, input),
      /AKSES_DITOLAK/,
    );
    pass("Inactive admin denied");

    const periode = await buatPeriodeFakultatif(
      ADMIN, input,
    );

    assert.equal(periode.status, "DRAFT");
    pass("Admin creates draft period");

    const edited = await ubahPeriodeFakultatif(
      ADMIN,
      periode.id,
      { ...input, nama: "Periode Integration Edited" },
    );

    assert.equal(
      edited.nama,
      "Periode Integration Edited",
    );
    pass("Draft period updated");

    assert.equal(
      (await getModeOperasional(date(2))).mode,
      "REGULER",
    );
    pass("Draft period does not activate faculty mode");

    await assert.rejects(
      () => publikasiPeriodeFakultatif(
        ADMIN, periode.id,
      ),
      /SHIFT_BELUM_TERSEDIA/,
    );
    pass("Empty period cannot be published");

    const shiftPagi = await buatShiftFakultatif(
      ADMIN, periode.id, pagi,
    );

    const shiftSiang = await buatShiftFakultatif(
      ADMIN, periode.id, siang,
    );

    pass("Dynamic shifts persisted");

    await aturPenugasanFakultatif(ADMIN, shiftPagi.id, [STAFF]);
    assert.equal(await prisma.penugasanFakultatif.count({
      where: { shiftId: shiftPagi.id, userId: STAFF },
    }), 1);
    await assert.rejects(
      () => aturPenugasanFakultatif(ADMIN, shiftPagi.id, [ADMIN]),
      /PENUGASAN_GURU_TIDAK_VALID/,
    );
    pass("Active staff eligible; admin without eligible roles denied");

    await assert.rejects(
      () => aturPenugasanFakultatif(
        ADMIN, shiftPagi.id, [INACTIVE],
      ),
      /PENUGASAN_GURU_TIDAK_VALID/,
    );
    pass("Inactive teacher assignment rejected");

    await aturPenugasanFakultatif(
      ADMIN, shiftPagi.id, [GURU_A],
    );

    await aturPenugasanFakultatif(
      ADMIN, shiftSiang.id, [GURU_A, GURU_B, STAFF],
    );

    assert.equal(
      await prisma.penugasanFakultatif.count({
        where: {
          userId: GURU_A,
          shift: { periodeId: periode.id },
        },
      }),
      2,
    );
    pass("One teacher assigned to multiple adjacent shifts");

    await assert.rejects(
      () => ubahShiftFakultatif(
        ADMIN,
        shiftSiang.id,
        {
          ...siang,
          jamBukaScan: "11:45",
        },
      ),
      /PENUGASAN_SHIFT_BENTROK/,
    );
    pass("Overlapping scan windows rejected");

    const nonaktif = await setStatusShiftFakultatif(
      ADMIN,
      shiftPagi.id,
      false,
      "Test deactivate",
    );

    assert.equal(nonaktif.aktif, false);

    assert.equal(
      await prisma.penugasanFakultatif.count({
        where: { shiftId: shiftPagi.id },
      }),
      1,
    );

    pass("Soft deactivation preserves assignments");

    const aktif = await setStatusShiftFakultatif(
      ADMIN,
      shiftPagi.id,
      true,
      "Test reactivate",
    );

    assert.equal(aktif.aktif, true);
    pass("Draft shift reactivated");

    const published = await publikasiPeriodeFakultatif(
      ADMIN, periode.id,
    );

    assert.equal(published.status, "PUBLISHED");
    assert.ok(published.publishedAt);
    pass("Period published successfully");

    assert.equal(
      (await getModeOperasional(date(1))).mode,
      "REGULER",
    );

    assert.equal(
      (await getModeOperasional(date(2))).mode,
      "FAKULTATIF",
    );

    assert.equal(
      (await getModeOperasional(date(4))).mode,
      "FAKULTATIF",
    );

    assert.equal(
      (await getModeOperasional(date(5))).mode,
      "REGULER",
    );

    pass("Database-backed mode resolver respects date boundaries");

    await assert.rejects(
      () => ubahPeriodeFakultatif(
        ADMIN, periode.id, input,
      ),
      /PERIODE_BUKAN_DRAFT/,
    );
    pass("Published period configuration locked");

    await assert.rejects(
      () => aturPenugasanFakultatif(
        ADMIN, shiftPagi.id, [GURU_B],
      ),
      /ALASAN_PERUBAHAN_WAJIB_DIISI/,
    );
    pass("Published assignment change requires reason");

    await aturPenugasanFakultatif(
      ADMIN,
      shiftPagi.id,
      [GURU_B],
      "Test replacement",
    );

    const replacement =
      await prisma.penugasanFakultatif.findMany({
        where: { shiftId: shiftPagi.id },
      });

    assert.equal(replacement.length, 1);
    assert.equal(replacement[0].userId, GURU_B);
    pass("Published teacher replacement persisted");

    const overlap = await buatPeriodeFakultatif(
      ADMIN,
      { ...input, nama: "Overlap Test" },
    );

    const overlapShift = await buatShiftFakultatif(
      ADMIN, overlap.id, pagi,
    );

    await aturPenugasanFakultatif(
      ADMIN, overlapShift.id, [GURU_A],
    );

    await assert.rejects(
      () => publikasiPeriodeFakultatif(
        ADMIN, overlap.id,
      ),
      /PERIODE_FAKULTATIF_OVERLAP/,
    );
    pass("Overlapping publication rejected");

    const audit = await prisma.auditFakultatif.findMany({
      where: { periodeId: periode.id },
    });

    for (const aksi of [
      "PERIODE_DIBUAT",
      "PERIODE_DIUBAH",
      "SHIFT_DIBUAT",
      "PENUGASAN_DIUBAH",
      "SHIFT_DINONAKTIFKAN",
      "SHIFT_DIAKTIFKAN",
      "PERIODE_DIPUBLIKASIKAN",
    ]) {
      assert.ok(
        audit.some((item) => item.aksi === aksi),
        `Missing audit action: ${aksi}`,
      );
    }

    assert.ok(
      audit.every((item) => item.actorId === ADMIN),
    );

    assert.ok(
      audit.some(
        (item) =>
          item.alasan === "Test replacement" &&
          item.sebelum !== null &&
          item.sesudah !== null,
      ),
    );

    pass("Audit records contain actor and change snapshots");

    await assert.rejects(
      () => buatPeriodeFakultatif(
        ADMIN,
        { ...input, nama: "FORCE_AUDIT_FAILURE" },
      ),
    );

    assert.equal(
      await prisma.periodeFakultatif.count({
        where: {
          nama: "FORCE_AUDIT_FAILURE",
        },
      }),
      0,
    );

    pass("Audit failure rolls back period creation");

    const batal = await batalkanPeriodeFakultatif(
      ADMIN,
      periode.id,
      "Test cancellation",
    );

    assert.equal(batal.status, "DIBATALKAN");

    assert.equal(
      (await getModeOperasional(date(2))).mode,
      "REGULER",
    );

    pass("Future period cancellation restores regular mode");

    const concurrentPeriod = await buatPeriodeFakultatif(
      ADMIN,
      {
        ...input,
        nama: "Concurrency Test",
        tanggalMulai: dateString(6),
        tanggalSelesai: dateString(8),
      },
    );

    const first = await buatShiftFakultatif(
      ADMIN,
      concurrentPeriod.id,
      {
        ...pagi,
        tanggal: dateString(6),
      },
    );

    const second = await buatShiftFakultatif(
      ADMIN,
      concurrentPeriod.id,
      {
        ...pagi,
        nama: "Shift Overlap",
        tanggal: dateString(6),
        jamMulai: "08:00",
        jamBukaScan: "07:45",
        jamBatasHadir: "08:30",
        jamMonitoring: "08:30",
      },
    );

    const results = await Promise.allSettled([
      aturPenugasanFakultatif(
        ADMIN, first.id, [GURU_A],
      ),
      aturPenugasanFakultatif(
        ADMIN, second.id, [GURU_A],
      ),
    ]);

    assert.equal(
      results.filter(
        (result) => result.status === "fulfilled",
      ).length,
      1,
    );

    const rejected = results.find(
      (result) => result.status === "rejected",
    );

    assert.ok(rejected);

    const error = rejected.reason;

    assert.ok(
      error?.code === "P2034" ||
      error?.code === "PENUGASAN_SHIFT_BENTROK",
      "Unexpected concurrent assignment failure",
    );

    assert.equal(
      await prisma.penugasanFakultatif.count({
        where: {
          userId: GURU_A,
          shift: {
            periodeId: concurrentPeriod.id,
          },
        },
      }),
      1,
    );

    pass("Concurrent overlapping assignments cannot both succeed");

    assert.equal(passed, 24);

    console.log("");
    console.log(
      `BACKEND INTEGRATION RESULT: ${passed}/24 PASS`,
    );
  } finally {
    await prisma.$disconnect();
  }
}

main().catch((error: unknown) => {
  console.error("BACKEND INTEGRATION FAILED", error);
  process.exitCode = 1;
});
