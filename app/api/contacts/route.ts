import { NextRequest, NextResponse } from "next/server";
import { getRequestContext } from "@/lib/server-auth";
export async function GET(request: NextRequest) {
 const ctx=await getRequestContext(request); if("error" in ctx) return NextResponse.json({error:ctx.error},{status:ctx.status});
 const {data,error}=await ctx.admin.from("contacts").select("id,phone_number,display_name,consent_status,consent_source,created_at").eq("organization_id",ctx.organization.id).order("created_at",{ascending:false}).limit(1000);
 if(error) return NextResponse.json({error:"לא ניתן לטעון אנשי קשר"},{status:500}); return NextResponse.json({contacts:data||[]});
}
export async function POST(request:NextRequest) {
 const ctx=await getRequestContext(request); if("error" in ctx) return NextResponse.json({error:ctx.error},{status:ctx.status});
 const body=await request.json().catch(()=>({})); const phone=String(body.phone_number||"").replace(/[\s()-]/g,"");
 if(!/^\+[1-9]\d{7,14}$/.test(phone)) return NextResponse.json({error:"יש להזין מספר בינלאומי בפורמט ‎+972..."},{status:400});
 const consent=body.consent_status==="opted_in"?"opted_in":"unknown";
 const {data,error}=await ctx.admin.from("contacts").upsert({organization_id:ctx.organization.id,phone_number:phone,display_name:String(body.display_name||"").slice(0,120)||null,consent_status:consent,consent_source:consent==="opted_in"?"manual_confirmation":null,consent_recorded_at:consent==="opted_in"?new Date().toISOString():null},{onConflict:"organization_id,phone_number"}).select("id,phone_number,display_name,consent_status").single();
 if(error) return NextResponse.json({error:"שמירת איש הקשר נכשלה. בדוק אם קיים אינדקס ייחודי לארגון ולמספר."},{status:500});
 return NextResponse.json({contact:data});
}
