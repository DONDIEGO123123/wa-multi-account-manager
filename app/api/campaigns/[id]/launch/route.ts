import { NextRequest, NextResponse } from "next/server";
import { getRequestContext } from "@/lib/server-auth";
export const runtime="nodejs";
export async function POST(request:NextRequest, context:{params:{id:string}}){
 const c=await getRequestContext(request);if("error" in c)return NextResponse.json({error:c.error},{status:c.status});
 const {data:campaign,error:campaignError}=await c.admin.from("campaigns").select("id,name,status,sender_id,template_id").eq("id",context.params.id).eq("organization_id",c.organization.id).single();
 if(campaignError||!campaign)return NextResponse.json({error:"הקמפיין לא נמצא"},{status:404});
 if(campaign.status!=="draft")return NextResponse.json({error:"ניתן להפעיל רק קמפיין שנמצא בטיוטה."},{status:409});
 const {data:claimed}=await c.admin.from("campaigns").update({status:"running"}).eq("id",campaign.id).eq("organization_id",c.organization.id).eq("status","draft").select("id").maybeSingle();
 if(!claimed)return NextResponse.json({error:"הקמפיין כבר הופעל או עודכן."},{status:409});
 if(!campaign.sender_id||!campaign.template_id)return NextResponse.json({error:"יש לבחור מספר שולח ותבנית לפני הפעלת הקמפיין."},{status:400});
 const [{data:sender},{data:template},{data:contacts}] = await Promise.all([
  c.admin.from("whatsapp_senders").select("id,connection_status").eq("id",campaign.sender_id).eq("organization_id",c.organization.id).single(),
  c.admin.from("message_templates").select("id,meta_template_name,approval_status,language,body").eq("id",campaign.template_id).eq("organization_id",c.organization.id).single(),
  c.admin.from("contacts").select("id").eq("organization_id",c.organization.id).eq("consent_status","opted_in").limit(5000)
 ]);
 if(!sender||sender.connection_status!=="connected")return NextResponse.json({error:"מספר השולח אינו מחובר."},{status:400});
 if(!template||template.approval_status!=="approved"||!template.meta_template_name)return NextResponse.json({error:"אפשר לשלוח רק תבנית שאושרה ב־Meta וסונכרנה למערכת."},{status:400});
 if(/\{\{\s*\d+\s*\}\}/.test(template.body||""))return NextResponse.json({error:"תבניות עם משתנים עדיין אינן נתמכות בשליחה אוטומטית."},{status:400});
 if(!contacts?.length)return NextResponse.json({error:"לא נמצאו אנשי קשר עם הסכמה מפורשת לקבלת הודעות."},{status:400});
 const jobs=contacts.map((contact:any)=>({organization_id:c.organization.id,campaign_id:campaign.id,sender_id:sender.id,contact_id:contact.id,template_id:template.id,status:"queued",scheduled_at:new Date().toISOString()}));
 const {error:insertError}=await c.admin.from("message_jobs").insert(jobs);
 if(insertError){await c.admin.from("campaigns").update({status:"draft"}).eq("id",campaign.id);return NextResponse.json({error:"לא ניתן ליצור תור הודעות."},{status:500});}
 await c.admin.from("audit_logs").insert({organization_id:c.organization.id,actor_user_id:c.user.id,action:"campaign_queued",resource_type:"campaign",resource_id:campaign.id,details:{recipient_count:jobs.length}});
 return NextResponse.json({ok:true,queued:jobs.length,message:"הקמפיין נכנס לתור. השליחה תתבצע במנות דרך משימת הרקע."});
}
