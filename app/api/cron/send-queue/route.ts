import { NextRequest,NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";
import { decryptAccessToken } from "@/lib/server-auth";
export const runtime="nodejs";
export const maxDuration=60;
const GRAPH=process.env.META_GRAPH_VERSION||"v27.0";
export async function GET(request:NextRequest){
 const secret=process.env.CRON_SECRET;const auth=request.headers.get("authorization");
 if(!secret||auth!==`Bearer ${secret}`)return NextResponse.json({error:"Unauthorized"},{status:401});
 const url=process.env.NEXT_PUBLIC_SUPABASE_URL,key=process.env.WH_SUPABASE_SERVICE_ROLE_KEY;
 if(!url||!key)return NextResponse.json({error:"Database not configured"},{status:503});
 const admin=createClient(url,key,{auth:{persistSession:false,autoRefreshToken:false}});
 const {data:jobs,error}=await admin.from("message_jobs").select("id,organization_id,campaign_id,sender_id,contact_id,template_id,attempt_count,contacts(phone_number),whatsapp_senders(phone_number_id),message_templates(name,meta_template_name,language,body)").eq("status","queued").lte("scheduled_at",new Date().toISOString()).order("created_at",{ascending:true}).limit(25);
 if(error)return NextResponse.json({error:"Queue read failed"},{status:500});
 let sent=0,failed=0;
 for(const job of jobs||[]){
  const {data:claimed}=await admin.from("message_jobs").update({status:"processing",updated_at:new Date().toISOString()}).eq("id",job.id).eq("status","queued").select("id").maybeSingle();
  if(!claimed)continue;
  try{
   const sender=Array.isArray(job.whatsapp_senders)?job.whatsapp_senders[0]:job.whatsapp_senders;
   const contact=Array.isArray(job.contacts)?job.contacts[0]:job.contacts;
   const template=Array.isArray(job.message_templates)?job.message_templates[0]:job.message_templates;
   if(!sender?.phone_number_id||!contact?.phone_number||!template?.meta_template_name)throw new Error("Missing sender, contact or approved template");
   const {data:secretRow,error:secretError}=await admin.from("whatsapp_sender_secrets").select("encrypted_access_token,nonce,auth_tag").eq("sender_id",job.sender_id).single();
   if(secretError||!secretRow)throw new Error("Sender token is unavailable");
   const token=decryptAccessToken(secretRow);
   const response=await fetch(`https://graph.facebook.com/${GRAPH}/${encodeURIComponent(sender.phone_number_id)}/messages`,{method:"POST",headers:{Authorization:`Bearer ${token}`,"Content-Type":"application/json"},body:JSON.stringify({messaging_product:"whatsapp",to:contact.phone_number,type:"template",template:{name:template.meta_template_name,language:{code:template.language||"he"}}}),cache:"no-store"});
   const data=await response.json();
   if(!response.ok)throw new Error(data.error?.message||"Meta send failed");
   await admin.from("message_jobs").update({status:"sent",provider_message_id:data.messages?.[0]?.id||null,updated_at:new Date().toISOString(),attempt_count:(job.attempt_count||0)+1}).eq("id",job.id);
   sent++;
  }catch(e:any){await admin.from("message_jobs").update({status:"failed",error_message:String(e.message||"Send failed").slice(0,500),updated_at:new Date().toISOString(),attempt_count:(job.attempt_count||0)+1}).eq("id",job.id);failed++;}
 }
 const {data:running}=await admin.from("campaigns").select("id").eq("status","running");
 for(const campaign of running||[]){const {count}=await admin.from("message_jobs").select("id",{count:"exact",head:true}).eq("campaign_id",campaign.id).in("status",["queued","processing"]);if(count===0)await admin.from("campaigns").update({status:"completed"}).eq("id",campaign.id);}
 return NextResponse.json({processed:(jobs||[]).length,sent,failed});
}
