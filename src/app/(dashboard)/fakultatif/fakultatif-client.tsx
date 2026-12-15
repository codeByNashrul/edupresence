"use client";

import { useEffect, useState } from "react";
import type { FormEvent, ReactNode } from "react";
import { deriveShiftTimes } from "@/lib/fakultatif/bulk-rules";
import BulkForm from "./bulk-form";

import {
  CalendarDays,
  Clock,
  Users,
  Plus,
  RefreshCw,
  ChevronDown,
  CalendarPlus,
} from "lucide-react";

type Guru = {
  id: string;
  nama: string;
  sapaan?: string | null;
};

type Penugasan = {
  id: string;
  userId: string;
  versi: number;
  user: {
    id: string;
    nama: string;
    aktif: boolean;
    guru?: { sapaan: string | null } | null;
  };
};

type Shift = {
  id: string;
  nama: string;
  tanggal: string;
  jamMulai: string;
  jamSelesai: string;
  jamBukaScan: string;
  jamBatasHadir: string;
  jamTutupScan: string;
  jamMonitoring: string;
  aktif: boolean;
  updatedAt: string;
  penugasan: Penugasan[];
};

type Periode = {
  id: string;
  nama: string;
  tanggalMulai: string;
  tanggalSelesai: string;
  batasAbsensi: string;
  status: "DRAFT" | "PUBLISHED" | "DIBATALKAN";
  updatedAt: string;
  shifts?: Shift[];
};

type Mode = {
  mode: "REGULER" | "FAKULTATIF";
  tanggal: string;
  periode: Periode | null;
};

type View = {
  mode: Mode;
  periods: Periode[];
  teachers: Guru[];
  selected: Periode | null;
};

const BASE = "/api/fakultatif";

const panel =
  "rounded-xl border border-slate-200 bg-white p-4 " +
  "dark:border-slate-800 dark:bg-slate-900 sm:p-5";

const inputClass =
  "w-full rounded-lg border border-slate-300 bg-transparent " +
  "px-3 py-2.5 text-sm outline-none focus:border-indigo-500 " +
  "focus:ring-2 focus:ring-indigo-500/20 dark:border-slate-700";

const primary =
  "inline-flex items-center justify-center gap-2 rounded-lg " +
  "bg-indigo-600 px-4 py-2.5 text-sm font-medium text-white " +
  "hover:bg-indigo-700 disabled:opacity-50";

const secondary =
  "inline-flex items-center justify-center gap-2 rounded-lg " +
  "border border-slate-300 px-3 py-2 text-sm font-medium " +
  "hover:bg-slate-50 dark:border-slate-700 " +
  "dark:hover:bg-slate-800 disabled:opacity-50";

const danger =
  "rounded-lg border border-red-300 px-3 py-2 text-sm " +
  "font-medium text-red-600 hover:bg-red-50 " +
  "dark:hover:bg-red-950/30 disabled:opacity-50";

const messages: Record<string, string> = {
  BULK_TANGGAL_SUDAH_TERISI: "Tanggal pilihan sudah memiliki shift. Pilih tanggal lain atau edit shift yang ada.",
  TAMBAHAN_HARUS_TANGGAL_MENDATANG: "Jadwal tambahan hanya dapat dibuat sebelum hari penugasan dimulai.",
  TAMBAHAN_KONFLIK_ABSENSI: "Terdapat absensi reguler yang sudah tercatat pada tanggal tersebut. Periksa data sebelum menambah jadwal.",
  BULK_LIMIT: "Maksimal 31 hari, 8 shift per hari, dan 2000 penugasan.",
  PUBLIKASI_BELUM_TERSEDIA: "Publikasi belum tersedia. Jadwal masih dapat dipersiapkan.",
  UNAUTHORIZED: "Sesi berakhir. Silakan login kembali.",
  AKSES_DITOLAK: "Anda tidak memiliki hak akses.",
  PERIODE_MASA_LALU: "Periode tidak boleh dimulai di masa lalu.",
  PERIODE_BUKAN_DRAFT: "Periode bukan lagi draft.",
  PERIODE_FAKULTATIF_OVERLAP: "Periode bertumpuk dengan periode lain.",
  SHIFT_BELUM_TERSEDIA: "Tambahkan shift aktif terlebih dahulu.",
  SHIFT_BELUM_MEMILIKI_GURU: "Setiap shift aktif harus memiliki pendamping.",
  SHIFT_DI_LUAR_PERIODE: "Tanggal shift berada di luar periode.",
  SHIFT_SUDAH_DIBUKA: "Waktu scan shift sudah dibuka.",
  SHIFT_MELEBIHI_BATAS: "Waktu scan melebihi batas periode.",
  SHIFT_TERKUNCI: "Shift sudah terkunci.",
  PENUGASAN_SHIFT_BENTROK: "Pendamping memiliki shift yang bertabrakan.",
  PENUGASAN_GURU_TIDAK_VALID: "Terdapat pendamping yang tidak aktif atau tidak valid.",
  PENUGASAN_MEMILIKI_RIWAYAT: "Penugasan sudah memiliki riwayat.",
  ALASAN_PERUBAHAN_WAJIB_DIISI: "Alasan perubahan wajib diisi.",
  JENDELA_SCAN_TIDAK_VALID: "Urutan waktu scan tidak valid.",
  JALUR_KEHADIRAN_STAF_TERKUNCI: "Perubahan pendamping role ganda hanya dapat dilakukan sebelum hari penugasan.",
  JAM_MONITORING_TIDAK_VALID: "Waktu monitoring tidak valid.",
  DATA_DUPLIKAT: "Data dengan konfigurasi tersebut sudah tersedia.",
  KONFLIK_TRANSAKSI_COBA_LAGI: "Data berubah. Muat ulang sebelum mencoba kembali.",
  PERIODE_TIDAK_DAPAT_DIBATALKAN: "Periode tidak dapat dibatalkan.",
  INTERNAL_SERVER_ERROR: "Terjadi kesalahan pada server.",
};

function dateOnly(value: string) {
  return value.slice(0, 10);
}

function nextDate(value: string) {
  const date = new Date(value + "T00:00:00Z");
  date.setUTCDate(date.getUTCDate() + 1);
  return date.toISOString().slice(0, 10);
}

function formatDate(value: string) {
  return new Intl.DateTimeFormat("id-ID", {
    dateStyle: "long",
    timeZone: "UTC",
  }).format(new Date(value));
}

function formatGuru(guru: Guru) {
  const sapaan =
    guru.sapaan === "USTADZ"
      ? "Ustadz"
      : guru.sapaan === "USTADZAH"
        ? "Ustadzah"
        : "";

  if (
    !sapaan ||
    /^(ustadz|ustadzah)\b/i.test(guru.nama)
  ) {
    return guru.nama;
  }

  return `${sapaan} ${guru.nama}`;
}

async function api<T>(
  path: string,
  method = "GET",
  payload?: unknown,
): Promise<T> {
  const response = await fetch(`${BASE}${path}`, {
    method,
    credentials: "same-origin",
    cache: "no-store",
    ...(payload !== undefined
      ? {
          headers: {
            "Content-Type": "application/json",
          },
          body: JSON.stringify(payload),
        }
      : {}),
  });

  const result = await response.json().catch(() => null);

  if (!response.ok || !result?.success) {
    const code = result?.error ?? "INTERNAL_SERVER_ERROR";

    throw new Error(messages[code] ?? code);
  }

  return result.data as T;
}

async function loadView(
  selectedId?: string,
): Promise<View> {
  const [mode, periods, teachers] = await Promise.all([
    api<Mode>("/mode"),
    api<Periode[]>("/periode"),
    api<Guru[]>("/guru"),
  ]);

  const id =
    periods.find((item) => item.id === selectedId)?.id ??
    mode.periode?.id ??
    periods[0]?.id;

  const selected = id
    ? await api<Periode>(`/periode/${id}`)
    : null;

  return {
    mode,
    periods,
    teachers,
    selected,
  };
}

function Field({
  label,
  children,
}: {
  label: string;
  children: ReactNode;
}) {
  return (
    <label className="block space-y-1.5">
      <span className="text-sm font-medium">
        {label}
      </span>
      {children}
    </label>
  );
}

function Status({ value }: { value: string }) {
  return (
    <span
      className={
        "rounded-full px-2.5 py-1 text-xs font-medium " +
        (value === "PUBLISHED"
          ? "bg-emerald-100 text-emerald-700 dark:bg-emerald-950 dark:text-emerald-300"
          : value === "DIBATALKAN"
            ? "bg-red-100 text-red-700 dark:bg-red-950 dark:text-red-300"
            : "bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-300")
      }
    >
      {value === "PUBLISHED" ? "Dipublikasikan" : value === "DRAFT" ? "Draf" : value === "DIBATALKAN" ? "Dibatalkan" : value === "AKTIF" ? "Aktif" : value === "NONAKTIF" ? "Nonaktif" : value}
    </span>
  );
}

function PeriodForm({
  periode,
  today,
  onSubmit,
}: {
  periode?: Periode;
  today: string;
  onSubmit: (data: Record<string, unknown>) => void;
}) {
  return (
    <form
      className="space-y-4"
      onSubmit={(event) => {
        event.preventDefault();

        onSubmit(
          Object.fromEntries(
            new FormData(event.currentTarget),
          ),
        );
      }}
    >
      <Field label="Nama periode">
        <input
          className={inputClass}
          name="nama"
          defaultValue={periode?.nama}
          placeholder="Efektif Fakultatif"
          maxLength={150}
          required
        />
      </Field>

      <div className="grid gap-3 sm:grid-cols-2">
        <Field label="Tanggal mulai">
          <input
            className={inputClass}
            type="date"
            name="tanggalMulai"
            min={today}
            defaultValue={
              periode
                ? dateOnly(periode.tanggalMulai)
                : undefined
            }
            required
          />
        </Field>

        <Field label="Tanggal selesai">
          <input
            className={inputClass}
            type="date"
            name="tanggalSelesai"
            min={today}
            defaultValue={
              periode
                ? dateOnly(periode.tanggalSelesai)
                : undefined
            }
            required
          />
        </Field>
      </div>

      <Field label="Batas absensi (WIB)">
        <input
          className={inputClass}
          type="time"
          name="batasAbsensi"
          max="22:30"
          defaultValue={
            periode?.batasAbsensi ?? "22:30"
          }
          required
        />
      </Field>

      <button className={primary} type="submit">
        {periode ? "Simpan perubahan" : "Buat draft periode"}
      </button>
    </form>
  );
}

function ShiftForm({shift, periode, onSubmit}: {shift?: Shift; periode: Periode; onSubmit: (data: Record<string, unknown>) => void}) {
  const [error,setError] = useState("");
  return <form className="space-y-4" onSubmit={event=>{
    event.preventDefault(); setError("");
    const data = Object.fromEntries(new FormData(event.currentTarget));
    try {onSubmit({...data,...deriveShiftTimes(data.jamMulai,data.jamSelesai)});}
    catch(e) {setError(e instanceof Error ? e.message : "Jam tidak valid.");}
  }}>
    <div className="grid gap-3 sm:grid-cols-2">
      <Field label="Nama shift"><input className={inputClass} name="nama" defaultValue={shift?.nama} required maxLength={100}/></Field>
      <Field label="Tanggal"><input className={inputClass} type="date" name="tanggal" min={dateOnly(periode.tanggalMulai)} max={dateOnly(periode.tanggalSelesai)} defaultValue={dateOnly(shift?.tanggal ?? periode.tanggalMulai)} required/></Field>
      <Field label="Jam mulai (WIB)"><input className={inputClass} name="jamMulai" placeholder="06:30" pattern="(?:[01]?[0-9]|2[0-3])[:.][0-5][0-9]" defaultValue={shift?.jamMulai} required/></Field>
      <Field label="Jam selesai (WIB)"><input className={inputClass} name="jamSelesai" placeholder="11:00" pattern="(?:[01]?[0-9]|2[0-3])[:.][0-5][0-9]" defaultValue={shift?.jamSelesai} required/></Field>
    </div>
    <p className="text-xs text-slate-500">Scan dibuka saat shift mulai dan ditutup saat selesai. Semua scan valid tercatat HADIR. Monitoring otomatis 30 menit setelah mulai (atau sebelum tutup jika shift singkat), bukan batas hadir. Menyimpan ulang akan menghitung kembali waktu tersebut.</p>
    {error && <p role="alert" className="text-sm text-red-600">{messages[error] ?? error}</p>}
    <button className={primary} type="submit">{shift ? "Simpan shift" : "Tambah shift"}</button>
  </form>;
}

function AssignmentForm({
  shift,
  teachers,
  published,
  onSubmit,
}: {
  shift: Shift;
  teachers: Guru[];
  published: boolean;
  onSubmit: (data: unknown) => void;
}) {
  const [search, setSearch] = useState("");

  const assigned = new Set(
    shift.penugasan.map((item) => item.userId),
  );

  const list = [
    ...teachers,
    ...shift.penugasan
      .filter(
        (item) =>
          !teachers.some(
            (teacher) => teacher.id === item.userId,
          ),
      )
      .map((item) => ({
        id: item.userId,
        nama: `${item.user.nama} (tidak tersedia)`,
        sapaan: item.user.guru?.sapaan,
      })),
  ];

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();

    const data = new FormData(event.currentTarget);
    const alasan = String(data.get("alasan") ?? "").trim();

    onSubmit({
      userIds: data.getAll("userIds").map(String),
      ...(alasan ? { alasan } : {}),
    });
  }

  return (
    <form className="space-y-3" onSubmit={submit}>
      <input
        className={inputClass}
        placeholder="Cari nama pendamping..."
        value={search}
        onChange={(event) =>
          setSearch(event.target.value)
        }
      />

      <div className="max-h-64 overflow-y-auto rounded-lg border border-slate-200 p-2 dark:border-slate-700">
        {list.length === 0 && (
          <p className="p-2 text-sm text-slate-500">
            Belum ada guru yang tersedia.
          </p>
        )}

        {list.map((guru) => (
          <label
            key={guru.id}
            hidden={
              !formatGuru(guru)
                .toLowerCase()
                .includes(search.toLowerCase())
            }
            className="cursor-pointer rounded-md px-2 py-2 text-sm hover:bg-slate-50 dark:hover:bg-slate-800"
          >
            <span className="flex items-center gap-3">
              <input
                type="checkbox"
                name="userIds"
                value={guru.id}
                defaultChecked={assigned.has(guru.id)}
                className="size-4 accent-indigo-600"
              />
              {formatGuru(guru)}
            </span>
          </label>
        ))}
      </div>

      <Field
        label={
          published
            ? "Alasan perubahan (wajib)"
            : "Alasan perubahan (opsional)"
        }
      >
        <input
          className={inputClass}
          name="alasan"
          required={published}
          maxLength={500}
        />
      </Field>

      <button className={primary} type="submit">
        Simpan pembagian pendamping
      </button>
    </form>
  );
}

export default function FakultatifClient({
  publicationEnabled,
}: {
  publicationEnabled: boolean;
}) {
  const [view, setView] = useState<View | null>(null);
  const [busy, setBusy] = useState(true);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [createOpen, setCreateOpen] = useState(false);
  const [dateFilter, setDateFilter] = useState("");
  const [additionOpen, setAdditionOpen] = useState(false);

  useEffect(() => {
    let active = true;

    loadView()
      .then((data) => {
        if (active) setView(data);
      })
      .catch((err: Error) => {
        if (active) setError(err.message);
      })
      .finally(() => {
        if (active) setBusy(false);
      });

    return () => {
      active = false;
    };
  }, []);

  async function refresh(id?: string) {
    setBusy(true);
    setError("");
    setNotice("");

    try {
      setView(await loadView(id));
      setDateFilter("");
      setAdditionOpen(false);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Gagal memuat data.",
      );
    } finally {
      setBusy(false);
    }
  }

  async function mutate(
    action: () => Promise<unknown>,
    message: string,
    selectedId?: string,
    selectCreated = false,
  ) {
    setBusy(true);
    setError("");
    setNotice("");

    try {
      const result = await action();

      setNotice(message);
      setCreateOpen(false);
      setAdditionOpen(false);

      let nextId = selectedId ?? view?.selected?.id;

      if (
        selectCreated &&
        result &&
        typeof result === "object" &&
        "id" in result &&
        typeof result.id === "string"
      ) {
        nextId = result.id;
        setDateFilter("");
      }

      try {
        setView(await loadView(nextId));
      } catch {
        setView(null);
        setError(
          "Perubahan tersimpan, tetapi data terbaru gagal dimuat. " +
          "Silakan muat ulang.",
        );
      }
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Perubahan gagal.",
      );
    } finally {
      setBusy(false);
    }
  }

  const selected = view?.selected ?? null;
  const draft = selected?.status === "DRAFT";
  const published = selected?.status === "PUBLISHED";
  const shifts = selected?.shifts ?? [];

  const today = dateOnly(view?.mode.tanggal ?? "");
  const first = selected ? dateOnly(selected.tanggalMulai) : "";
  const last = selected ? dateOnly(selected.tanggalSelesai) : "";
  const activeShifts = shifts.filter(s => s.aktif);
  const counts = new Map<string, number>();
  const occupied = new Set(shifts.map(s=>dateOnly(s.tanggal)));
  for(const shift of activeShifts){
    const date=dateOnly(shift.tanggal);
    counts.set(date,(counts.get(date)??0)+1);
  }
  const totalDays = first && last ? Math.round((Date.parse(last)-Date.parse(first))/86400000)+1 : 0;
  const emptyDays = Math.max(0,totalDays-counts.size);
  const dates: string[] = [];
  // Avoid unbounded calendar rendering for exceptionally long periods.
  if(first && last && totalDays <= 366) {
    for(let day=first;day<=last;day=nextDate(day))dates.push(day);
  }
  const defaultDate = today >= first && today <= last ? today : first;
  const activeDate = dateFilter === "ALL" ? "ALL" : dateFilter >= first && dateFilter <= last && dateFilter ? dateFilter : defaultDate;
  const earliestDate = today ? nextDate(today) : first;
  let nextEmpty = earliestDate > first ? earliestDate : first;
  while(nextEmpty && nextEmpty <= last && occupied.has(nextEmpty))nextEmpty=nextDate(nextEmpty);
  const canAdd = Boolean(published && nextEmpty && nextEmpty <= last);
  const visibleShifts = shifts.filter(s=>activeDate==="ALL" || dateOnly(s.tanggal)===activeDate).sort((a,b)=>a.tanggal.localeCompare(b.tanggal)||a.jamMulai.localeCompare(b.jamMulai));
  const selectedEmpty = Boolean(activeDate && activeDate!=="ALL" && !occupied.has(activeDate));
  const addDate = selectedEmpty && activeDate>=earliestDate ? activeDate : nextEmpty;
  const selectDate = (date:string) => {setDateFilter(date);setAdditionOpen(false);};

  return (
    <div className="mx-auto max-w-6xl space-y-5 pb-24">
      <header className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">
            Efektif Fakultatif
          </h1>
          <p className="mt-1 text-sm text-slate-500">
            Manajemen jadwal pendampingan santri
          </p>
        </div>

        <button
          className={secondary}
          disabled={busy}
          onClick={() => void refresh(selected?.id)}
        >
          <RefreshCw className="size-4" />
          Muat ulang
        </button>
      </header>

      {error && (
        <div
          role="alert"
          className="rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-700 dark:border-red-900 dark:bg-red-950/40 dark:text-red-300"
        >
          {error}
        </div>
      )}

      {notice && (
        <div
          role="status"
          className="rounded-lg border border-emerald-200 bg-emerald-50 p-3 text-sm text-emerald-700 dark:border-emerald-900 dark:bg-emerald-950/40 dark:text-emerald-300"
        >
          {notice}
        </div>
      )}

      {busy && (
        <p role="status" className="text-sm text-slate-500">
          Sedang memproses...
        </p>
      )}

      {view && (
        <fieldset
          disabled={busy}
          className="min-w-0 space-y-5 disabled:opacity-70"
        >
          <section className={`${panel} flex flex-wrap items-center justify-between gap-4`}>
            <div className="flex items-center gap-3">
              <CalendarDays className="size-6 text-indigo-600" />

              <div>
                <p className="text-xs text-slate-500">
                  Mode operasional saat ini
                </p>

                <h2 className="font-semibold">
                  {view.mode.mode === "FAKULTATIF"
                    ? "Efektif Fakultatif"
                    : "Efektif Reguler"}
                </h2>

                <p className="text-xs text-slate-500">
                  {formatDate(view.mode.tanggal)}
                  {view.mode.periode
                    ? ` · ${view.mode.periode.nama}`
                    : ""}
                </p>
              </div>
            </div>
            <div className="flex flex-wrap items-center gap-2 text-xs font-medium">
              <span className={view.mode.mode === "FAKULTATIF" ? "rounded-lg bg-slate-100 px-3 py-2 text-slate-600 dark:bg-slate-800 dark:text-slate-300" : "rounded-lg bg-emerald-50 px-3 py-2 text-emerald-700 dark:bg-emerald-950 dark:text-emerald-300"}>KBM {view.mode.mode === "FAKULTATIF" ? "dijeda" : "reguler"}</span>
              <span className="rounded-lg bg-slate-100 px-3 py-2 text-slate-600 dark:bg-slate-800 dark:text-slate-300">Staf tetap reguler*</span>
            </div>
          </section>

          <section className={panel}>
            <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
              <h2 className="font-semibold">
                Periode kegiatan
              </h2>

              <button
                className={primary}
                onClick={() => setCreateOpen(!createOpen)}
              >
                <Plus className="size-4" />
                {createOpen ? "Tutup" : "Buat periode"}
              </button>
            </div>

            {createOpen && (
              <div className="mb-5 rounded-lg border border-slate-200 p-4 dark:border-slate-700">
                <PeriodForm
                  today={dateOnly(view.mode.tanggal)}
                  onSubmit={(data) =>
                    void mutate(
                      () => api("/periode", "POST", data),
                      "Periode berhasil dibuat.",
                      undefined,
                      true,
                    )
                  }
                />
              </div>
            )}

            {view.periods.length > 0 ? (
              <Field label="Pilih periode">
                <select
                  className={inputClass}
                  value={selected?.id ?? ""}
                  onChange={(event) =>
                    void refresh(event.target.value)
                  }
                >
                  {view.periods.map((item) => (
                    <option key={item.id} value={item.id}>
                      {item.nama} — {item.status}
                    </option>
                  ))}
                </select>
              </Field>
            ) : (
              <p className="text-sm text-slate-500">
                Belum ada periode fakultatif.
                Buat periode untuk memulai.
              </p>
            )}
          </section>

          {selected && (
            <section className={panel}>
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <h2 className="text-lg font-semibold">
                    {selected.nama}
                  </h2>
                  <p className="text-sm text-slate-500">
                    {formatDate(selected.tanggalMulai)}
                    {" – "}
                    {formatDate(selected.tanggalSelesai)}
                  </p>
                </div>

                <Status value={selected.status} />
              </div>

              <div className="my-5 grid grid-cols-2 gap-3 sm:grid-cols-4">
                {[
                  [
                    "Hari terjadwal", counts.size + " / " + totalDays,
                  ],
                  [
                    "Shift aktif",
                    shifts.filter((item) => item.aktif).length,
                  ],
                  [
                    "Penugasan",
                    shifts
                      .filter((item) => item.aktif)
                      .reduce(
                        (total, item) =>
                          total + item.penugasan.length,
                        0,
                      ),
                  ],
                  ["Hari tanpa shift", emptyDays],
                ].map(([label, value]) => (
                  <div
                    key={label}
                    className="rounded-lg bg-slate-50 p-3 dark:bg-slate-800"
                  >
                    <p className="text-sm text-slate-500 dark:text-slate-400">
                      {label}
                    </p>
                    <p className="mt-1 text-xl font-semibold">
                      {value}
                    </p>
                  </div>
                ))}
              </div>

              <div className="rounded-lg border border-slate-200 p-3 text-sm leading-relaxed text-slate-600 dark:border-slate-700 dark:text-slate-300">
                Batas scan {selected.batasAbsensi} WIB. {published ? (today < first ? "Periode akan aktif mulai " + formatDate(first) + "." : today <= last ? "Periode sedang berlangsung." : "Periode sudah berakhir.") : "Publikasikan setelah jadwal siap."}
                {published && emptyDays > 0 && <> Hari tanpa shift tidak mewajibkan guru absen pendampingan; KBM tetap dijeda selama periode.</>}
                <p className="mt-1 text-xs">*Staf mengikuti jalur reguler, kecuali guru dengan role ganda yang mendapat penugasan EF.</p>
              </div>

              {draft && (
                <details className="mb-4 mt-4 rounded-lg border border-slate-200 p-3 dark:border-slate-700">
                  <summary className="cursor-pointer text-sm font-medium">
                    Edit konfigurasi periode
                  </summary>
                  <div className="mt-4">
                    <PeriodForm
                      key={`${selected.id}:${selected.updatedAt}`}
                      periode={selected}
                      today={dateOnly(view.mode.tanggal)}
                      onSubmit={(data) =>
                        void mutate(
                          () =>
                            api(
                              `/periode/${selected.id}`,
                              "PATCH",
                              { ...data, aksi: "UBAH" },
                            ),
                          "Periode berhasil diperbarui.",
                        )
                      }
                    />
                  </div>
                </details>
              )}

              {draft && !publicationEnabled && (
                <div className="mb-3 rounded-lg border border-amber-200 bg-amber-50 p-3 text-sm text-amber-800 dark:border-amber-900 dark:bg-amber-950/40 dark:text-amber-200">
                  Periode masih dalam tahap persiapan.
                  Publikasi akan tersedia setelah integrasi
                  absensi fakultatif siap.
                </div>
              )}

              {draft && (
                <button
                  className={primary}
                  disabled={!publicationEnabled}
                  onClick={() => {
                    if (
                      !window.confirm(
                        "Publikasikan periode ini? " +
                        "Konfigurasi periode dan jam shift akan dikunci.",
                      )
                    ) return;

                    void mutate(
                      () =>
                        api(
                          `/periode/${selected.id}`,
                          "PATCH",
                          { aksi: "PUBLIKASI" },
                        ),
                      "Periode berhasil dipublikasikan.",
                    );
                  }}
                >
                  Publikasikan periode
                </button>
              )}

              {(draft ||
                (published &&
                  dateOnly(selected.tanggalMulai) >
                    dateOnly(view.mode.tanggal))) && (
                <details className="mt-4">
                  <summary className="cursor-pointer text-sm text-red-600">
                    Batalkan periode
                  </summary>

                  <form
                    className="mt-3 space-y-3"
                    onSubmit={(event) => {
                      event.preventDefault();

                      const alasan = new FormData(
                        event.currentTarget,
                      ).get("alasan");

                      if (
                        !window.confirm(
                          "Yakin ingin membatalkan periode?",
                        )
                      ) return;

                      void mutate(
                        () =>
                          api(
                            `/periode/${selected.id}`,
                            "PATCH",
                            { aksi: "BATALKAN", alasan },
                          ),
                        "Periode berhasil dibatalkan.",
                      );
                    }}
                  >
                    <Field label="Alasan pembatalan">
                      <input
                        className={inputClass}
                        name="alasan"
                        required
                        maxLength={500}
                      />
                    </Field>

                    <button className={danger} type="submit">
                      Konfirmasi pembatalan
                    </button>
                  </form>
                </details>
              )}
            </section>
          )}

          {selected && (
            <section className="space-y-4">
              <div className={panel}>
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <h2 className="text-lg font-semibold">Jadwal pendampingan</h2>
                    <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">Pilih tanggal untuk melihat pembagian shift dan pendamping.</p>
                  </div>
                  {canAdd && <button type="button" className={primary} onClick={()=>{setDateFilter(addDate);setAdditionOpen(true);}}><CalendarPlus className="size-4"/>Tambah jadwal</button>}
                </div>
                <div className="mt-4 flex flex-wrap items-center gap-2">
                  <input aria-label="Tanggal jadwal" type="date" min={first} max={last} value={activeDate==="ALL"?"":activeDate} className={`${inputClass} sm:w-auto`} onChange={e=>selectDate(e.target.value)}/>
                  <button type="button" className={secondary} aria-pressed={activeDate==="ALL"} onClick={()=>selectDate("ALL")}>Semua tanggal</button>
                  {today>=first&&today<=last&&<button type="button" className={secondary} onClick={()=>selectDate(today)}>Hari ini</button>}
                </div>
                {dates.length>0&&<div className="mt-4 flex gap-2 overflow-x-auto pb-2" aria-label="Pilihan tanggal">
                  {dates.map(date=>{
                    const count=counts.get(date)??0;
                    const current=activeDate===date;
                    const label=new Intl.DateTimeFormat("id-ID",{weekday:"short",timeZone:"UTC"}).format(new Date(date));
                    return <button type="button" key={date} aria-pressed={current} onClick={()=>selectDate(date)} className={`min-w-[76px] shrink-0 rounded-xl border px-3 py-2 text-left transition ${current?"border-indigo-600 bg-indigo-600 text-white":"border-slate-200 bg-white hover:border-indigo-400 dark:border-slate-700 dark:bg-slate-900"}`}>
                      <span className="block text-xs opacity-90">{label}</span>
                      <span className="block text-lg font-semibold">{date.slice(8,10)}</span>
                      <span className="block text-xs opacity-90">{count?count+" shift":"Kosong"}</span>
                    </button>;
                  })}
                </div>}
                <p className="mt-2 text-sm font-medium">{activeDate==="ALL"?"Semua tanggal":formatDate(activeDate)} · {visibleShifts.filter(s=>s.aktif).length} shift aktif</p>
              </div>
              {draft && (
                <details className={panel}>
                  <summary className="cursor-pointer font-medium">Buat jadwal sekaligus / Import Excel</summary>
                  <div className="mt-4"><BulkForm key={selected.id} periode={selected} teachers={view.teachers} onSubmit={data => void mutate(() => api("/bulk", "POST", data), "Jadwal berhasil dibuat.")}/></div>
                </details>
              )}
              {canAdd && additionOpen && (
                <section className={panel}>
                  <div className="mb-4 flex items-start justify-between gap-2">
                    <div><h3 className="font-semibold">Tambahkan jadwal pada periode terpublikasi</h3><p className="mt-1 text-sm text-slate-500">Hanya tanggal kosong mendatang dalam periode ini. Semua shift tambahan wajib berisi pendamping.</p></div>
                    <button type="button" className={secondary} onClick={()=>setAdditionOpen(false)}>Tutup</button>
                  </div>
                  <BulkForm key={selected.id+":"+addDate} periode={selected} teachers={view.teachers} published earliestDate={earliestDate} initialDate={addDate} onSubmit={data=>void mutate(()=>api("/bulk","POST",data),"Jadwal tambahan berhasil dipublikasikan.")}/>
                </section>
              )}
              {draft && (
                <details className={panel}>
                  <summary className="cursor-pointer font-medium">
                    Tambah shift baru
                  </summary>

                  <div className="mt-4">
                    <ShiftForm
                      key={selected.id}
                      periode={selected}
                      onSubmit={(data) =>
                        void mutate(
                          () =>
                            api("/shift", "POST", {
                              ...data,
                              periodeId: selected.id,
                            }),
                          "Shift berhasil ditambahkan.",
                        )
                      }
                    />
                  </div>
                </details>
              )}

              {visibleShifts.length === 0 && (
                <div className={`${panel} py-10 text-center`}>
                  <CalendarDays className="mx-auto mb-3 size-8 text-slate-400"/>
                  <h3 className="font-semibold">Tidak ada pendampingan terjadwal</h3>
                  <p className="mx-auto mt-1 max-w-md text-sm text-slate-500 dark:text-slate-400">{published ? "Guru tanpa penugasan tidak diwajibkan absen EF. Monitoring KBM tetap dijeda selama periode." : "Tambahkan jadwal manual atau impor roster Excel."}</p>
                  {canAdd && !additionOpen && selectedEmpty && activeDate>=earliestDate && <button className={`${primary} mt-4`} type="button" onClick={()=>setAdditionOpen(true)}><Plus className="size-4"/>Tambah jadwal tanggal ini</button>}
                </div>
              )}

              {visibleShifts.map((shift) => (
                <article className={panel} key={shift.id}>
                  <div className="flex items-start justify-between gap-3">
                    <div>
                      <h3 className="font-semibold">
                        {shift.nama}
                      </h3>

                      <p className="text-xs text-slate-500">
                        {formatDate(shift.tanggal)}
                      </p>
                    </div>

                    <Status
                      value={shift.aktif ? "AKTIF" : "NONAKTIF"}
                    />
                  </div>

                  <div className="my-3 flex items-center gap-2">
                    <Clock className="size-4 text-slate-500" />

                    <p className="text-lg font-semibold">
                      {shift.jamMulai} – {shift.jamSelesai}
                      <span className="ml-1 text-xs font-normal">
                        WIB
                      </span>
                    </p>
                  </div>

                  <div className="grid grid-cols-3 gap-2 rounded-lg bg-slate-50 p-3 text-sm dark:bg-slate-800/60 sm:gap-4">
                    {[
                      ["Buka scan", shift.jamBukaScan],
                      ["Tutup scan", shift.jamTutupScan],
                      ["Monitoring", shift.jamMonitoring],
                    ].map(([label, value]) => (
                      <div key={label}>
                        <p className="text-xs text-slate-500">
                          {label === "Monitoring" ? "Reminder WA" : label}
                        </p>
                        <p className="mt-1 font-semibold tabular-nums">{value}</p>
                      </div>
                    ))}
                  </div>

                  <details className="group my-4 border-t border-slate-200 pt-4 dark:border-slate-700">
                    <summary className="flex cursor-pointer list-none items-center gap-2 [&::-webkit-details-marker]:hidden">
                      <Users className="size-4 text-slate-500" />

                      <p className="text-sm font-medium">
                        {shift.penugasan.length} pendamping · Lihat daftar
                      </p>
                      <ChevronDown className="ml-auto size-4 transition group-open:rotate-180"/>
                    </summary>

                    <div className="mt-3 grid gap-1.5 sm:grid-cols-2">
                      {shift.penugasan.map((item) => (
                        <span
                          key={item.id}
                          className="rounded-lg bg-slate-50 px-3 py-2 text-sm leading-relaxed dark:bg-slate-800"
                        >
                          {formatGuru({
                            id: item.userId,
                            nama: item.user.nama,
                            sapaan: item.user.guru?.sapaan,
                          })}
                          {!item.user.aktif && " (nonaktif)"}
                        </span>
                      ))}
                    </div>
                  </details>

                  {(draft || published) &&
                    shift.aktif &&
                    dateOnly(shift.tanggal) >=
                      dateOnly(view.mode.tanggal) && (
                      <details className="mb-3 rounded-lg border border-slate-200 p-3 dark:border-slate-700">
                        <summary className="cursor-pointer text-sm font-medium">
                          Atur pendamping
                        </summary>

                        <div className="mt-3">
                          <AssignmentForm
                            key={shift.penugasan
                              .map(
                                (item) =>
                                  `${item.id}:${item.versi}`,
                              )
                              .join(",")}
                            shift={shift}
                            teachers={view.teachers}
                            published={published}
                            onSubmit={(data) =>
                              void mutate(
                                () =>
                                  api(
                                    `/shift/${shift.id}/penugasan`,
                                    "PUT",
                                    data,
                                  ),
                                "Pembagian pendamping tersimpan.",
                              )
                            }
                          />
                        </div>
                      </details>
                    )}

                  {draft && shift.aktif && (
                    <details className="mb-3 rounded-lg border border-slate-200 p-3 dark:border-slate-700">
                      <summary className="cursor-pointer text-sm font-medium">
                        Edit jam shift
                      </summary>

                      <div className="mt-4">
                        <ShiftForm
                          key={shift.updatedAt}
                          shift={shift}
                          periode={selected}
                          onSubmit={(data) =>
                            void mutate(
                              () =>
                                api(
                                  `/shift/${shift.id}`,
                                  "PATCH",
                                  { ...data, aksi: "UBAH" },
                                ),
                              "Shift berhasil diperbarui.",
                            )
                          }
                        />
                      </div>
                    </details>
                  )}

                  {draft && (
                    <details>
                      <summary className="cursor-pointer text-sm font-medium">
                        {shift.aktif
                          ? "Nonaktifkan shift"
                          : "Aktifkan kembali shift"}
                      </summary>

                      <form
                        className="mt-3 space-y-3"
                        onSubmit={(event) => {
                          event.preventDefault();

                          const alasan = new FormData(
                            event.currentTarget,
                          ).get("alasan");

                          void mutate(
                            () =>
                              api(
                                `/shift/${shift.id}`,
                                "PATCH",
                                {
                                  aksi: "SET_STATUS",
                                  aktif: !shift.aktif,
                                  alasan,
                                },
                              ),
                            "Status shift berhasil diperbarui.",
                          );
                        }}
                      >
                        <Field label="Alasan perubahan status">
                          <input
                            className={inputClass}
                            name="alasan"
                            required
                            maxLength={500}
                          />
                        </Field>

                        <button
                          className={shift.aktif ? danger : secondary}
                          type="submit"
                        >
                          Simpan status shift
                        </button>
                      </form>
                    </details>
                  )}
                </article>
              ))}
            </section>
          )}
        </fieldset>
      )}
    </div>
  );
}
