import { NextRequest, NextResponse } from "next/server";
import { createHmac, timingSafeEqual } from "crypto";
import { createClient } from "@supabase/supabase-js";
export const runtime="nodejs";
export async function GET(request:NextRequest){const q=request.nextUrl.searchParams;const mode=q.get("hub.mode");const token=q.get("hub.verify_token");const challenge=q.get("hub.challenge");if(mode==="subscribe"&&token&&token===process.env.META_WEBHOOK_VERIFY_TOKEN&&challenge)return new Response(challenge,{status:200});return NextResponse.json({error:"Webhook verification failed"},{status:403});}
export async function POST(request:NextRequest){
 const raw=await request.text();const signature=request.headers.get("x-hub-signature-256")||"";const secret=process.env.META_APP_SECRET;
 if(!secret||!signature.startsWith("sha256="))return NextResponse.json({error:"Invalid signature"},{status:401});
 const expected="sha256="+createHmac("sha256",secret).update(raw).digest("hex");const a=Buffer.from(signature);const b=Buffer.from(expected);if(a.length!==b.length||!timingSafeEqual(a,b))return NextResponse.json({error:"Invalid signature"},{status:401});
 let payload:any;try{payload=JSON.parse(raw)}catch{return NextResponse.json({error:"Invalid JSON"},{status:400})}
 const url=process.env.NEXT_PUBLIC_SUPABASE_URL,key=process.env.WH_SUPABASE_SERVICE_ROLE_KEY;
 if(url&&key){
  const admin=createClient(url,key,{auth:{persistSession:false}});
  for(const entry of payload.entry||[]){
   for(const change of entry.changes||[]){
    const value=change.value||{};const phoneId=value.metadata?.phone_number_id||null;
    const {data:sender}=phoneId?await admin.from("whatsapp_senders").select("id,organization_id").eq("phone_number_id",phoneId).maybeSingle():{data:null};
    await admin.from("webhook_events").insert({organization_id:sender?.organization_id||null,sender_id:sender?.id||null,event_type:String(change.field||"unknown"),payload:value,provider_event_id:value.messages?.[0]?.id||value.statuses?.[0]?.id||null});
    for(const status of value.statuses||[]){
     const mapped=["sent","delivered","read","failed"].includes(status.status)?status.status:"processing";
     await admin.from("message_jobs").update({status:mapped,error_code:status.errors?.[0]?.code?String(status.errors[0].code):null,error_message:status.errors?.[0]?.title||null,updated_at:new Date().toISOString()}).eq("provider_message_id",status.id);
    }
    if(sender&&sender.organization_id){
     for(const message of value.messages||[]){
      const from=String(message.from||"").replace(/\D/g,"");if(!from)continue;
      const name=value.contacts?.[0]?.profile?.name||null;const textBody=String(message.text?.body||"").trim().toLowerCase();
      const optedOut=["stop","unsubscribe","ביטול","הסר"].includes(textBody);
      const contactPayload:any={organization_id:sender.organization_id,phone_number:"+"+from,display_name:name};
      if(optedOut){contactPayload.consent_status="opted_out";contactPayload.consent_source="whatsapp_reply";contactPayload.consent_recorded_at=new Date().toISOString();}
      const {data:contact}=await admin.from("contacts").upsert(contactPayload,{onConflict:"organization_id,phone_number"}).select("id").single();
      if(contact)await admin.from("audit_logs").insert({organization_id:sender.organization_id,action:optedOut?"contact_opted_out":"inbound_whatsapp_message",resource_type:"contact",resource_id:contact.id,details:{message_type:message.type||"unknown"}});
     }
    }
   }
  }
 }
 return NextResponse.json({received:true});
}
