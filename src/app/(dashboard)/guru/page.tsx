"use client";

import {
  Download,
  GraduationCap,
  Pen,
  Plus,
  Trash2,
  Upload,
  Users,
  Search,
  X,
  AlertTriangle,
  CheckCircle2,
  XCircle,
  Info,
} from "lucide-react";
import { useState, useEffect, useCallback, useRef } from "react";
import { useSession } from "next-auth/react";
import EmployeeRoleDialog from "@/components/EmployeeRoleDialog";
import { employeeRoles, isEmployeeOnly } from "@/lib/employee-roles";

interface Guru {
  id: string;
  nama: string;
  nip: string;
  noWa: string | null;
  sapaan: "USTADZ" | "USTADZAH" | null;
  aktif: boolean;
  role: string;
  rolesTambahan: string[];
}

// ─── Toast ─────────────────────────────────────────────────────────────────────
type ToastType = "success" | "error" | "info";
interface ToastItem {
  id: number;
  type: ToastType;
  message: string;
}

function Toast({
  toasts,
  remove,
}: {
  toasts: ToastItem[];
  remove: (id: number) => void;
}) {
  const icons = {
    success: <CheckCircle2 size={16} className="text-emerald-500 shrink-0" />,
    error: <XCircle size={16} className="text-red-500 shrink-0" />,
    info: <Info size={16} className="text-indigo-500 shrink-0" />,
  };
  const borders = {
    success: "border-l-4 border-emerald-500",
    error: "border-l-4 border-red-500",
    info: "border-l-4 border-indigo-500",
  };

  return (
    <div className="fixed top-5 right-5 z-[100] flex flex-col gap-2 pointer-events-none">
      {toasts.map((t) => (
        <div
          key={t.id}
          className={`pointer-events-auto flex items-center gap-3 bg-white dark:bg-gray-900 ${borders[t.type]} rounded-xl px-4 py-3 shadow-xl shadow-black/10 min-w-[260px] max-w-sm animate-in slide-in-from-right-4 fade-in duration-200`}
        >
          {icons[t.type]}
          <p className="text-sm text-gray-800 dark:text-gray-100 font-medium flex-1">
            {t.message}
          </p>
          <button
            onClick={() => remove(t.id)}
            className="text-gray-400 hover:text-gray-600 dark:hover:text-gray-200 transition"
          >
            <X size={14} />
          </button>
        </div>
      ))}
    </div>
  );
}

function useToast() {
  const [toasts, setToasts] = useState<ToastItem[]>([]);
  const counter = useRef(0);

  const show = useCallback((message: string, type: ToastType = "info") => {
    const id = ++counter.current;
    setToasts((prev) => [...prev, { id, type, message }]);
    setTimeout(
      () => setToasts((prev) => prev.filter((t) => t.id !== id)),
      4000,
    );
  }, []);

  const remove = useCallback((id: number) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
  }, []);

  return { toasts, show, remove };
}

// ─── Confirm Modal ─────────────────────────────────────────────────────────────
interface ConfirmModalProps {
  open: boolean;
  title: string;
  description: string;
  confirmLabel?: string;
  danger?: boolean;
  onConfirm: () => void;
  onCancel: () => void;
}

function ConfirmModal({
  open,
  title,
  description,
  confirmLabel = "Ya, Lanjutkan",
  danger = false,
  onConfirm,
  onCancel,
}: ConfirmModalProps) {
  if (!open) return null;
  return (
    <div className="fixed inset-0 bg-black/60 backdrop-blur-sm flex items-center justify-center z-50 p-4">
      <div className="bg-white dark:bg-gray-900 rounded-2xl w-full max-w-sm shadow-2xl border border-gray-200 dark:border-gray-800 overflow-hidden">
        <div className="p-6">
          <div
            className={`w-12 h-12 rounded-2xl flex items-center justify-center mx-auto mb-4 ${danger ? "bg-red-50 dark:bg-red-950/50" : "bg-amber-50 dark:bg-amber-950/50"}`}
          >
            <AlertTriangle
              size={22}
              className={danger ? "text-red-500" : "text-amber-500"}
            />
          </div>
          <h3 className="text-base font-bold text-gray-900 dark:text-gray-100 text-center mb-2">
            {title}
          </h3>
          <p className="text-sm text-gray-500 dark:text-gray-400 text-center leading-relaxed">
            {description}
          </p>
        </div>
        <div className="flex gap-2 px-6 pb-6">
          <button
            onClick={onCancel}
            className="flex-1 border border-gray-300 dark:border-gray-700 text-gray-700 dark:text-gray-300 py-2.5 rounded-xl text-sm font-medium hover:bg-gray-50 dark:hover:bg-gray-800 transition"
          >
            Batal
          </button>
          <button
            onClick={onConfirm}
            className={`flex-1 py-2.5 rounded-xl text-sm font-semibold text-white transition ${
              danger
                ? "bg-gradient-to-r from-red-500 to-red-600 hover:from-red-600 hover:to-red-700 shadow-md shadow-red-500/20"
                : "bg-gradient-to-r from-amber-500 to-orange-500 hover:from-amber-600 hover:to-orange-600 shadow-md shadow-amber-500/20"
            }`}
          >
            {confirmLabel}
          </button>
        </div>
      </div>
    </div>
  );
}

// ─── Skeleton Row ──────────────────────────────────────────────────────────────
function SkeletonRows({ showActions }: { showActions: boolean }) {
  return (
    <>
      {[1, 2, 3, 4, 5].map((i) => (
        <tr key={i} className="border-b border-gray-100 dark:border-gray-800">
          <td className="px-5 py-4">
            <div className="flex items-center gap-3">
              <div className="w-9 h-9 rounded-xl bg-gray-200 dark:bg-gray-700 animate-pulse shrink-0" />
              <div className="h-4 w-36 bg-gray-200 dark:bg-gray-700 rounded-lg animate-pulse" />
            </div>
          </td>

          <td className="px-5 py-4">
            <div className="h-6 w-28 bg-gray-200 dark:bg-gray-700 rounded-lg animate-pulse" />
          </td>

          <td className="px-5 py-4">
            <div className="h-4 w-32 bg-gray-200 dark:bg-gray-700 rounded-lg animate-pulse" />
          </td>

          {showActions && (
            <td className="px-5 py-4">
              <div className="flex justify-center gap-2">
                <div className="h-7 w-16 bg-gray-200 dark:bg-gray-700 rounded-lg animate-pulse" />
                <div className="h-7 w-16 bg-gray-200 dark:bg-gray-700 rounded-lg animate-pulse" />
              </div>
            </td>
          )}
        </tr>
      ))}
    </>
  );
}

// ─── Main Page ─────────────────────────────────────────────────────────────────
export default function GuruPage() {
  const { data: session, status: sessionStatus } = useSession();

  const role = session?.user?.role ?? "";

  const canViewGuru = ["ADMIN", "PIMPINAN", "GURU", "STAFF"].includes(role);

  const canManageGuru = role === "ADMIN";
  const [guru, setGuru] = useState<Guru[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState("");
  const [showForm, setShowForm] = useState(false);
  const [editData, setEditData] = useState<Guru | null>(null);
  const [roleTarget, setRoleTarget] = useState<Guru | null>(null);
  const [form, setForm] = useState<{
    nama: string;
    nip: string;
    noWa: string;
    sapaan: "USTADZ" | "USTADZAH";
    password: string;
  }>({
    nama: "",
    nip: "",
    noWa: "",
    sapaan: "USTADZ",
    password: "",
  });
  const [formError, setFormError] = useState("");
  const [formLoading, setFormLoading] = useState(false);

  // Confirm modal state
  const [confirm, setConfirm] = useState<{
    open: boolean;
    title: string;
    description: string;
    confirmLabel?: string;
    danger?: boolean;
    onConfirm: () => void;
  }>({ open: false, title: "", description: "", onConfirm: () => {} });

  const { toasts, show: showToast, remove: removeToast } = useToast();

  const fetchGuru = useCallback(async () => {
    try {
      setLoading(true);

      const res = await fetch("/api/guru", {
        cache: "no-store",
      });

      const result = await res.json();

      if (!res.ok) {
        throw new Error(result.error ?? "Gagal mengambil data guru");
      }

      setGuru(Array.isArray(result) ? result : []);
    } catch (error) {
      setGuru([]);

      showToast(
        error instanceof Error ? error.message : "Gagal mengambil data guru",
        "error",
      );
    } finally {
      setLoading(false);
    }
  }, [showToast]);

  useEffect(() => {
    if (sessionStatus === "authenticated" && canViewGuru) {
      const timer = window.setTimeout(() => {
        void fetchGuru();
      }, 0);

      return () => window.clearTimeout(timer);
    }

    if (
      sessionStatus === "unauthenticated" ||
      (sessionStatus === "authenticated" && !canViewGuru)
    ) {
      const timer = window.setTimeout(() => {
        setLoading(false);
      }, 0);

      return () => window.clearTimeout(timer);
    }
  }, [sessionStatus, canViewGuru, fetchGuru]);

  // ── Filter ──
  const filtered = guru.filter(
    (g) =>
      g.nama.toLowerCase().includes(search.toLowerCase()) ||
      g.nip.toLowerCase().includes(search.toLowerCase()),
  );

  // ── Form helpers ──
  function openTambah() {
    if (!canManageGuru) return;

    setEditData(null);
    setForm({
      nama: "",
      nip: "",
      noWa: "",
      sapaan: "USTADZ",
      password: "",
    });
    setFormError("");
    setShowForm(true);
  }

  function openEdit(g: Guru) {
    if (!canManageGuru) return;

    setEditData(g);
    setForm({
      nama: g.nama,
      nip: g.nip,
      noWa: g.noWa ?? "",
      sapaan: g.sapaan ?? "USTADZ",
      password: "",
    });
    setFormError("");
    setShowForm(true);
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();

    if (!canManageGuru) {
      showToast("Hanya admin yang dapat mengubah data guru", "error");
      return;
    }

    try {
      setFormError("");
      setFormLoading(true);

      const method = editData ? "PUT" : "POST";
      const url = editData ? `/api/guru/${editData.id}` : "/api/guru";

      const res = await fetch(url, {
        method,
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify(form),
      });

      const result = await res.json();

      if (!res.ok) {
        setFormError(result.error ?? "Terjadi kesalahan");
        return;
      }

      setShowForm(false);

      showToast(
        editData
          ? `Data ${form.nama} berhasil diperbarui`
          : `${form.nama} berhasil ditambahkan`,
        "success",
      );

      await fetchGuru();
    } catch (error) {
      console.error("SAVE_GURU_ERROR:", error);

      setFormError("Gagal menyimpan data guru");
    } finally {
      setFormLoading(false);
    }
  }

  // ── Delete single ──
  function handleDelete(g: Guru) {
    if (!canManageGuru) return;

    setConfirm({
      open: true,
      title: "Nonaktifkan Guru",
      description: `Apakah kamu yakin ingin menonaktifkan akun ${g.nama}? Semua peran Guru dan Staff ikut nonaktif. Data dapat dipulihkan oleh administrator.`,
      confirmLabel: "Ya, Nonaktifkan",
      danger: true,

      onConfirm: async () => {
        setConfirm((prev) => ({
          ...prev,
          open: false,
        }));

        try {
          const res = await fetch(`/api/guru/${g.id}`, {
            method: "DELETE",
          });

          const result = await res.json();

          if (!res.ok) {
            throw new Error(result.error ?? "Gagal menonaktifkan guru");
          }

          showToast(`${g.nama} berhasil dinonaktifkan`, "info");

          await fetchGuru();
        } catch (error) {
          showToast(
            error instanceof Error ? error.message : "Gagal menonaktifkan guru",
            "error",
          );
        }
      },
    });
  }

  // ── Delete all ──
  function handleDeleteAll() {
    if (!canManageGuru) return;

    setConfirm({
      open: true,
      title: "Hapus Semua Data Guru",
      description:
        "Tindakan ini akan menonaktifkan SEMUA data guru. Apakah kamu benar-benar yakin?",
      confirmLabel: "Hapus Semua",
      danger: true,

      onConfirm: async () => {
        setConfirm((prev) => ({
          ...prev,
          open: false,
        }));

        try {
          const res = await fetch("/api/guru/delete-all", {
            method: "DELETE",
          });

          const result = await res.json();

          if (!res.ok) {
            throw new Error(result.error ?? "Gagal menonaktifkan semua guru");
          }

          showToast("Semua data guru telah dinonaktifkan", "info");

          await fetchGuru();
        } catch (error) {
          showToast(
            error instanceof Error
              ? error.message
              : "Gagal menonaktifkan semua guru",
            "error",
          );
        }
      },
    });
  }

  // ── Import CSV ──
  async function handleImportCsv(e: React.ChangeEvent<HTMLInputElement>) {
    if (!canManageGuru) {
      e.target.value = "";

      showToast("Hanya admin yang dapat mengimpor data guru", "error");

      return;
    }

    const file = e.target.files?.[0];

    if (!file) return;

    try {
      const text = await file.text();
      const lines = text.trim().split(/\r?\n/);

      if (lines.length < 2) {
        showToast("File CSV tidak berisi data", "error");
        return;
      }

      const headers = lines[0]
        .split(";")
        .map((header) => header.trim().toLowerCase());

      const requiredCols = ["nama", "nip", "sapaan", "password"];

      const missingCols = requiredCols.filter(
        (column) => !headers.includes(column),
      );

      if (missingCols.length > 0) {
        showToast(
          `Kolom wajib tidak ditemukan: ${missingCols.join(", ")}`,
          "error",
        );
        return;
      }

      const rows = lines
        .slice(1)
        .map((line) => {
          const values = line.split(";").map((value) => value.trim());

          const row: Record<string, string> = {};

          headers.forEach((header, index) => {
            row[header] = values[index] ?? "";
          });

          return row;
        })
        .filter((row) => row.nama && row.nip && row.sapaan && row.password);

      if (rows.length === 0) {
        showToast("Tidak ada data valid di CSV", "error");
        return;
      }

      const res = await fetch("/api/guru/import", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify({ rows }),
      });

      const result = await res.json();

      if (!res.ok) {
        throw new Error(result.error ?? "Gagal mengimpor CSV");
      }

      showToast(
        `Import selesai — ${result.berhasil ?? 0} berhasil, ${result.gagal ?? 0} gagal`,
        "success",
      );

      await fetchGuru();
    } catch (error) {
      showToast(
        error instanceof Error ? error.message : "Gagal mengimpor CSV",
        "error",
      );
    } finally {
      e.target.value = "";
    }
  }

  // ── Export CSV ──
  function exportCsv() {
    if (!canManageGuru) return;
    if (guru.length === 0) return;

    const escapeCsv = (value: string | null) => {
      const text = value ?? "";

      if (text.includes(";") || text.includes('"') || text.includes("\n")) {
        return `"${text.replaceAll('"', '""')}"`;
      }

      return text;
    };

    const headers = ["Nama", "NIP", "Sapaan", "No. WhatsApp"];

    const rows = guru.map((item) => [
      escapeCsv(item.nama),
      escapeCsv(item.nip),
      escapeCsv(
        item.sapaan === "USTADZAH"
          ? "Ustadzah"
          : item.sapaan === "USTADZ"
            ? "Ustadz"
            : "",
      ),
      escapeCsv(item.noWa),
    ]);

    const csv = [headers, ...rows].map((row) => row.join(";")).join("\n");

    const blob = new Blob(["\uFEFF" + csv], {
      type: "text/csv;charset=utf-8;",
    });

    const url = URL.createObjectURL(blob);

    const anchor = document.createElement("a");

    anchor.href = url;
    anchor.download = "data-guru.csv";

    document.body.appendChild(anchor);
    anchor.click();
    document.body.removeChild(anchor);

    URL.revokeObjectURL(url);

    showToast(`${guru.length} data guru berhasil diekspor`, "success");
  }

  if (sessionStatus === "loading") {
    return (
      <div className="space-y-4">
        <div className="h-20 rounded-2xl bg-gray-200 dark:bg-gray-800 animate-pulse" />
        <div className="h-80 rounded-2xl bg-gray-200 dark:bg-gray-800 animate-pulse" />
      </div>
    );
  }

  if (sessionStatus === "unauthenticated" || !canViewGuru) {
    return (
      <div className="max-w-lg mx-auto rounded-2xl border border-red-200 bg-red-50 dark:border-red-900/50 dark:bg-red-950/30 p-8 text-center">
        <AlertTriangle size={40} className="mx-auto mb-3 text-red-500" />

        <h1 className="text-lg font-bold text-red-700 dark:text-red-300">
          Akses Ditolak
        </h1>

        <p className="mt-2 text-sm text-red-600 dark:text-red-400">
          Anda tidak memiliki akses ke data guru.
        </p>
      </div>
    );
  }

  return (
    <div>
      <Toast toasts={toasts} remove={removeToast} />

      <ConfirmModal
        open={confirm.open}
        title={confirm.title}
        description={confirm.description}
        confirmLabel={confirm.confirmLabel}
        danger={confirm.danger}
        onConfirm={confirm.onConfirm}
        onCancel={() => setConfirm((prev) => ({ ...prev, open: false }))}
      />

      {/* ── Header ── */}
      <div className="relative mb-6 overflow-hidden rounded-2xl bg-gradient-to-br from-indigo-600 via-indigo-700 to-violet-700 p-6 text-white shadow-lg shadow-indigo-500/20">
        {/* Dekorasi background */}
        <div className="pointer-events-none absolute -right-8 -top-8 h-32 w-32 rounded-full bg-white/10 blur-2xl" />
        <div className="pointer-events-none absolute -bottom-6 -left-4 h-24 w-24 rounded-full bg-white/5 blur-xl" />

        <div className="relative z-10">
          <div className="flex flex-col gap-5 lg:flex-row lg:items-end lg:justify-between">
            {/* Judul */}
            <div>
              <span className="mb-3 inline-flex items-center rounded-full border border-white/20 bg-white/15 px-3 py-1 text-xs font-semibold text-white/90 backdrop-blur-sm">
                <Users size={14} className="mr-1" />
                Data Kepegawaian
              </span>

              <h1 className="text-2xl font-bold tracking-tight text-white">
                {canManageGuru ? "Manajemen Guru" : "Data Guru"}
              </h1>

              <p className="mt-1.5 max-w-xl text-sm leading-relaxed text-indigo-100">
                {canManageGuru
                  ? "Kelola data guru aktif di sekolah."
                  : "Lihat daftar guru aktif di sekolah."}
              </p>
            </div>

            {/* Tombol admin */}
            {canManageGuru && (
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={handleDeleteAll}
                  disabled={guru.length === 0}
                  className="flex items-center gap-2 rounded-xl border border-red-300/50 bg-red-500/15 px-4 py-2 text-sm font-medium text-red-100 backdrop-blur-sm transition hover:bg-red-500/25 disabled:cursor-not-allowed disabled:opacity-50"
                >
                  <Trash2 size={16} />
                  Hapus Semua
                </button>

                <label className="flex cursor-pointer items-center gap-2 rounded-xl border border-white/25 bg-white/10 px-4 py-2 text-sm font-medium text-white backdrop-blur-sm transition hover:bg-white/20">
                  <Upload size={16} />
                  Import CSV
                  <input
                    type="file"
                    accept=".csv"
                    onChange={handleImportCsv}
                    className="hidden"
                  />
                </label>

                <button
                  type="button"
                  onClick={exportCsv}
                  disabled={guru.length === 0}
                  className="flex items-center gap-2 rounded-xl border border-white/25 bg-white/10 px-4 py-2 text-sm font-medium text-white backdrop-blur-sm transition hover:bg-white/20 disabled:cursor-not-allowed disabled:opacity-50"
                >
                  <Download size={16} />
                  Export CSV
                </button>

                <button
                  type="button"
                  onClick={openTambah}
                  className="flex items-center gap-2 rounded-xl bg-white px-4 py-2 text-sm font-semibold text-indigo-700 shadow-md transition hover:bg-indigo-50"
                >
                  <Plus size={16} />
                  Tambah Guru
                </button>
              </div>
            )}
          </div>

          {/* Mode lihat saja */}
          {!canManageGuru && (
            <div className="mt-5 flex items-start gap-3 rounded-xl border border-white/20 bg-white/10 px-4 py-3 text-sm text-white backdrop-blur-sm">
              <Info size={18} className="mt-0.5 shrink-0 text-indigo-100" />

              <div>
                <p className="font-semibold">Mode lihat saja</p>

                <p className="mt-0.5 text-xs leading-relaxed text-indigo-100">
                  Data guru hanya dapat ditambah, diubah, atau dinonaktifkan
                  oleh admin.
                </p>
              </div>
            </div>
          )}
        </div>
      </div>

      {/* ── Info format CSV ── */}

      {canManageGuru && (
        <div className="bg-indigo-50 dark:bg-indigo-950/30 border border-indigo-200 dark:border-indigo-800 rounded-xl px-4 py-3 mb-4 text-sm text-indigo-700 dark:text-indigo-300">
          <strong>Format CSV Import:</strong> kolom dipisah titik koma (;) —{" "}
          <code className="mx-1 bg-indigo-100 dark:bg-indigo-900/50 px-1.5 py-0.5 rounded text-xs">
            nama;nip;sapaan;noWa;password
          </code>{" "}
          — kolom{" "}
          <code className="mx-1 bg-indigo-100 dark:bg-indigo-900/50 px-1.5 py-0.5 rounded text-xs">
            noWa
          </code>{" "}
          opsional. Kolom{" "}
          <code className="mx-1 bg-indigo-100 dark:bg-indigo-900/50 px-1.5 py-0.5 rounded text-xs">
            sapaan
          </code>{" "}
          wajib berisi <strong>USTADZ</strong> atau <strong>USTADZAH</strong>.
        </div>
      )}

      {/* ── Search + Stats Bar ── */}
      <div className="flex items-center gap-3 mb-4 flex-wrap">
        <div className="relative flex-1 min-w-[220px]">
          <Search
            size={15}
            className="absolute left-3.5 top-1/2 -translate-y-1/2 text-gray-400 pointer-events-none"
          />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Cari nama atau NIP..."
            className="w-full pl-9 pr-9 py-2.5 border border-gray-300 dark:border-gray-700 bg-white dark:bg-gray-800 text-gray-900 dark:text-gray-100 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500 placeholder:text-gray-400 transition"
          />
          {search && (
            <button
              onClick={() => setSearch("")}
              className="absolute right-3 top-1/2 -translate-y-1/2 text-gray-400 hover:text-gray-600 dark:hover:text-gray-200 transition"
            >
              <X size={14} />
            </button>
          )}
        </div>

        {/* Badge total */}
        {!loading && (
          <div className="flex items-center gap-2 shrink-0">
            <span className="inline-flex items-center gap-1.5 bg-indigo-50 dark:bg-indigo-950/40 text-indigo-700 dark:text-indigo-300 border border-indigo-200 dark:border-indigo-800 px-3 py-2 rounded-xl text-sm font-semibold">
              <GraduationCap size={14} />
              {guru.length} guru aktif
            </span>
            {search && filtered.length !== guru.length && (
              <span className="inline-flex items-center gap-1.5 bg-gray-100 dark:bg-gray-800 text-gray-600 dark:text-gray-400 px-3 py-2 rounded-xl text-sm font-medium">
                {filtered.length} hasil
              </span>
            )}
          </div>
        )}
      </div>

      {/* ── Tabel ── */}
      <div className="bg-white dark:bg-gray-900 rounded-2xl border border-gray-200 dark:border-gray-800 overflow-hidden shadow-sm">
        {loading ? (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="bg-gray-50 dark:bg-gray-800/60 border-b border-gray-200 dark:border-gray-800">
                  <th className="text-left px-5 py-3.5 font-semibold text-gray-600 dark:text-gray-400 text-xs uppercase tracking-wider">
                    Nama
                  </th>
                  <th className="text-left px-5 py-3.5 font-semibold text-gray-600 dark:text-gray-400 text-xs uppercase tracking-wider">
                    NIP
                  </th>
                  <th className="text-left px-5 py-3.5 font-semibold text-gray-600 dark:text-gray-400 text-xs uppercase tracking-wider">
                    Sapaan
                  </th>
                  <th className="text-left px-5 py-3.5 font-semibold text-gray-600 dark:text-gray-400 text-xs uppercase tracking-wider">
                    No. WhatsApp
                  </th>
                  {canManageGuru && (
                    <th className="text-center px-5 py-3.5 font-semibold text-gray-600 dark:text-gray-400 text-xs uppercase tracking-wider">
                      Aksi
                    </th>
                  )}
                </tr>
              </thead>
              <tbody>
                <SkeletonRows showActions={canManageGuru} />
              </tbody>
            </table>
          </div>
        ) : filtered.length === 0 ? (
          <div className="p-12 text-center">
            <div className="w-14 h-14 rounded-2xl bg-gray-100 dark:bg-gray-800 flex items-center justify-center mx-auto mb-3">
              {search ? (
                <Search size={24} className="text-gray-400" />
              ) : (
                <Users size={24} className="text-gray-400" />
              )}
            </div>
            <p className="text-gray-500 dark:text-gray-400 font-medium">
              {search
                ? `Tidak ada guru dengan kata kunci "${search}"`
                : "Belum ada data guru"}
            </p>
            <p className="text-sm text-gray-400 dark:text-gray-500 mt-1">
              {search
                ? "Coba kata kunci lain"
                : "Tambah manual atau import CSV"}
            </p>
            {search && (
              <button
                onClick={() => setSearch("")}
                className="mt-3 text-sm text-indigo-600 hover:text-indigo-700 font-medium"
              >
                Hapus pencarian
              </button>
            )}
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="bg-gray-50 dark:bg-gray-800/60 border-b border-gray-200 dark:border-gray-800">
                  <th className="text-left px-5 py-3.5 font-semibold text-gray-600 dark:text-gray-400 text-xs uppercase tracking-wider">
                    Nama
                  </th>
                  <th className="text-left px-5 py-3.5 font-semibold text-gray-600 dark:text-gray-400 text-xs uppercase tracking-wider">
                    NIP
                  </th>
                  <th className="text-left px-5 py-3.5 font-semibold text-gray-600 dark:text-gray-400 text-xs uppercase tracking-wider">
                    Sapaan
                  </th>
                  <th className="text-left px-5 py-3.5 font-semibold text-gray-600 dark:text-gray-400 text-xs uppercase tracking-wider">
                    No. WhatsApp
                  </th>
                  {canManageGuru && (
                    <th className="text-center px-5 py-3.5 font-semibold text-gray-600 dark:text-gray-400 text-xs uppercase tracking-wider">
                      Aksi
                    </th>
                  )}
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-100 dark:divide-gray-800">
                {filtered.map((g) => (
                  <tr
                    key={g.id}
                    className="hover:bg-gray-50 dark:hover:bg-gray-800/40 transition group"
                  >
                    <td className="px-5 py-4">
                      <div className="flex items-center gap-3">
                        <div className="w-9 h-9 rounded-xl bg-indigo-50 dark:bg-indigo-950/50 flex items-center justify-center shrink-0 group-hover:bg-indigo-100 dark:group-hover:bg-indigo-950/80 transition">
                          <GraduationCap
                            size={16}
                            className="text-indigo-600 dark:text-indigo-400"
                          />
                        </div>
                        <span className="font-semibold text-gray-900 dark:text-gray-100">
                          {g.nama}
                          {employeeRoles(g).length === 2 && <span className="ml-2 rounded bg-violet-100 px-1.5 py-0.5 text-xs text-violet-700 dark:bg-violet-950 dark:text-violet-300">Guru + Staff</span>}
                        </span>
                      </div>
                    </td>
                    <td className="px-5 py-4">
                      <span className="font-mono text-xs text-gray-500 dark:text-gray-400 bg-gray-100 dark:bg-gray-800 px-2.5 py-1 rounded-lg">
                        {g.nip}
                      </span>
                    </td>
                    <td className="px-5 py-4">
                      <span className="inline-flex rounded-lg bg-indigo-50 dark:bg-indigo-950/50 px-2.5 py-1 text-xs font-semibold text-indigo-700 dark:text-indigo-300">
                        {g.sapaan === "USTADZAH"
                          ? "Ustadzah"
                          : g.sapaan === "USTADZ"
                            ? "Ustadz"
                            : "Belum diisi"}
                      </span>
                    </td>
                    <td className="px-5 py-4 text-gray-600 dark:text-gray-400">
                      {g.noWa ?? (
                        <span className="text-gray-300 dark:text-gray-600 italic text-xs">
                          Belum diisi
                        </span>
                      )}
                    </td>
                    {canManageGuru && (
                      <td className="px-5 py-4">
                        <div className="flex items-center justify-center gap-2">
                          <button
                            onClick={() => openEdit(g)}
                            className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-amber-50 dark:bg-amber-950/40 text-amber-600 dark:text-amber-400 hover:bg-amber-100 dark:hover:bg-amber-950/70 text-xs font-semibold transition"
                          >
                            <Pen size={14} />
                            Edit
                          </button>
                          {isEmployeeOnly(g) && <button type="button" onClick={() => setRoleTarget(g)} className="rounded-lg bg-violet-50 px-3 py-1.5 text-xs font-semibold text-violet-700 dark:bg-violet-950/40 dark:text-violet-300">Peran</button>}
                          <button
                            onClick={() => handleDelete(g)}
                            className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-red-50 dark:bg-red-950/40 text-red-600 dark:text-red-400 hover:bg-red-100 dark:hover:bg-red-950/70 text-xs font-semibold transition"
                          >
                            <Trash2 size={14} />
                            Hapus
                          </button>
                        </div>
                      </td>
                    )}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {roleTarget && <EmployeeRoleDialog key={roleTarget.id} target={roleTarget} onClose={() => setRoleTarget(null)} onSaved={() => { setRoleTarget(null); showToast("Peran berhasil diperbarui", "success"); void fetchGuru(); }} />}

      {/* ── Modal Form ── */}
      {canManageGuru && showForm && (
        <div className="fixed inset-0 bg-black/60 backdrop-blur-sm flex items-center justify-center z-50 p-4">
          <div className="bg-white dark:bg-gray-900 rounded-2xl w-full max-w-md shadow-2xl border border-gray-200 dark:border-gray-800 overflow-hidden">
            {/* Header */}
            <div className="relative overflow-hidden px-6 py-5 border-b border-gray-100 dark:border-gray-800">
              <div className="absolute inset-0 bg-gradient-to-r from-indigo-600 to-violet-600 opacity-5 dark:opacity-10" />
              <div className="relative flex items-center justify-between">
                <div className="flex items-center gap-3">
                  <div className="w-10 h-10 rounded-xl bg-indigo-50 dark:bg-indigo-950/50 flex items-center justify-center">
                    <GraduationCap
                      size={18}
                      className="text-indigo-600 dark:text-indigo-400"
                    />
                  </div>
                  <div>
                    <h2 className="text-base font-bold text-gray-900 dark:text-gray-100">
                      {editData ? "Edit Guru" : "Tambah Guru"}
                    </h2>
                    <p className="text-xs text-gray-500 dark:text-gray-400">
                      {editData
                        ? "Ubah data guru"
                        : "Tambah guru baru ke sistem"}
                    </p>
                  </div>
                </div>
                <button
                  onClick={() => setShowForm(false)}
                  className="w-8 h-8 rounded-lg flex items-center justify-center text-gray-400 hover:text-gray-600 dark:hover:text-gray-200 hover:bg-gray-100 dark:hover:bg-gray-800 transition"
                >
                  <X size={16} />
                </button>
              </div>
            </div>

            {/* Body */}
            <form onSubmit={handleSubmit} className="p-6 space-y-4">
              {[
                {
                  key: "nama",
                  label: "Nama",
                  placeholder: "Nama lengkap guru",
                  type: "text",
                  required: true,
                },
                {
                  key: "nip",
                  label: "NIP",
                  placeholder: "Nomor Induk Pegawai",
                  type: "text",
                  required: true,
                },
                {
                  key: "noWa",
                  label: "No. WhatsApp",
                  placeholder: "628xxxxxxxxxx",
                  type: "text",
                  required: false,
                  optional: true,
                },
              ].map(({ key, label, placeholder, type, required, optional }) => (
                <div key={key}>
                  <label className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-1.5">
                    {label}{" "}
                    {optional && (
                      <span className="text-gray-400 text-xs">(opsional)</span>
                    )}
                  </label>
                  <input
                    type={type}
                    value={form[key as keyof typeof form]}
                    onChange={(e) =>
                      setForm({ ...form, [key]: e.target.value })
                    }
                    placeholder={placeholder}
                    required={required}
                    className="w-full border border-gray-300 dark:border-gray-700 bg-white dark:bg-gray-800 text-gray-900 dark:text-gray-100 rounded-xl px-3.5 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500 placeholder:text-gray-400"
                  />
                </div>
              ))}

              <div>
                <label className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-1.5">
                  Sapaan
                </label>
                <select
                  value={form.sapaan}
                  onChange={(e) =>
                    setForm({
                      ...form,
                      sapaan: e.target.value as "USTADZ" | "USTADZAH",
                    })
                  }
                  required
                  className="w-full border border-gray-300 dark:border-gray-700 bg-white dark:bg-gray-800 text-gray-900 dark:text-gray-100 rounded-xl px-3.5 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500"
                >
                  <option value="USTADZ">Ustadz</option>
                  <option value="USTADZAH">Ustadzah</option>
                </select>
              </div>

              <div>
                <label className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-1.5">
                  Password{" "}
                  {editData && (
                    <span className="text-gray-400 text-xs">
                      (kosongkan jika tidak diubah)
                    </span>
                  )}
                </label>
                <input
                  type="password"
                  value={form.password}
                  onChange={(e) =>
                    setForm({ ...form, password: e.target.value })
                  }
                  placeholder={editData ? "••••••••" : "Minimal 6 karakter"}
                  required={!editData}
                  className="w-full border border-gray-300 dark:border-gray-700 bg-white dark:bg-gray-800 text-gray-900 dark:text-gray-100 rounded-xl px-3.5 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500 placeholder:text-gray-400"
                />
              </div>

              {formError && (
                <div className="flex items-center gap-2 text-red-600 dark:text-red-400 bg-red-50 dark:bg-red-950/30 border border-red-200 dark:border-red-800/50 px-3.5 py-2.5 rounded-xl text-sm">
                  <XCircle size={15} className="shrink-0" />
                  {formError}
                </div>
              )}

              <div className="flex gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setShowForm(false)}
                  className="flex-1 border border-gray-300 dark:border-gray-700 text-gray-700 dark:text-gray-300 py-2.5 rounded-xl text-sm font-medium hover:bg-gray-50 dark:hover:bg-gray-800 transition"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  disabled={formLoading}
                  className="flex-1 bg-gradient-to-r from-indigo-600 to-violet-600 hover:from-indigo-700 hover:to-violet-700 text-white py-2.5 rounded-xl text-sm font-semibold shadow-md shadow-indigo-500/20 transition disabled:opacity-60 disabled:cursor-not-allowed"
                >
                  {formLoading
                    ? "Menyimpan..."
                    : editData
                      ? "Simpan Perubahan"
                      : "Tambah Guru"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
