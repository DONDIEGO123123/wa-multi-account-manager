import { NextRequest,NextResponse } from "next/server";
import { getRequestContext,decryptAccessToken } from "@/lib/server-auth";
export const runtime="nodejs";
const GRAPH=process.env.META_GRAPH_VERSION||"v27.0";
export async function POST(request:NextRequest){
 const c=await getRequestContext(request);if("error" in c)return NextResponse.json({error:c.error},{status:c.status});
 const b=await request.json().catch(()=>({}));const senderId=String(b.sender_id||"");
 const {data:sender}=await c.admin.from("whatsapp_senders").select("id,waba_id").eq("id",senderId).eq("organization_id",c.organization.id).single();
 if(!sender)return NextResponse.json({error:"המספר לא נמצא בארגון."},{status:404});
 const {data:secret}=await c.admin.from("whatsapp_sender_secrets").select("encrypted_access_token,nonce,auth_tag").eq("sender_id",sender.id).single();
 if(!secret)return NextResponse.json({error:"מפתח Meta לא נמצא."},{status:400});
 try{
  const token=decryptAccessToken(secret);const response=await fetch(`https://graph.facebook.com/${GRAPH}/${encodeURIComponent(sender.waba_id)}/message_templates?fields=id,name,status,category,language,components&limit=100`,{headers:{Authorization:`Bearer ${token}`},cache:"no-store"});
  const data=await response.json();if(!response.ok)return NextResponse.json({error:data.error?.message||"סנכרון התבניות מ־Meta נכשל."},{status:400});
  let synced=0;
  for(const t of data.data||[]){
   const body=(t.components||[]).find((x:any)=>x.type==="BODY")?.text||"";
   const status=t.status==="APPROVED"?"approved":t.status==="REJECTED"?"rejected":"pending";
   const {error}=await c.admin.from("message_templates").upsert({organization_id:c.organization.id,name:String(t.name).slice(0,512),meta_template_name:t.name,body,category:["UTILITY","MARKETING","AUTHENTICATION"].includes(t.category)?t.category:"UTILITY",language:t.language||"he",approval_status:status},{onConflict:"organization_id,name"});
   if(!error)synced++;
  }
  return NextResponse.json({ok:true,synced});
 }catch{return NextResponse.json({error:"שגיאה בסנכרון תבניות."},{status:500});}
}
