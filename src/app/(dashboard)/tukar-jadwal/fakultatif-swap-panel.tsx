"use client";
import {useCallback,useEffect,useState} from "react";

type Shift={id?:string;nama:string;periodeId?:string;tanggal:string;jamMulai:string;jamSelesai:string};
type Assignment={id:string;userId:string;user:{nama:string;guru?:{sapaan:string|null}|null};shift:Shift};
type HistoryItem={id:string;status:string;alasan:string|null;catatanTanggapan:string|null;pengajuId:string;penerimaId:string;pengaju:{nama:string};penerima:{nama:string};penugasanPengaju:{shift:Shift};penugasanPenerima:{shift:Shift}};
type View={actorId:string;guru:boolean;management:boolean;saya:Assignment[];kandidat:Assignment[];history:HistoryItem[]};
const field="w-full rounded-lg border border-gray-300 bg-transparent px-3 py-2 text-sm dark:border-gray-700";
const btn="rounded-lg bg-indigo-600 px-3 py-2 text-sm font-semibold text-white disabled:opacity-50";
const labels:Record<string,string>={JALUR_KEHADIRAN_STAF_TERKUNCI:"Perubahan tanggal untuk role ganda hanya dapat dilakukan sebelum hari penugasan.",AKSES_DITOLAK:"Anda tidak berwenang melakukan tindakan ini.",TUKAR_MASIH_MENUNGGU:"Salah satu penugasan masih memiliki permintaan yang menunggu.",PENUGASAN_SHIFT_BENTROK:"Jadwal tujuan berbenturan dengan penugasan lain.",TUKAR_TUJUAN_MEMILIKI_IZIN:"Salah satu guru memiliki izin pada hari tujuan.",SHIFT_SUDAH_DIBUKA:"Waktu scan salah satu shift telah dibuka.",TUKAR_SHIFT_TERKUNCI:"Shift sudah terkunci atau periode belum dipublikasikan.",TUKAR_SUDAH_SELESAI:"Permintaan telah selesai diproses.",TUKAR_KEHADIRAN_STAF_SUDAH_TERCATAT:"Kehadiran staf pada tanggal terkait sudah tercatat.",KONFLIK_TRANSAKSI_COBA_LAGI:"Data berubah. Muat ulang dan coba lagi."};
function slot(s:Shift){return s.tanggal.slice(0,10).split("-").reverse().join("/")+" · "+s.nama+" ("+s.jamMulai+"–"+s.jamSelesai+")";}
function person(a:Assignment){const sapaan=a.user.guru?.sapaan;return sapaan&&!/^(ustadz|ustadzah)\b/i.test(a.user.nama)?(sapaan==="USTADZAH"?"Ustadzah ":"Ustadz ")+a.user.nama:a.user.nama;}
async function request(method="GET",body?:unknown){const r=await fetch("/api/fakultatif/tukar",{method,cache:"no-store",headers:{"Content-Type":"application/json"},...(body===undefined?{}:{body:JSON.stringify(body)})});const j=await r.json();if(!r.ok||!j.success)throw new Error(labels[j.error]??"Permintaan tidak dapat diproses. Muat ulang data.");return j.data;}
export default function FakultatifSwapPanel(){
  const [open,setOpen]=useState(false),[data,setData]=useState<View|null>(null),[from,setFrom]=useState(""),[to,setTo]=useState(""),[reason,setReason]=useState(""),[busy,setBusy]=useState(false),[error,setError]=useState(""),[notice,setNotice]=useState("");
  const load=useCallback(async()=>{try{setData(await request());}catch(e){setError(e instanceof Error?e.message:"Gagal memuat data.");}},[]);
  useEffect(()=>{if(open)void load();},[open,load]);
  const chosen=data?.saya.find(p=>p.id===from);
  const candidates=data?.kandidat.filter(p=>chosen&&p.shift.periodeId===chosen.shift.periodeId&&p.shift.id!==chosen.shift.id)??[];
  async function mutate(method:string,body:unknown){
    setBusy(true);setError("");setNotice("");
    try{const result=await request(method,body);setNotice(result.status==="KEDALUWARSA"?"Permintaan kedaluwarsa. Tidak ada penugasan yang berubah.":"Permintaan berhasil diproses: "+result.status);if(method==="POST"){setFrom("");setTo("");setReason("");}await load();}
    catch(e){setError(e instanceof Error?e.message:"Permintaan gagal.");}finally{setBusy(false);}
  }
  return <section className="space-y-3 rounded-2xl border border-gray-200 bg-white p-4 dark:border-gray-700 dark:bg-gray-800">
    <button type="button" onClick={()=>setOpen(v=>!v)} aria-expanded={open} className="flex w-full items-center justify-between gap-2 text-left font-semibold">Tukar Shift Fakultatif <span className="text-sm text-indigo-600">{open?"Tutup":"Buka"}</span></button>
    {open&&<>
      <p className="text-sm text-gray-500">Tukar satu penugasan dengan guru lain dalam periode yang sama, sebelum waktu scan dibuka. Jadwal berubah setelah penerima menyetujui.</p>
      <button type="button" disabled={busy} onClick={()=>{setError("");void load();}} className="text-sm font-medium text-indigo-600">Muat ulang</button>
      {error&&<p role="alert" className="text-sm text-red-600">{error}</p>}{notice&&<p role="status" className="text-sm text-emerald-600">{notice}</p>}
      {!data&&!error&&<p className="text-sm text-gray-500">Memuat penugasan...</p>}
      {data?.guru&&<form className="space-y-3" onSubmit={e=>{e.preventDefault();if(chosen&&candidates.some(p=>p.id===to))void mutate("POST",{penugasanPengajuId:from,penugasanPenerimaId:to,alasan:reason});}}>
        <label className="block text-sm">Shift saya<select className={field} required value={from} onChange={e=>{setFrom(e.target.value);setTo("");}}><option value="">Pilih penugasan</option>{data.saya.map(p=><option key={p.id} value={p.id}>{slot(p.shift)}</option>)}</select></label>
        <label className="block text-sm">Tukar dengan<select className={field} required disabled={!chosen} value={to} onChange={e=>setTo(e.target.value)}><option value="">Pilih guru dan shift tujuan</option>{candidates.map(p=><option key={p.id} value={p.id}>{person(p)} · {slot(p.shift)}</option>)}</select></label>
        <label className="block text-sm">Alasan<textarea className={field} required maxLength={500} value={reason} onChange={e=>setReason(e.target.value)}/></label>
        {!data.saya.length&&<p className="text-sm text-gray-500">Belum ada penugasan fakultatif terpublikasi yang bisa ditukar.</p>}
        <button type="submit" className={btn} disabled={busy||!from||!to||!reason.trim()||!candidates.some(p=>p.id===to)}>Ajukan pertukaran</button>
      </form>}
      {data&&<div className="space-y-2 border-t border-gray-200 pt-3 dark:border-gray-700"><h3 className="font-semibold">Permintaan & riwayat fakultatif</h3>
        {!data.history.length&&<p className="text-sm text-gray-500">Belum ada permintaan.</p>}
        {data.history.map(r=><div key={r.id} className="space-y-1 rounded-lg border border-gray-200 p-3 text-sm dark:border-gray-700">
          <div className="flex flex-wrap justify-between gap-2"><strong>{r.pengaju.nama} ↔ {r.penerima.nama}</strong><span>{r.status}</span></div>
          <p>{slot(r.penugasanPengaju.shift)} ↔ {slot(r.penugasanPenerima.shift)}</p>
          {r.alasan&&<p className="text-gray-500">Alasan: {r.alasan}</p>}
          {r.catatanTanggapan&&<p className="text-gray-500">{r.catatanTanggapan}</p>}
          {data.guru&&r.status==="MENUNGGU"&&<div className="flex flex-wrap gap-2 pt-2">
            {data.actorId===r.penerimaId&&<><button type="button" disabled={busy} className={btn} onClick={()=>{if(window.confirm("Setujui pertukaran kedua shift?"))void mutate("PATCH",{id:r.id,aksi:"SETUJUI"});}}>Setujui</button><button type="button" disabled={busy} className="rounded-lg border px-3 py-2" onClick={()=>{if(window.confirm("Tolak permintaan ini?"))void mutate("PATCH",{id:r.id,aksi:"TOLAK"});}}>Tolak</button></>}
            {data.actorId===r.pengajuId&&<button type="button" disabled={busy} className="rounded-lg border px-3 py-2" onClick={()=>{if(window.confirm("Batalkan permintaan ini?"))void mutate("PATCH",{id:r.id,aksi:"BATALKAN"});}}>Batalkan</button>}
          </div>}
        </div>)}
      </div>}
    </>}
  </section>;
}
