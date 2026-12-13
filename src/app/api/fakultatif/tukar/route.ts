import { NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { apiSuccess,noStoreHeaders } from "@/lib/fakultatif/api";
import { bacaJson,mapApiError,wajibId } from "@/lib/fakultatif/api-rules";
import { FakultatifError } from "@/lib/fakultatif/periode-rules";
import { ajukanTukarShift,daftarTukarShift,tanggapiTukarShift } from "@/lib/fakultatif/swap-management";

export const dynamic="force-dynamic";
async function handle(fn:(id:string)=>Promise<Response>){
  try {
    const session=await auth();
    if(!session?.user?.id) throw new FakultatifError("UNAUTHORIZED",401);
    return await fn(session.user.id);
  }catch(error){
    const mapped=mapApiError(error);
    if(mapped.status>=500) console.error("FAKULTATIF_SWAP_ERROR",error instanceof Error?error.name:"UNKNOWN");
    return NextResponse.json({success:false,error:mapped.code},{status:mapped.status,headers:noStoreHeaders});
  }
}
export async function GET(){return handle(async id=>apiSuccess(await daftarTukarShift(id)));}
export async function POST(req:Request){return handle(async id=>apiSuccess(await ajukanTukarShift(id,await bacaJson(req)),201));}
export async function PATCH(req:Request){return handle(async id=>{const body=await bacaJson(req);return apiSuccess(await tanggapiTukarShift(id,wajibId(body.id),body));});}
