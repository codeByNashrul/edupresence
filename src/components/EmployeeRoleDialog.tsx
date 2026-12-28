"use client";

import { useState, type FormEvent } from "react";
import { employeeRoles, type EmployeeRole, type Greeting, type RoleState } from "@/lib/employee-roles";

type Target = RoleState & { id: string; nama: string; sapaan: Greeting | null };
export default function EmployeeRoleDialog({ target, onClose, onSaved }: {
  target: Target; onClose: () => void; onSaved: () => void;
}) {
  const [roles, setRoles] = useState<EmployeeRole[]>(() => employeeRoles(target));
  const [sapaan, setSapaan] = useState<Greeting | "">(target.sapaan ?? "");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const toggle = (role: EmployeeRole) => setRoles(old => old.includes(role) ? old.filter(r => r !== role) : [...old, role]);
  async function submit(event: FormEvent) {
    event.preventDefault();
    if (busy) return;
    setBusy(true); setError("");
    try {
      const response = await fetch(`/api/admin/pegawai/${encodeURIComponent(target.id)}/peran`, {
        method: "PATCH", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ roles, expectedRoles: employeeRoles(target), sapaan }),
      });
      const body = await response.json();
      if (!response.ok) throw new Error(body.error ?? "Gagal menyimpan peran");
      onSaved();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Gagal menyimpan peran");
    } finally { setBusy(false); }
  }
  return <div className="fixed inset-0 z-[60] flex items-center justify-center bg-black/60 p-4" onKeyDown={e => { if (e.key === "Escape" && !busy) onClose(); }}>
    <form role="dialog" aria-modal="true" aria-labelledby="employee-role-title" onSubmit={submit} className="w-full max-w-md space-y-4 rounded-2xl bg-white p-6 shadow-xl dark:bg-gray-900 max-h-[90dvh] overflow-y-auto">
      <div><h2 id="employee-role-title" className="text-lg font-bold">Kelola peran</h2><p className="text-sm text-gray-500">{target.nama}</p></div>
      <fieldset className="space-y-2" disabled={busy}>
        <legend className="mb-2 text-sm font-semibold">Peran pengguna</legend>
        {(["GURU", "STAFF"] as const).map(role => <label key={role} className="flex items-center gap-3 rounded-xl border border-gray-200 p-3 dark:border-gray-700">
          <input type="checkbox" checked={roles.includes(role)} onChange={() => toggle(role)} className="size-4 accent-violet-600" />
          {role === "GURU" ? "Guru" : "Staff"}
        </label>)}
      </fieldset>
      {roles.includes("GURU") && <label className="block space-y-1 text-sm">
        <span className="font-semibold">Sapaan guru</span>
        <select required value={sapaan} disabled={busy} onChange={e => setSapaan(e.target.value as Greeting | "")} className="w-full rounded-xl border border-gray-300 bg-white p-2.5 dark:border-gray-700 dark:bg-gray-800">
          <option value="">Pilih sapaan</option><option value="USTADZ">Ustadz</option><option value="USTADZAH">Ustadzah</option>
        </select>
      </label>}
      <p className="rounded-xl bg-gray-100 p-3 text-xs text-gray-700 dark:bg-gray-800 dark:text-gray-300">Hak akses berubah segera. Riwayat akun, profil guru dan absensi tetap tersimpan. Laporan sebelum hari perubahan memakai peran lama; pada hari perubahan kedua peran dapat tercatat. Penugasan Guru aktif harus dialihkan terlebih dahulu.</p>
      {error && <p role="alert" className="rounded-lg bg-red-50 p-3 text-sm text-red-700 dark:bg-red-950/40 dark:text-red-300">{error}</p>}
      <div className="flex justify-end gap-2">
        <button type="button" disabled={busy} onClick={onClose} className="rounded-xl border border-gray-300 px-4 py-2 text-sm dark:border-gray-700">Batal</button>
        <button type="submit" disabled={busy || !roles.length || (roles.includes("GURU") && !sapaan)} className="rounded-xl bg-violet-600 px-4 py-2 text-sm font-semibold text-white disabled:opacity-50">{busy ? "Menyimpan…" : "Simpan Peran"}</button>
      </div>
    </form>
  </div>;
}
