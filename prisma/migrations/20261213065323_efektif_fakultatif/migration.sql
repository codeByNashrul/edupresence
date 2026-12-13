BEGIN;
SET LOCAL search_path = public, pg_catalog;

-- CreateEnum
CREATE TYPE "StatusPeriodeFakultatif" AS ENUM ('DRAFT', 'PUBLISHED', 'DIBATALKAN');

-- CreateEnum
CREATE TYPE "StatusTukarShiftFakultatif" AS ENUM ('MENUNGGU', 'DISETUJUI', 'DITOLAK', 'DIBATALKAN', 'KEDALUWARSA');

-- CreateEnum
CREATE TYPE "StatusDispatchFakultatif" AS ENUM ('READY', 'PROCESSING', 'QUEUED', 'SENT', 'FAILED', 'UNKNOWN');

-- CreateTable
CREATE TABLE "periode_fakultatif" (
    "id" TEXT NOT NULL,
    "nama" TEXT NOT NULL,
    "tanggalMulai" DATE NOT NULL,
    "tanggalSelesai" DATE NOT NULL,
    "batasAbsensi" TEXT NOT NULL DEFAULT '22:30',
    "status" "StatusPeriodeFakultatif" NOT NULL DEFAULT 'DRAFT',
    "publishedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "periode_fakultatif_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "shift_fakultatif" (
    "id" TEXT NOT NULL,
    "periodeId" TEXT NOT NULL,
    "tanggal" DATE NOT NULL,
    "nama" TEXT NOT NULL,
    "jamMulai" TEXT NOT NULL,
    "jamSelesai" TEXT NOT NULL,
    "jamBukaScan" TEXT NOT NULL,
    "jamBatasHadir" TEXT NOT NULL,
    "jamTutupScan" TEXT NOT NULL,
    "jamMonitoring" TEXT NOT NULL,
    "aktif" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "shift_fakultatif_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "penugasan_fakultatif" (
    "id" TEXT NOT NULL,
    "shiftId" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "versi" INTEGER NOT NULL DEFAULT 1,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "penugasan_fakultatif_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "absensi_fakultatif" (
    "id" TEXT NOT NULL,
    "penugasanId" TEXT NOT NULL,
    "status" "StatusAbsensi" NOT NULL,
    "sumber" "SumberAbsensi" NOT NULL DEFAULT 'QR',
    "waktuScan" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "absensi_fakultatif_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "tukar_shift_fakultatif" (
    "id" TEXT NOT NULL,
    "pengajuId" TEXT NOT NULL,
    "penerimaId" TEXT NOT NULL,
    "penugasanPengajuId" TEXT NOT NULL,
    "penugasanPenerimaId" TEXT NOT NULL,
    "versiPengaju" INTEGER NOT NULL,
    "versiPenerima" INTEGER NOT NULL,
    "status" "StatusTukarShiftFakultatif" NOT NULL DEFAULT 'MENUNGGU',
    "alasan" TEXT,
    "catatanTanggapan" TEXT,
    "ditanggapiAt" TIMESTAMP(3),
    "dibatalkanAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "tukar_shift_fakultatif_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "fakultatif_dispatch" (
    "id" TEXT NOT NULL,
    "shiftId" TEXT NOT NULL,
    "status" "StatusDispatchFakultatif" NOT NULL DEFAULT 'READY',
    "pesan" TEXT NOT NULL,
    "payload" JSONB NOT NULL,
    "attempts" INTEGER NOT NULL DEFAULT 0,
    "providerMessageId" TEXT,
    "requestId" TEXT,
    "error" TEXT,
    "queuedAt" TIMESTAMP(3),
    "sentAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "fakultatif_dispatch_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "audit_fakultatif" (
    "id" TEXT NOT NULL,
    "periodeId" TEXT NOT NULL,
    "actorId" TEXT NOT NULL,
    "aksi" TEXT NOT NULL,
    "entityType" TEXT NOT NULL,
    "entityId" TEXT NOT NULL,
    "alasan" TEXT,
    "sebelum" JSONB,
    "sesudah" JSONB,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "audit_fakultatif_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "periode_fakultatif_status_tanggalMulai_tanggalSelesai_idx" ON "periode_fakultatif"("status", "tanggalMulai", "tanggalSelesai");

-- CreateIndex
CREATE INDEX "shift_fakultatif_tanggal_aktif_idx" ON "shift_fakultatif"("tanggal", "aktif");

-- CreateIndex
CREATE INDEX "shift_fakultatif_tanggal_jamMonitoring_idx" ON "shift_fakultatif"("tanggal", "jamMonitoring");

-- CreateIndex
CREATE UNIQUE INDEX "shift_fakultatif_periodeId_tanggal_nama_key" ON "shift_fakultatif"("periodeId", "tanggal", "nama");

-- CreateIndex
CREATE UNIQUE INDEX "shift_fakultatif_periodeId_tanggal_jamMulai_jamSelesai_key" ON "shift_fakultatif"("periodeId", "tanggal", "jamMulai", "jamSelesai");

-- CreateIndex
CREATE INDEX "penugasan_fakultatif_userId_idx" ON "penugasan_fakultatif"("userId");

-- CreateIndex
CREATE UNIQUE INDEX "penugasan_fakultatif_shiftId_userId_key" ON "penugasan_fakultatif"("shiftId", "userId");

-- CreateIndex
CREATE UNIQUE INDEX "absensi_fakultatif_penugasanId_key" ON "absensi_fakultatif"("penugasanId");

-- CreateIndex
CREATE INDEX "absensi_fakultatif_status_idx" ON "absensi_fakultatif"("status");

-- CreateIndex
CREATE INDEX "tukar_shift_fakultatif_pengajuId_status_idx" ON "tukar_shift_fakultatif"("pengajuId", "status");

-- CreateIndex
CREATE INDEX "tukar_shift_fakultatif_penerimaId_status_idx" ON "tukar_shift_fakultatif"("penerimaId", "status");

-- CreateIndex
CREATE INDEX "tukar_shift_fakultatif_penugasanPengajuId_status_idx" ON "tukar_shift_fakultatif"("penugasanPengajuId", "status");

-- CreateIndex
CREATE INDEX "tukar_shift_fakultatif_penugasanPenerimaId_status_idx" ON "tukar_shift_fakultatif"("penugasanPenerimaId", "status");

-- CreateIndex
CREATE UNIQUE INDEX "fakultatif_dispatch_shiftId_key" ON "fakultatif_dispatch"("shiftId");

-- CreateIndex
CREATE INDEX "fakultatif_dispatch_status_idx" ON "fakultatif_dispatch"("status");

-- CreateIndex
CREATE INDEX "audit_fakultatif_periodeId_createdAt_idx" ON "audit_fakultatif"("periodeId", "createdAt");

-- CreateIndex
CREATE INDEX "audit_fakultatif_actorId_createdAt_idx" ON "audit_fakultatif"("actorId", "createdAt");

-- CreateIndex
CREATE INDEX "audit_fakultatif_entityType_entityId_idx" ON "audit_fakultatif"("entityType", "entityId");

-- AddForeignKey
ALTER TABLE "shift_fakultatif" ADD CONSTRAINT "shift_fakultatif_periodeId_fkey" FOREIGN KEY ("periodeId") REFERENCES "periode_fakultatif"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "penugasan_fakultatif" ADD CONSTRAINT "penugasan_fakultatif_shiftId_fkey" FOREIGN KEY ("shiftId") REFERENCES "shift_fakultatif"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "penugasan_fakultatif" ADD CONSTRAINT "penugasan_fakultatif_userId_fkey" FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "absensi_fakultatif" ADD CONSTRAINT "absensi_fakultatif_penugasanId_fkey" FOREIGN KEY ("penugasanId") REFERENCES "penugasan_fakultatif"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "tukar_shift_fakultatif" ADD CONSTRAINT "tukar_shift_fakultatif_pengajuId_fkey" FOREIGN KEY ("pengajuId") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "tukar_shift_fakultatif" ADD CONSTRAINT "tukar_shift_fakultatif_penerimaId_fkey" FOREIGN KEY ("penerimaId") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "tukar_shift_fakultatif" ADD CONSTRAINT "tukar_shift_fakultatif_penugasanPengajuId_fkey" FOREIGN KEY ("penugasanPengajuId") REFERENCES "penugasan_fakultatif"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "tukar_shift_fakultatif" ADD CONSTRAINT "tukar_shift_fakultatif_penugasanPenerimaId_fkey" FOREIGN KEY ("penugasanPenerimaId") REFERENCES "penugasan_fakultatif"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "fakultatif_dispatch" ADD CONSTRAINT "fakultatif_dispatch_shiftId_fkey" FOREIGN KEY ("shiftId") REFERENCES "shift_fakultatif"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "audit_fakultatif" ADD CONSTRAINT "audit_fakultatif_periodeId_fkey" FOREIGN KEY ("periodeId") REFERENCES "periode_fakultatif"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "audit_fakultatif" ADD CONSTRAINT "audit_fakultatif_actorId_fkey" FOREIGN KEY ("actorId") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;


-- Fakultatif: periode tanggal valid
ALTER TABLE "periode_fakultatif"
ADD CONSTRAINT "fakultatif_periode_tanggal_valid"
CHECK ("tanggalMulai" <= "tanggalSelesai");

-- Fakultatif: batas absensi valid
ALTER TABLE "periode_fakultatif"
ADD CONSTRAINT "fakultatif_batas_absensi_valid"
CHECK (
  "batasAbsensi" ~ '^([01][0-9]|2[0-3]):[0-5][0-9]$'
  AND "batasAbsensi" <= '22:30'
);

-- Fakultatif: periode published tidak boleh overlap
ALTER TABLE "periode_fakultatif"
ADD CONSTRAINT "fakultatif_periode_no_overlap"
EXCLUDE USING gist (
  daterange("tanggalMulai", "tanggalSelesai", '[]') WITH &&
)
WHERE ("status" = 'PUBLISHED');

-- Fakultatif: format waktu shift
ALTER TABLE "shift_fakultatif"
ADD CONSTRAINT "fakultatif_shift_format_waktu_valid"
CHECK (
  "jamMulai" ~ '^([01][0-9]|2[0-3]):[0-5][0-9]$'
  AND "jamSelesai" ~ '^([01][0-9]|2[0-3]):[0-5][0-9]$'
  AND "jamBukaScan" ~ '^([01][0-9]|2[0-3]):[0-5][0-9]$'
  AND "jamBatasHadir" ~ '^([01][0-9]|2[0-3]):[0-5][0-9]$'
  AND "jamTutupScan" ~ '^([01][0-9]|2[0-3]):[0-5][0-9]$'
  AND "jamMonitoring" ~ '^([01][0-9]|2[0-3]):[0-5][0-9]$'
);

-- Fakultatif: urutan waktu shift
ALTER TABLE "shift_fakultatif"
ADD CONSTRAINT "fakultatif_shift_urutan_waktu_valid"
CHECK (
  "jamMulai" < "jamSelesai"
  AND "jamBukaScan" <= "jamMulai"
  AND "jamMulai" <= "jamBatasHadir"
  AND "jamBatasHadir" <= "jamTutupScan"
  AND "jamTutupScan" <= "jamSelesai"
  AND "jamTutupScan" <= '22:30'
  AND "jamBatasHadir" <= "jamMonitoring"
  AND "jamMonitoring" <= "jamSelesai"
);

-- Fakultatif: optimistic concurrency version
ALTER TABLE "penugasan_fakultatif"
ADD CONSTRAINT "fakultatif_penugasan_versi_valid"
CHECK ("versi" >= 1);

-- Fakultatif: pertukaran tidak boleh dengan diri sendiri
ALTER TABLE "tukar_shift_fakultatif"
ADD CONSTRAINT "fakultatif_tukar_user_berbeda"
CHECK ("pengajuId" <> "penerimaId");

-- Fakultatif: penugasan yang ditukar harus berbeda
ALTER TABLE "tukar_shift_fakultatif"
ADD CONSTRAINT "fakultatif_tukar_penugasan_berbeda"
CHECK ("penugasanPengajuId" <> "penugasanPenerimaId");

-- Fakultatif: versi pertukaran valid
ALTER TABLE "tukar_shift_fakultatif"
ADD CONSTRAINT "fakultatif_tukar_versi_valid"
CHECK ("versiPengaju" >= 1 AND "versiPenerima" >= 1);

-- Fakultatif: jumlah percobaan dispatch valid
ALTER TABLE "fakultatif_dispatch"
ADD CONSTRAINT "fakultatif_dispatch_attempts_valid"
CHECK ("attempts" >= 0);

-- P7.2: Fakultatif access hardening
DO $security$
DECLARE
    t text;
    r text;
BEGIN
    FOREACH t IN ARRAY ARRAY[
        'periode_fakultatif', 'shift_fakultatif', 'penugasan_fakultatif',
        'absensi_fakultatif', 'tukar_shift_fakultatif',
        'fakultatif_dispatch', 'audit_fakultatif'
    ] LOOP
        EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY', t);
        EXECUTE format('REVOKE ALL PRIVILEGES ON TABLE public.%I FROM PUBLIC', t);
        FOREACH r IN ARRAY ARRAY['anon', 'authenticated'] LOOP
            IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = r) THEN
                EXECUTE format('REVOKE ALL PRIVILEGES ON TABLE public.%I FROM %I', t, r);
                IF has_table_privilege(r, format('public.%I',t), 'SELECT,INSERT,UPDATE,DELETE,TRUNCATE,REFERENCES,TRIGGER') THEN
                    RAISE EXCEPTION 'Unexpected inherited table privilege: % on %', r, t;
                END IF;
            END IF;
        END LOOP;
    END LOOP;
END;
$security$;

COMMIT;
