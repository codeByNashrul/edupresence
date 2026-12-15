import { NextResponse } from "next/server";
import { runFakultatifMonitoring } from "@/lib/fakultatif/monitoring";

export const dynamic="force-dynamic";
export const revalidate=0;
export const maxDuration=60;
export async function GET(req:Request){
  const headers={"Cache-Control":"no-store"};
  const secret=process.env.CRON_SECRET?.trim();
  if(!secret||req.headers.get("authorization")!==`Bearer ${secret}`)return NextResponse.json({error:"Unauthorized"},{status:401,headers});
  const params=new URL(req.url).searchParams;
  if([...params.keys()].some(key=>key!=="dryRun")||(params.has("dryRun")&&params.get("dryRun")!=="1"))return NextResponse.json({error:"Parameter tidak valid"},{status:400,headers});
  try{
    const result=await runFakultatifMonitoring(new Date(),params.get("dryRun")==="1");
    const failed=result.results.some(r=> "action" in r && (r.action==="ERROR"||r.action==="UNKNOWN"));
    return NextResponse.json({ok:!failed,...result},{status:failed?503:200,headers});
  }catch(error){
    console.error("CRON_FAKULTATIF_ERROR",error instanceof Error?error.name:"UNKNOWN");
    return NextResponse.json({error:"Monitoring fakultatif gagal"},{status:500,headers});
  }
}
