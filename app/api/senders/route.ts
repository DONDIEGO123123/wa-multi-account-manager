import { NextRequest, NextResponse } from "next/server";
import { getRequestContext } from "@/lib/server-auth";

export async function GET(request: NextRequest) {
  const ctx = await getRequestContext(request);
  if ("error" in ctx) return NextResponse.json({ error: ctx.error }, { status: ctx.status });
  const { data, error } = await ctx.admin.from("whatsapp_senders").select("id,display_name,phone_number,phone_number_id,waba_id,connection_status,quality_rating,messaging_limit,last_health_check_at,created_at").eq("organization_id", ctx.organization.id).order("created_at", { ascending: false });
  if (error) return NextResponse.json({ error: "לא ניתן לטעון מספרים" }, { status: 500 });
  return NextResponse.json({ senders: data || [] });
}
