import { statusTargetShift } from "./attendance-rules";

export type ReminderStatus = "HADIR" | "IZIN" | "SAKIT" | "BELUM" | "ALPHA";
export type ReminderRow = {nama:string;status:ReminderStatus};
export function reminderStatus(existing:string|null,izin:string|null,jam:string,tutup:string):ReminderStatus {
  const status=statusTargetShift(existing,izin,jam,tutup);
  if(status==="TERLAMBAT") return "HADIR";
  if(status==="HADIR"||status==="IZIN"||status==="SAKIT"||status==="ALPHA"||status==="BELUM") return status;
  throw new Error("STATUS_FAKULTATIF_TIDAK_VALID");
}
export function namaPendamping(nama:string,sapaan:string|null|undefined){
  const name=nama.trim();
  if(/^(ustadzah|ustadz)\b/i.test(name)) return name;
  return sapaan==="USTADZ"?"Ustadz "+name:sapaan==="USTADZAH"?"Ustadzah "+name:name;
}
export function isDue(jam:string,monitoring:string){
  const minutes=(v:string)=>Number(v.slice(0,2))*60+Number(v.slice(3,5));
  const delta=minutes(jam)-minutes(monitoring);
  return delta>=0&&delta<5;
}
export function formatReminder(input:{periode:string;tanggal:string;shift:string;mulai:string;selesai:string;jam:string;rows:ReminderRow[]}){
  const hari=new Intl.DateTimeFormat("id-ID",{weekday:"long",day:"numeric",month:"long",year:"numeric",timeZone:"Asia/Jakarta"}).format(new Date(input.tanggal+"T12:00:00+07:00"));
  const groups=[["HADIR","✅ *Sudah hadir*"],["IZIN","📝 *Izin*"],["SAKIT","🤒 *Sakit*"],["BELUM","⚠️ *Belum melakukan absensi*"],["ALPHA","❌ *Tidak hadir*"]] as const;
  const lines=["📋 *MONITORING EFEKTIF FAKULTATIF*",input.periode,hari,"",input.shift+" | "+input.mulai+"–"+input.selesai+" WIB","Update "+input.jam+" WIB",""];
  for(const [status,title] of groups){
    const people=input.rows.filter(r=>r.status===status);
    if(!people.length)continue;
    lines.push(title+" ("+people.length+")",...people.map((r,i)=>(i+1)+". "+r.nama),"");
  }
  if(input.rows.some(r=>r.status==="BELUM"))lines.push("Mohon pendamping yang belum melakukan absensi untuk segera scan QR Absen Berangkat sesuai rentang shift.","");
  lines.push("_Data otomatis dari EduPresence._");
  return lines.join("\n");
}
