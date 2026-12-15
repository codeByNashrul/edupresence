"use client";
import { useState } from "react";
import { deriveShiftTimes, normalizeTime, rosterKey } from "@/lib/fakultatif/bulk-rules";

type Guru = {id: string; nama: string};
type Template = {nama: string; jamMulai: string; jamSelesai: string; jamMonitoring?: string; userIds: string[]; names?: string[]};
const initial = (): Template[] => [
  {nama: "Pagi", jamMulai: "06:30", jamSelesai: "11:00", userIds: []},
  {nama: "Siang", jamMulai: "11:00", jamSelesai: "16:00", userIds: []},
  {nama: "Malam", jamMulai: "19:30", jamSelesai: "22:30", userIds: []},
];
const field = "w-full min-w-0 rounded-lg border border-slate-300 bg-transparent px-3 py-2 text-sm dark:border-slate-700";
const btn = "rounded-lg bg-indigo-600 px-4 py-2 text-sm font-medium text-white disabled:opacity-50";
const pattern = "(?:[01]?[0-9]|2[0-3])[:.][0-5][0-9]";
function defaultReminder(s: Template): string {
  try { return deriveShiftTimes(s.jamMulai, s.jamSelesai).jamMonitoring; }
  catch { return ""; }
}

export default function BulkForm({periode, teachers, onSubmit, published = false, earliestDate, initialDate}: {periode: {id: string; tanggalMulai: string; tanggalSelesai: string}; teachers: Guru[]; onSubmit: (data: unknown) => void; published?: boolean; earliestDate?: string; initialDate?: string}) {
  const minimum = earliestDate && earliestDate > periode.tanggalMulai.slice(0,10) ? earliestDate : periode.tanggalMulai.slice(0,10);
  const [from, setFrom] = useState(initialDate || minimum);
  const [to, setTo] = useState(initialDate || (published ? minimum : periode.tanggalSelesai.slice(0,10)));
  const [reason, setReason] = useState("");
  const [search, setSearch] = useState("");
  const [slots, setSlots] = useState<Template[]>(initial);
  const [mapping, setMapping] = useState<Record<string, string>>({});
  const [excluded, setExcluded] = useState<string[]>([]);
  const [filename, setFilename] = useState("");
  const [error, setError] = useState("");
  const [reading, setReading] = useState(false);
  const names = [...new Set(slots.flatMap(s => s.names ?? []))];
  const matchedId = (n: string) => Object.prototype.hasOwnProperty.call(mapping, n) ? mapping[n] : "";
  const skipped = names.filter(n => excluded.includes(n));
  const unresolved = names.filter(n => !excluded.includes(n) && !matchedId(n));
  const days = Math.max(0, (Date.parse(to) - Date.parse(from)) / 86400000 + 1) || 0;
  const ids = (s: Template) => s.names ? s.names.filter(n => !excluded.includes(n)).map(matchedId) : s.userIds;
  const total = slots.reduce((n,s) => n + ids(s).filter(Boolean).length, 0);
  function update(i: number, patch: Partial<Template>) {setSlots(old => old.map((s,j) => j === i ? {...s,...patch} : s));}
  async function importFile(file: File) {
    setReading(true); setError("");
    try {
      if (!file.name.toLowerCase().endsWith(".xlsx") || file.size > 1024 * 1024) throw new Error("Gunakan file .xlsx maksimal 1 MB.");
      const XLSX = await import("xlsx");
      const wb = XLSX.read(await file.arrayBuffer(), {type: "array", sheetRows: 101});
      if (wb.SheetNames.length !== 1) throw new Error("Gunakan satu sheet roster.");
      const sheet = wb.Sheets[wb.SheetNames[0]];
      const ref = XLSX.utils.decode_range(sheet["!fullref"] ?? sheet["!ref"] ?? "A1");
      if (ref.e.r > 99 || ref.e.c > 15) throw new Error("Ukuran roster melebihi batas.");
      const rows = XLSX.utils.sheet_to_json<unknown[]>(sheet, {header: 1, range: "A1:P100", raw: false, defval: "", blankrows: true});
      const text = (v: unknown) => String(v ?? "").trim();
      const columns = (rows[1] ?? []).map((v,i) => ({name: text(v), i})).filter(v => v.name);
      if (!columns.length || columns.length > 8) throw new Error("Header shift tidak valid. Gunakan baris 1 jam dan baris 2 nama shift.");
      const parsed = columns.map(({name,i}) => {
        const times = text(rows[0]?.[i]).split(/\s*[-–]\s*/);
        if (times.length !== 2) throw new Error(`Jam shift ${name} tidak valid.`);
        const t = deriveShiftTimes(times[0], times[1]);
        const names = rows.slice(2).map(r => text(r[i])).filter(Boolean);
        if (!names.length || new Set(names.map(rosterKey)).size !== names.length) throw new Error(`Nama kosong atau duplikat pada shift ${name}.`);
        return {nama: name, jamMulai: t.jamMulai, jamSelesai: t.jamSelesai, names, userIds: []};
      });
      const next: Record<string,string> = Object.create(null);
      for (const n of new Set(parsed.flatMap(s => s.names))) {
        const matches = teachers.filter(g => rosterKey(g.nama) === rosterKey(n));
        if (matches.length === 1) next[n] = matches[0].id;
      }
      setSlots(parsed); setMapping(next); setExcluded([]); setFilename(file.name);
      setFrom(""); setTo("");
    } catch (e) {setError(e instanceof Error ? e.message : "File tidak dapat dibaca.");}
    finally {setReading(false);}
  }
  return <form className="space-y-4" onSubmit={e => {
    e.preventDefault(); setError("");
    try {
      if (published && !reason.trim()) throw new Error("Isi alasan penambahan jadwal.");
      if (from < minimum || to > periode.tanggalSelesai.slice(0,10)) throw new Error("Pilih tanggal dalam rentang yang diperbolehkan.");
      if (reading || unresolved.length || !days || days > 31) throw new Error("Lengkapi tanggal dan seluruh pendamping.");
      const shifts = slots.map(s => {
        const userIds = ids(s);
        if (!userIds.length || userIds.some(id => !id) || new Set(userIds).size !== userIds.length) throw new Error(`Periksa pendamping shift ${s.nama}.`);
        const times = deriveShiftTimes(s.jamMulai, s.jamSelesai, s.jamMonitoring || undefined);
        return {nama: s.nama, jamMulai: times.jamMulai, jamSelesai: times.jamSelesai, jamMonitoring: times.jamMonitoring, userIds};
      });
      if (!window.confirm(`${published ? "Tambahkan langsung" : "Buat"} ${days * slots.length} shift dan ${days * total} penugasan pada ${from} sampai ${to}?${skipped.length ? `\n${skipped.length} nama dikecualikan sebagai staf: ${skipped.join(", ")}.` : ""}`)) return;
      onSubmit({periodeId: periode.id, tanggalMulai: from, tanggalSelesai: to, shifts, ...(published ? {alasan: reason.trim()} : {})});
    } catch (e) {setError(e instanceof Error ? e.message : "Jadwal tidak valid.");}
  }}>
    <p className="text-sm text-slate-500">{published ? "Pilih tanggal kosong yang belum dimulai. Jadwal tambahan langsung aktif setelah disimpan; jadwal sebelumnya tidak berubah." : "Pilih tanggal yang belum memiliki shift. Jadwal dibuat sebagai draft."}</p>
    <div className="grid gap-3 sm:grid-cols-2">
      <label className="text-sm">Tanggal mulai<input className={field} type="date" required min={minimum} max={periode.tanggalSelesai.slice(0,10)} value={from} onChange={e=>setFrom(e.target.value)}/></label>
      <label className="text-sm">Tanggal selesai<input className={field} type="date" required min={from || minimum} max={periode.tanggalSelesai.slice(0,10)} value={to} onChange={e=>setTo(e.target.value)}/></label>
    </div>
    <div className="space-y-2 rounded-lg border border-slate-200 p-3 dark:border-slate-700">
      <label className="block text-sm font-medium">Import roster Excel (opsional)<input type="file" accept=".xlsx" disabled={reading} className="mt-2 block w-full text-sm" onChange={e=>{const file=e.target.files?.[0]; if(file) void importFile(file); e.target.value="";}}/></label>
      <p className="text-xs text-slate-500">Format: baris 1 rentang jam, baris 2 nama shift, baris 3 dan seterusnya nama guru per kolom. Cocokkan nama, pilih rentang tanggal, dan sesuaikan jam reminder setelah import.</p>
      {reading && <p role="status">Membaca Excel...</p>}
      {filename && <><p className="break-all text-sm">{filename} · {names.length-unresolved.length-skipped.length} cocok · {skipped.length} staf dilewati · {unresolved.length} belum cocok</p><button type="button" className="text-sm text-indigo-600" onClick={()=>{setFilename("");setMapping({});setExcluded([]);setSlots(initial());}}>Kembali ke input manual</button></>}
    </div>
    {filename && <details open={unresolved.length > 0} className="rounded-lg border border-slate-200 p-3 dark:border-slate-700">
      <summary className="cursor-pointer text-sm font-medium">Periksa pemetaan nama ({unresolved.length} belum cocok)</summary>
      <p className="my-2 text-xs text-slate-500">Nama bertanda * tetap ditampilkan; arti tanda tersebut perlu diperiksa pada jadwal asli. Tidak ada pencocokan fuzzy otomatis. Pilih Lewati (staf) hanya untuk nama yang sudah dipastikan mengikuti kehadiran harian staf.</p>
      <div className="max-h-96 space-y-2 overflow-auto">{names.map(n=><label key={n} className="block text-xs">{n}<select className={field} value={excluded.includes(n) ? "__SKIP_STAFF__" : matchedId(n)} onChange={e=>{const value=e.target.value; if(value==="__SKIP_STAFF__"){setExcluded(old=>[...old.filter(name=>name!==n),n]);setMapping(old=>({...old,[n]:""}));}else{setExcluded(old=>old.filter(name=>name!==n));setMapping(old=>({...old,[n]:value}));}}}><option value="">Pilih guru</option><option value="__SKIP_STAFF__">Lewati (staf — kehadiran harian)</option>{teachers.map(g=><option key={g.id} value={g.id}>{g.nama}</option>)}</select></label>)}</div>
    </details>}
    {!filename && <label className="block text-sm font-medium">Cari pendamping<input type="search" value={search} onChange={e=>setSearch(e.target.value)} placeholder="Ketik nama guru..." className={field}/></label>}
    {slots.map((s,i)=><div key={i} className="space-y-3 rounded-lg border border-slate-200 p-3 dark:border-slate-700">
      <div className="flex items-center gap-2"><label className="flex-1 text-sm">Nama shift<input className={field} required maxLength={100} value={s.nama} onChange={e=>update(i,{nama:e.target.value})}/></label>{!filename && slots.length>1 && <button type="button" className="text-xs text-red-600" onClick={()=>setSlots(old=>old.filter((_,j)=>i!==j))}>Hapus</button>}</div>
      <div className="grid grid-cols-2 gap-3"><label className="text-sm">Jam mulai<input className={field} required pattern={pattern} placeholder="06:30" value={s.jamMulai} onChange={e=>update(i,{jamMulai:e.target.value})}/></label><label className="text-sm">Jam selesai<input className={field} required pattern={pattern} placeholder="11:00" value={s.jamSelesai} onChange={e=>update(i,{jamSelesai:e.target.value})}/></label></div>
      <label className="block text-sm">Jam reminder WhatsApp (WIB)<input className={field} pattern={pattern} placeholder={defaultReminder(s) || "07:15"} value={s.jamMonitoring ?? ""} onChange={e=>update(i,{jamMonitoring:e.target.value})}/><span className="mt-1 block text-xs text-slate-500">{defaultReminder(s) ? `Default ${defaultReminder(s)} WIB. ` : ""}Kosongkan untuk memakai jam default. Reminder tidak mengubah waktu scan.</span></label>
      {s.names ? <details><summary className="cursor-pointer text-sm">{ids(s).filter(Boolean).length} guru cocok · {s.names.filter(n=>excluded.includes(n)).length} staf dilewati</summary><p className="text-xs text-slate-500">{s.names.map(n=>excluded.includes(n)?`${n} (dilewati)`:n).join(" · ")}</p></details> : <details><summary className="cursor-pointer text-sm">Pilih pendamping ({s.userIds.length})</summary><div className="mt-2 grid max-h-56 gap-1 overflow-auto sm:grid-cols-2">{teachers.filter(g=>g.nama.toLowerCase().includes(search.toLowerCase())).map(g=><label key={g.id} className="flex items-center gap-2 text-sm"><input type="checkbox" checked={s.userIds.includes(g.id)} onChange={e=>update(i,{userIds:e.target.checked?[...s.userIds,g.id]:s.userIds.filter(id=>id!==g.id)})}/>{g.nama}</label>)}</div></details>}
    </div>)}
    {!filename && slots.length<8 && <button type="button" className="text-sm font-medium text-indigo-600" onClick={()=>setSlots(old=>[...old,{nama:"",jamMulai:"",jamSelesai:"",userIds:[]}])}>+ Tambah shift</button>}
    {published && <label className="block text-sm font-medium">Alasan penambahan (wajib)<textarea className={field} rows={2} required maxLength={500} value={reason} onChange={e=>setReason(e.target.value)} placeholder="Contoh: Penambahan pendampingan santri"/></label>}
    <p className="rounded-lg bg-slate-50 p-3 text-sm font-medium dark:bg-slate-800">{days} hari · {days*slots.length} shift · {days*total} penugasan</p>
    {error && <p role="alert" className="text-sm text-red-600">{error}</p>}
    <button type="submit" disabled={reading || unresolved.length>0} className={btn}>{published ? "Simpan jadwal tambahan" : "Terapkan jadwal"}</button>
  </form>;
}
