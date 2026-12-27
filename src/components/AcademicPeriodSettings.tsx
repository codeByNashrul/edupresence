"use client";

import { useEffect, useState, type FormEvent } from "react";
import { academicStartForPeriod, CONFIRMED_START, parseAcademicPeriod, validAcademicStart, type AcademicPeriod, type AcademicStart } from "@/lib/academic-period";

type Config = {current: AcademicPeriod; today: string; starts: AcademicStart[]};
const field = "mt-1 w-full rounded-xl border border-gray-200 bg-gray-50 px-3 py-2.5 text-sm dark:border-gray-700 dark:bg-gray-800";
export default function AcademicPeriodSettings() {
  const [config,setConfig] = useState<Config|null>(null);
  const [year,setYear] = useState(CONFIRMED_START.tahunAjaran);
  const [semester,setSemester] = useState<AcademicPeriod["semester"]>("GENAP");
  const [date,setDate] = useState(CONFIRMED_START.tanggalMulai);
  const [error,setError] = useState("");
  const [message,setMessage] = useState("");
  const [busy,setBusy] = useState(false);
  const [revision,setRevision] = useState(0);

  useEffect(()=>{
    const controller = new AbortController();
    void fetch("/api/pengaturan/periode-akademik",{cache:"no-store",signal:controller.signal}).then(async res=>{
      const value=await res.json();
      if(!res.ok) throw new Error(value.error??"Gagal membaca periode");
      if(!controller.signal.aborted) {
        setConfig(value);
        setDate(academicStartForPeriod(CONFIRMED_START,value.starts));
        setYear(CONFIRMED_START.tahunAjaran);
        setSemester(CONFIRMED_START.semester);
      }
    }).catch(e=>{if(!controller.signal.aborted)setError(e.message);});
    return ()=>controller.abort();
  },[revision]);
  const period = parseAcademicPeriod(year,semester);
  const previous = period ? academicStartForPeriod(period,config?.starts) : "";
  const locked = !!config && previous<=config.today;
  function select(nextYear:string,nextSemester:AcademicPeriod["semester"]) {
    setYear(nextYear);setSemester(nextSemester);setError("");setMessage("");
    const next=parseAcademicPeriod(nextYear,nextSemester);
    setDate(next?academicStartForPeriod(next,config?.starts):"");
  }
  async function save(e:FormEvent) {
    e.preventDefault();
    if (!period || !config || locked || busy || !validAcademicStart(period,date)) return;
    setBusy(true);setError("");setMessage("");
    try {
      const res=await fetch("/api/pengaturan/periode-akademik",{method:"PUT",headers:{"Content-Type":"application/json"},body:JSON.stringify({...period,tanggalMulai:date,expectedTanggalMulai:previous})});
      const value=await res.json();
      if(!res.ok)throw new Error(value.error??"Gagal menyimpan tanggal");
      const updated=await fetch("/api/pengaturan/periode-akademik",{cache:"no-store"});
      if(!updated.ok)throw new Error("Tersimpan; muat ulang untuk memeriksa tanggal");
      setConfig(await updated.json());setMessage("Tanggal efektif berhasil disimpan.");
    }catch(e){setError(e instanceof Error?e.message:"Gagal menyimpan tanggal");}finally{setBusy(false);}
  }
  return <section className="rounded-2xl border border-gray-200 bg-white p-5 space-y-4 dark:border-gray-800 dark:bg-gray-900">
    <div><h2 className="font-bold">Periode Akademik</h2><p className="text-sm text-gray-500 dark:text-gray-400">Atur tanggal mulai semester untuk jadwal, absensi mengajar, monitoring dan laporan.</p></div>
    {config && <p className="rounded-xl bg-indigo-50 p-3 text-sm text-indigo-800 dark:bg-indigo-950/30 dark:text-indigo-200">Periode berjalan: {config.current.tahunAjaran} · Semester {config.current.semester==="GANJIL"?"Ganjil":"Genap"}</p>}
    <form onSubmit={save} className="space-y-3">
      <div className="grid gap-3 sm:grid-cols-2">
        <label className="text-sm font-medium">Tahun Ajaran<input className={field} value={year} placeholder="2026/2027" disabled={!config||busy} onChange={e=>select(e.target.value,semester)}/></label>
        <label className="text-sm font-medium">Semester<select className={field} value={semester} disabled={!config||busy} onChange={e=>select(year,e.target.value as AcademicPeriod["semester"])}><option value="GANJIL">Ganjil</option><option value="GENAP">Genap</option></select></label>
      </div>
      <label className="block text-sm font-medium">Tanggal mulai efektif (00.00 WIB)<input type="date" className={field} value={date} disabled={!config||locked||busy||!period} onChange={e=>setDate(e.target.value)}/></label>
      <p className="text-xs text-gray-500">{locked?"Periode ini sudah berlaku; tanggal dikunci untuk menjaga riwayat.":"Pilih tanggal mendatang, maksimal 45 hari dari awal semester standar. Perubahan tidak menghapus jadwal."}</p>
      {error&&<p role="alert" className="text-sm text-red-600">{error}</p>}
      {message&&<p role="status" className="text-sm text-emerald-600">{message}</p>}
      {!config&&error&&<button type="button" className="text-sm underline" onClick={()=>{setError("");setRevision(n=>n+1);}}>Coba lagi</button>}
      <button type="submit" disabled={!config||locked||busy||!period||!validAcademicStart(period,date)||previous===date||date<=config.today} className="rounded-xl bg-indigo-600 px-4 py-2.5 text-sm font-semibold text-white disabled:opacity-50">{busy?"Menyimpan…":"Simpan tanggal efektif"}</button>
    </form>
  </section>;
}
