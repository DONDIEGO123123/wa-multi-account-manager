import { NextRequest, NextResponse } from "next/server";
import { getRequestContext } from "@/lib/server-auth";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const WAHA_URL = process.env.WAHA_BASE_URL?.replace(/\/$/, "");
const WAHA_KEY = process.env.WAHA_API_KEY;

export async function POST(request: NextRequest) {
  const ctx = await getRequestContext(request);
  if ("error" in ctx) return NextResponse.json({ error: ctx.error }, { status: ctx.status });
  if (!WAHA_URL || !WAHA_KEY) {
    return NextResponse.json({ error: "חיבור WAHA חסר בהגדרות השרת." }, { status: 503 });
  }

  const body = await request.json().catch(() => ({}));
  const phoneNumber = String(body.phoneNumber || "").replace(/\D/g, "");
  if (!/^\d{8,15}$/.test(phoneNumber)) {
    return NextResponse.json({ error: "יש להזין מספר בינלאומי כולל קידומת מדינה, ללא + או רווחים." }, { status: 400 });
  }

  const headers = { "X-Api-Key": WAHA_KEY, "Content-Type": "application/json" };
  try {
    const sessionsResponse = await fetch(`${WAHA_URL}/api/sessions`, { headers, cache: "no-store" });
    if (!sessionsResponse.ok) {
      return NextResponse.json({ error: "לא ניתן לבדוק את מצב שרת WhatsApp." }, { status: 502 });
    }
    const sessions = await sessionsResponse.json();
    const current = Array.isArray(sessions) ? sessions.find((s: any) => s.name === "default") : null;

    if (!current) {
      const createResponse = await fetch(`${WAHA_URL}/api/sessions`, {
        method: "POST", headers, body: JSON.stringify({ name: "default", engine: "GOWS" }), cache: "no-store"
      });
      if (!createResponse.ok && createResponse.status !== 422) {
        const detail = await createResponse.text();
        return NextResponse.json({ error: "לא ניתן ליצור סשן WhatsApp בשרת.", detail: detail.slice(0, 300) }, { status: 502 });
      }
    }

    if (!current || current.status === "STOPPED" || current.status === "FAILED") {
      const startResponse = await fetch(`${WAHA_URL}/api/sessions/default/start`, {
        method: "POST", headers, cache: "no-store"
      });
      if (!startResponse.ok && startResponse.status !== 422) {
        const detail = await startResponse.text();
        return NextResponse.json({ error: "לא ניתן להפעיל את סשן WhatsApp בשרת.", detail: detail.slice(0, 300) }, { status: 502 });
      }
    }

    const codeResponse = await fetch(`${WAHA_URL}/api/default/auth/request-code`, {
      method: "POST", headers, body: JSON.stringify({ phoneNumber }), cache: "no-store"
    });
    const result = await codeResponse.json().catch(() => ({}));
    if (!codeResponse.ok) {
      return NextResponse.json({ error: result.message || result.error || "שרת WhatsApp לא הצליח להפיק קוד צימוד.", detail: result }, { status: codeResponse.status >= 500 ? 502 : 400 });
    }
    await ctx.admin.from("audit_logs").insert({
      organization_id: ctx.organization.id, actor_user_id: ctx.user.id,
      action: "waha_pairing_code_requested", resource_type: "whatsapp_session",
      details: { phone_number: phoneNumber, session: "default" }
    });
    return NextResponse.json({ ok: true, code: result.code || result.pairingCode || null, message: result.code ? "הזן את הקוד ב-WhatsApp בטלפון." : "הבקשה התקבלה. בדוק את התשובה להצגת קוד הצימוד." });
  } catch {
    return NextResponse.json({ error: "לא ניתן להגיע לשרת WAHA. בדוק שהשרת פעיל ושהמפתחות הוגדרו נכון." }, { status: 502 });
  }
}
