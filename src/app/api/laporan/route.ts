import { roleHistorySelect, rolesInRange, rolesOnDate, type RoleHistoryState } from "@/lib/employee-role-history";
import { loadAcademicStarts } from "@/lib/academic-period-store";
import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { auth } from "@/lib/auth";
import { reportAccessStatus } from "@/lib/report-access";
import { academicPeriodForDate, academicPeriodsForDates, sameAcademicPeriod } from "@/lib/academic-period";
import { assignmentCounts, efDateKeys, regularAttendanceRequired, reportUserDateKey } from "@/lib/fakultatif/report-rules";

function parseTanggalJakarta(tanggalStr: string) {
  const [year, month, day] = tanggalStr.split("-").map(Number);

  return new Date(year, month - 1, day);
}

function getTanggalKey(tanggal: Date) {
  return tanggal.toLocaleDateString("sv-SE", {
    timeZone: "Asia/Jakarta",
  });
}

function getDaftarTanggal(mulai: Date, selesai: Date) {
  const hasil: Date[] = [];
  const current = new Date(mulai);

  current.setHours(0, 0, 0, 0);

  const batas = new Date(selesai);
  batas.setHours(0, 0, 0, 0);

  while (current <= batas) {
    hasil.push(new Date(current));
    current.setDate(current.getDate() + 1);
  }

  return hasil;
}

function getHariEnum(tanggal: Date) {
  const hariMap: Record<number, string | null> = {
    0: null,
    1: "SENIN",
    2: "SELASA",
    3: "RABU",
    4: "KAMIS",
    5: "JUMAT",
    6: "SABTU",
  };

  return hariMap[tanggal.getDay()];
}

function getStatusDariIzin(jenisIzin: string) {
  return jenisIzin === "SAKIT" ? "SAKIT" : "IZIN";
}

export async function GET(req: Request) {
  try {
    const access = await reportAccessStatus(await auth());
    if (access !== 200) {
      return NextResponse.json({ error: access === 401 ? "Unauthorized" : "Anda tidak memiliki akses laporan" }, { status: access });
    }

    const { searchParams } = new URL(req.url);

    const tipe = searchParams.get("tipe") ?? "kehadiran";
    const periode = searchParams.get("periode") ?? "bulanan";

    const tipeValid = ["kehadiran", "mengajar", "kepulangan"];
    const periodeValid = ["harian", "mingguan", "bulanan"];

    if (!tipeValid.includes(tipe)) {
      return NextResponse.json(
        { error: "Jenis laporan tidak valid" },
        { status: 400 },
      );
    }

    if (!periodeValid.includes(periode)) {
      return NextResponse.json(
        { error: "Periode laporan tidak valid" },
        { status: 400 },
      );
    }

    const tanggalStr =
      searchParams.get("tanggal") ??
      new Date().toLocaleDateString("sv-SE", {
        timeZone: "Asia/Jakarta",
      });

    const tanggal = parseTanggalJakarta(tanggalStr);

    let tanggalMulai: Date;
    let tanggalSelesai: Date;

    if (periode === "harian") {
      tanggalMulai = new Date(tanggal);
      tanggalMulai.setHours(0, 0, 0, 0);

      tanggalSelesai = new Date(tanggal);
      tanggalSelesai.setHours(23, 59, 59, 999);
    } else if (periode === "mingguan") {
      const day = tanggal.getDay();
      const diff = tanggal.getDate() - day + (day === 0 ? -6 : 1);

      tanggalMulai = new Date(tanggal);
      tanggalMulai.setDate(diff);
      tanggalMulai.setHours(0, 0, 0, 0);

      tanggalSelesai = new Date(tanggalMulai);

      // Senin sampai Sabtu
      tanggalSelesai.setDate(tanggalMulai.getDate() + 5);
      tanggalSelesai.setHours(23, 59, 59, 999);
    } else {
      tanggalMulai = new Date(tanggal.getFullYear(), tanggal.getMonth(), 1);

      tanggalMulai.setHours(0, 0, 0, 0);

      tanggalSelesai = new Date(
        tanggal.getFullYear(),
        tanggal.getMonth() + 1,
        0,
      );

      tanggalSelesai.setHours(23, 59, 59, 999);
    }

    // Legacy response shape retained; exclude EF obligations consistently with V2.
    const from = new Date(getTanggalKey(tanggalMulai) + "T00:00:00Z");
    const to = new Date(getTanggalKey(tanggalSelesai) + "T00:00:00Z");
    const { periods, assignments, roleUsers } = await prisma.$transaction(async tx => {
      const periods = await tx.periodeFakultatif.findMany({
        where: { status: "PUBLISHED", tanggalMulai: { lte: to }, tanggalSelesai: { gte: from } },
      });
      const roleUsers = await tx.user.findMany({ where: {aktif:true,role:{in:["GURU","STAFF"]}}, select:{id:true,role:true,rolesTambahan:true,roleTransitions:roleHistorySelect} });
      const roleById = new Map(roleUsers.map(u=>[u.id,u]));
      const rawAssignments = await tx.penugasanFakultatif.findMany({
        where: {
          shift: { aktif: true, periodeId: { in: periods.map(p => p.id) }, tanggal: { gte: from, lte: to } },
          user: { aktif: true },
        },
        select: { userId: true, shift: { select: { tanggal: true } } },
      });
      const assignments = rawAssignments.filter(p=>{const u=roleById.get(p.userId);return !!u && rolesOnDate(u,getTanggalKey(p.shift.tanggal)).includes("GURU");});
      return { periods, assignments, roleUsers };
    }, { isolationLevel: "RepeatableRead" });
    const dates: Date[] = [];
    for (let d = from.getTime(); d <= to.getTime(); d += 86400000) dates.push(new Date(d));
    const efDates = efDateKeys(dates, periods);
    const counts = assignmentCounts(assignments.map(p => ({ userId: p.userId, tanggal: getTanggalKey(p.shift.tanggal) })));
    const historyById = new Map(roleUsers.map(u=>[u.id,u]));
    const historical = (id: string, fallback: RoleHistoryState) => historyById.get(id) ?? fallback;
    const regularRequired = (user: { id: string; role: string; rolesTambahan: string[] }, tanggal: Date) => {
      const key = getTanggalKey(tanggal);
      return regularAttendanceRequired(efDates.has(key), rolesOnDate(historical(user.id,user),key), counts.get(reportUserDateKey(user.id, key)) ?? 0);
    };

    /**
     * LAPORAN KEHADIRAN
     */
    if (tipe === "kehadiran") {
      const users = await prisma.user.findMany({
        where: {
          role: {
            in: ["GURU", "STAFF"],
          },
          aktif: true,
        },
        select: {
          id: true,
          nama: true,
          nip: true,
          role: true,
          rolesTambahan: true,
        },
        orderBy: {
          nama: "asc",
        },
      });

      const [semuaAbsensi, semuaIzin] = await Promise.all([
        prisma.absensi.findMany({
          where: {
            tipe: "BERANGKAT",
            tanggal: {
              gte: tanggalMulai,
              lte: tanggalSelesai,
            },
            user: {
              role: {
                in: ["GURU", "STAFF"],
              },
              aktif: true,
            },
          },
          select: {
            userId: true,
            status: true,
            tanggal: true,
          },
        }),

        prisma.izin.findMany({
          where: {
            status: "APPROVED",
            tanggalMulai: {
              lte: tanggalSelesai,
            },
            tanggalAkhir: {
              gte: tanggalMulai,
            },
            user: {
              role: {
                in: ["GURU", "STAFF"],
              },
              aktif: true,
            },
          },
          select: {
            userId: true,
            jenisIzin: true,
            tanggalMulai: true,
            tanggalAkhir: true,
          },
        }),
      ]);

      const rekapAbsensi = new Map<
        string,
        {
          hadir: number;
          terlambat: number;
          izin: number;
          sakit: number;
          alpha: number;
          total: number;
        }
      >();

      const absensiAktualKeys = new Set(
        semuaAbsensi.map(
          (absensi) => `${absensi.userId}-${getTanggalKey(absensi.tanggal)}`,
        ),
      );

      const usersById = new Map(users.map(user => [user.id, user]));
      for (const absensi of semuaAbsensi) {
        const user = usersById.get(absensi.userId);
        if (!user || !regularRequired(user, absensi.tanggal)) continue;
        const rekap = rekapAbsensi.get(absensi.userId) ?? {
          hadir: 0,
          terlambat: 0,
          izin: 0,
          sakit: 0,
          alpha: 0,
          total: 0,
        };

        if (absensi.status === "HADIR") {
          rekap.hadir++;
        }

        if (absensi.status === "TERLAMBAT") {
          rekap.terlambat++;
        }

        if (absensi.status === "IZIN") {
          rekap.izin++;
        }

        if (absensi.status === "SAKIT") {
          rekap.sakit++;
        }

        if (absensi.status === "ALPHA") {
          rekap.alpha++;
        }

        rekap.total++;

        rekapAbsensi.set(absensi.userId, rekap);
      }

      for (const izin of semuaIzin) {
        const mulai =
          izin.tanggalMulai > tanggalMulai ? izin.tanggalMulai : tanggalMulai;

        const selesai =
          izin.tanggalAkhir < tanggalSelesai
            ? izin.tanggalAkhir
            : tanggalSelesai;

        for (const tanggalIzin of getDaftarTanggal(mulai, selesai)) {
          // Minggu tidak dihitung sebagai hari kehadiran
          if (tanggalIzin.getDay() === 0) {
            continue;
          }

          const user = usersById.get(izin.userId);
          if (!user || !regularRequired(user, tanggalIzin)) continue;
          const key = `${izin.userId}-${getTanggalKey(tanggalIzin)}`;

          // Absensi aktual lebih diprioritaskan
          if (absensiAktualKeys.has(key)) {
            continue;
          }

          const rekap = rekapAbsensi.get(izin.userId) ?? {
            hadir: 0,
            terlambat: 0,
            izin: 0,
            sakit: 0,
            alpha: 0,
            total: 0,
          };

          const statusIzin = getStatusDariIzin(izin.jenisIzin);

          if (statusIzin === "SAKIT") {
            rekap.sakit++;
          } else {
            rekap.izin++;
          }

          rekap.total++;

          rekapAbsensi.set(izin.userId, rekap);
        }
      }

      const laporan = users.map((user) => {
        const rekap = rekapAbsensi.get(user.id) ?? {
          hadir: 0,
          terlambat: 0,
          izin: 0,
          sakit: 0,
          alpha: 0,
          total: 0,
        };

        const totalHadir = rekap.hadir + rekap.terlambat;

        return {
          nama: user.nama,
          nip: user.nip,
          role: rolesInRange(historical(user.id,user),getTanggalKey(from),getTanggalKey(to)).includes(user.role) ? user.role : rolesInRange(historical(user.id,user),getTanggalKey(from),getTanggalKey(to)).includes("GURU") ? "GURU" : "STAFF",

          hadir: rekap.hadir,
          terlambat: rekap.terlambat,
          izin: rekap.izin,
          sakit: rekap.sakit,
          alpha: rekap.alpha,

          total: rekap.total,

          persentase:
            rekap.total > 0 ? Math.round((totalHadir / rekap.total) * 100) : 0,
        };
      });

      return NextResponse.json({
        tipe,
        periode,
        tanggalMulai,
        tanggalSelesai,
        laporan,
      });
    }

    /**
     * LAPORAN MENGAJAR
     */
    if (tipe === "mengajar") {
      const starts = await loadAcademicStarts();
      const guruCandidates = await prisma.guru.findMany({
        where: {
          user: {
            aktif: true,
          },
        },
        include: {
          user: true,
          jadwal: {
            where: {
              aktif: true,
              OR: academicPeriodsForDates(dates, starts),
            },
            select: {
              id: true,
              hari: true,
              tahunAjaran: true,
              semester: true,
            },
          },
        },
        orderBy: {
          user: {
            nama: "asc",
          },
        },
      });

      const guru = guruCandidates.filter(g=>rolesInRange(historical(g.userId,g.user),getTanggalKey(from),getTanggalKey(to)).includes("GURU"));
      const [semuaAbsensi, semuaIzin] = await Promise.all([
        prisma.absensi.findMany({
          where: {
            tipe: "JAM_MENGAJAR",
            tanggal: {
              gte: tanggalMulai,
              lte: tanggalSelesai,
            },
          },
          select: {
            userId: true,
            jadwalId: true,
            jadwal: { select: { tahunAjaran: true, semester: true } },
            status: true,
            tanggal: true,
          },
        }),

        prisma.izin.findMany({
          where: {
            status: "APPROVED",
            tanggalMulai: {
              lte: tanggalSelesai,
            },
            tanggalAkhir: {
              gte: tanggalMulai,
            },
            user: {
              role: { in: ["GURU", "STAFF"] },
              aktif: true,
            },
          },
          select: {
            userId: true,
            jenisIzin: true,
            tanggalMulai: true,
            tanggalAkhir: true,
          },
        }),
      ]);

      const absensiJadwalAktualKeys = new Set(
        semuaAbsensi
          .filter((absensi) => absensi.jadwalId)
          .map(
            (absensi) =>
              `${absensi.userId}-${absensi.jadwalId}-${getTanggalKey(
                absensi.tanggal,
              )}`,
          ),
      );

      const guruByUserId = new Map(guru.map((g) => [g.userId, g]));

      const rekapAbsensi = new Map<
        string,
        {
          hadir: number;
          terlambat: number;
          izin: number;
          sakit: number;
          alpha: number;
          total: number;
        }
      >();

      for (const absensi of semuaAbsensi) {
        const owner = guruByUserId.get(absensi.userId);
        if (!owner || !rolesOnDate(historical(owner.userId,owner.user),getTanggalKey(absensi.tanggal)).includes("GURU")) continue;
        if (efDates.has(getTanggalKey(absensi.tanggal))) continue;
        if (absensi.jadwal && !sameAcademicPeriod(absensi.jadwal, academicPeriodForDate(new Date(getTanggalKey(absensi.tanggal) + "T00:00:00Z"), starts))) continue;
        const rekap = rekapAbsensi.get(absensi.userId) ?? {
          hadir: 0,
          terlambat: 0,
          izin: 0,
          sakit: 0,
          alpha: 0,
          total: 0,
        };

        if (absensi.status === "HADIR") {
          rekap.hadir++;
        }

        if (absensi.status === "TERLAMBAT") {
          rekap.terlambat++;
        }

        if (absensi.status === "IZIN") {
          rekap.izin++;
        }

        if (absensi.status === "SAKIT") {
          rekap.sakit++;
        }

        if (absensi.status === "ALPHA") {
          rekap.alpha++;
        }

        rekap.total++;

        rekapAbsensi.set(absensi.userId, rekap);
      }

      for (const izin of semuaIzin) {
        const dataGuru = guruByUserId.get(izin.userId);

        if (!dataGuru) {
          continue;
        }

        const mulai =
          izin.tanggalMulai > tanggalMulai ? izin.tanggalMulai : tanggalMulai;

        const selesai =
          izin.tanggalAkhir < tanggalSelesai
            ? izin.tanggalAkhir
            : tanggalSelesai;

        for (const tanggalIzin of getDaftarTanggal(mulai, selesai)) {
          if (!rolesOnDate(historical(dataGuru.userId,dataGuru.user),getTanggalKey(tanggalIzin)).includes("GURU")) continue;
          if (efDates.has(getTanggalKey(tanggalIzin))) continue;
          const hariIzin = getHariEnum(tanggalIzin);

          if (!hariIzin) {
            continue;
          }

          const jadwalPadaHariItu = dataGuru.jadwal.filter(
            (jadwal) => jadwal.hari === hariIzin && sameAcademicPeriod(jadwal, academicPeriodForDate(new Date(getTanggalKey(tanggalIzin) + "T00:00:00Z"), starts)),
          );

          for (const jadwal of jadwalPadaHariItu) {
            const key = `${izin.userId}-${jadwal.id}-${getTanggalKey(tanggalIzin)}`;

            // Scan atau input absensi aktual mengalahkan izin
            if (absensiJadwalAktualKeys.has(key)) {
              continue;
            }

            const rekap = rekapAbsensi.get(izin.userId) ?? {
              hadir: 0,
              terlambat: 0,
              izin: 0,
              sakit: 0,
              alpha: 0,
              total: 0,
            };

            const statusIzin = getStatusDariIzin(izin.jenisIzin);

            if (statusIzin === "SAKIT") {
              rekap.sakit++;
            } else {
              rekap.izin++;
            }

            rekap.total++;

            rekapAbsensi.set(izin.userId, rekap);
          }
        }
      }

      const laporan = guru.map((g) => {
        const rekap = rekapAbsensi.get(g.userId) ?? {
          hadir: 0,
          terlambat: 0,
          izin: 0,
          sakit: 0,
          alpha: 0,
          total: 0,
        };

        const totalKehadiran = rekap.hadir + rekap.terlambat;

        return {
          nama: g.user.nama,
          nip: g.user.nip,
          role: "GURU",

          hadir: rekap.hadir,
          terlambat: rekap.terlambat,
          izin: rekap.izin,
          sakit: rekap.sakit,
          alpha: rekap.alpha,

          total: rekap.total,

          persentase:
            rekap.total > 0
              ? Math.round((totalKehadiran / rekap.total) * 100)
              : 0,
        };
      });

      return NextResponse.json({
        tipe,
        periode,
        tanggalMulai,
        tanggalSelesai,
        laporan,
      });
    }

    /**
     * LAPORAN KEPULANGAN
     */
    const users = await prisma.user.findMany({
      where: {
        role: {
          in: ["GURU", "STAFF"],
        },
        aktif: true,
      },
      select: {
        id: true,
        nama: true,
        nip: true,
        role: true,
        rolesTambahan: true,
      },
      orderBy: {
        nama: "asc",
      },
    });

    const semuaAbsensi = await prisma.absensi.findMany({
      where: {
        tipe: {
          in: ["BERANGKAT", "PULANG"],
        },
        tanggal: {
          gte: tanggalMulai,
          lte: tanggalSelesai,
        },
        user: {
          role: {
            in: ["GURU", "STAFF"],
          },
          aktif: true,
        },
      },
      select: {
        userId: true,
        tipe: true,
        tanggal: true,
      },
      orderBy: {
        tanggal: "asc",
      },
    });

    const rekapKepulangan = new Map<
      string,
      {
        tanggalBerangkat: Set<string>;
        tanggalPulang: Set<string>;
      }
    >();

    const usersById = new Map(users.map(user => [user.id, user]));
    for (const absensi of semuaAbsensi) {
      const user = usersById.get(absensi.userId);
      if (!user || !regularRequired(user, absensi.tanggal)) continue;
      const rekap = rekapKepulangan.get(absensi.userId) ?? {
        tanggalBerangkat: new Set<string>(),
        tanggalPulang: new Set<string>(),
      };

      const tanggalKey = getTanggalKey(absensi.tanggal);

      if (absensi.tipe === "BERANGKAT") {
        rekap.tanggalBerangkat.add(tanggalKey);
      }

      if (absensi.tipe === "PULANG") {
        rekap.tanggalPulang.add(tanggalKey);
      }

      rekapKepulangan.set(absensi.userId, rekap);
    }

    const laporan = users.map((user) => {
      const rekap = rekapKepulangan.get(user.id) ?? {
        tanggalBerangkat: new Set<string>(),
        tanggalPulang: new Set<string>(),
      };

      const totalHariBerangkat = rekap.tanggalBerangkat.size;

      const sudahPulang = [...rekap.tanggalBerangkat].filter((tanggalKey) =>
        rekap.tanggalPulang.has(tanggalKey),
      ).length;

      const belumPulang = Math.max(totalHariBerangkat - sudahPulang, 0);

      return {
        nama: user.nama,
        nip: user.nip,
        role: user.role,

        // Mengikuti struktur frontend yang sudah ada:
        // hadir       = sudah scan pulang
        // terlambat   = sementara 0
        // tidakHadir  = belum scan pulang
        hadir: sudahPulang,
        terlambat: 0,
        tidakHadir: belumPulang,
        total: totalHariBerangkat,
        persentase:
          totalHariBerangkat > 0
            ? Math.round((sudahPulang / totalHariBerangkat) * 100)
            : 0,
      };
    });

    return NextResponse.json({
      tipe,
      periode,
      tanggalMulai,
      tanggalSelesai,
      laporan,
    });
  } catch (error) {
    console.error("LAPORAN_ERROR:", error);

    return NextResponse.json({ error: "Server error" }, { status: 500 });
  }
}

