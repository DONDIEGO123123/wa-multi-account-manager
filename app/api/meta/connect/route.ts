import { NextRequest, NextResponse } from "next/server";
import { encryptAccessToken, getRequestContext } from "@/lib/server-auth";

export const runtime = "nodejs";
const GRAPH = process.env.META_GRAPH_VERSION || "v27.0";

export async function POST(request: NextRequest) {
  const ctx = await getRequestContext(request);
  if ("error" in ctx) return NextResponse.json({ error: ctx.error }, { status: ctx.status });
  const appId = process.env.META_APP_ID;
  const appSecret = process.env.META_APP_SECRET;
  if (!appId || !appSecret || !process.env.WH_SUPABASE_SERVICE_ROLE_KEY) {
    return NextResponse.json({ error: "חיבור Meta עדיין לא הוגדר בשרת. חסרים App ID, App Secret ומפתח הצפנה." }, { status: 503 });
  }
  const body = await request.json().catch(() => ({}));
  const code = String(body.code || "");
  const wabaId = String(body.wabaId || "");
  const phoneNumberId = String(body.phoneNumberId || "");
  const pin = String(body.pin || "");
  const displayName = String(body.displayName || "");
  if (!code || !wabaId || !phoneNumberId || !/^\d{6}$/.test(pin)) {
    return NextResponse.json({ error: "נתוני החיבור חסרים. נדרש קוד Meta, מזהי חשבון ומספר, וקוד PIN בן 6 ספרות." }, { status: 400 });
  }
  try {
    const exchangeUrl = new URL(`https://graph.facebook.com/${GRAPH}/oauth/access_token`);
    exchangeUrl.searchParams.set("client_id", appId);
    exchangeUrl.searchParams.set("client_secret", appSecret);
    exchangeUrl.searchParams.set("code", code);
    const exchangeResponse = await fetch(exchangeUrl, { cache: "no-store" });
    const exchange = await exchangeResponse.json();
    if (!exchangeResponse.ok || !exchange.access_token) {
      return NextResponse.json({ error: exchange.error?.message || "Meta לא אישרה החלפת קוד. נסה להתחבר מחדש." }, { status: 400 });
    }
    const token = String(exchange.access_token);
    const registerResponse = await fetch(`https://graph.facebook.com/${GRAPH}/${encodeURIComponent(phoneNumberId)}/register`, {
      method: "POST", headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
      body: JSON.stringify({ messaging_product: "whatsapp", pin })
    });
    const registerData = await registerResponse.json();
    if (!registerResponse.ok) {
      return NextResponse.json({ error: registerData.error?.message || "Meta לא הצליחה לרשום את המספר ל־Cloud API." }, { status: 400 });
    }
    const detailsResponse = await fetch(`https://graph.facebook.com/${GRAPH}/${encodeURIComponent(phoneNumberId)}?fields=display_phone_number,verified_name,quality_rating`, { headers: { Authorization: `Bearer ${token}` }, cache: "no-store" });
    const details = await detailsResponse.json();
    if (!detailsResponse.ok) return NextResponse.json({ error: details.error?.message || "לא ניתן לקרוא את פרטי המספר מ־Meta." }, { status: 400 });
    const subscribeResponse = await fetch(`https://graph.facebook.com/${GRAPH}/${encodeURIComponent(wabaId)}/subscribed_apps`, { method: "POST", headers: { Authorization: `Bearer ${token}` } });
    if (!subscribeResponse.ok) { const subscriptionError = await subscribeResponse.json(); return NextResponse.json({ error: subscriptionError.error?.message || "לא ניתן להפעיל Webhooks לחשבון WhatsApp." }, { status: 400 }); }
    const { data: sender, error: senderError } = await ctx.admin.from("whatsapp_senders").upsert({
      organization_id: ctx.organization.id, display_name: displayName || details.verified_name || details.display_phone_number || "WhatsApp",
      phone_number: details.display_phone_number || "", phone_number_id: phoneNumberId, waba_id: wabaId,
      connection_status: "connected", quality_rating: details.quality_rating || null, last_health_check_at: new Date().toISOString()
    }, { onConflict: "phone_number_id" }).select("id,display_name,phone_number,phone_number_id,waba_id,connection_status,quality_rating").single();
    if (senderError || !sender) return NextResponse.json({ error: "Meta התחברה, אך שמירת המספר במסד הנתונים נכשלה." }, { status: 500 });
    const encrypted = encryptAccessToken(token);
    const { error: secretError } = await ctx.admin.from("whatsapp_sender_secrets").upsert({ sender_id: sender.id, ...encrypted, key_version: 1 }, { onConflict: "sender_id" });
    if (secretError) return NextResponse.json({ error: "המספר נרשם אך שמירת המפתח המוצפן נכשלה. פנה לתמיכה לפני שליחה." }, { status: 500 });
    await ctx.admin.from("audit_logs").insert({ organization_id: ctx.organization.id, actor_user_id: ctx.user.id, action: "whatsapp_sender_connected", resource_type: "whatsapp_sender", resource_id: sender.id, details: { phone_number_id: phoneNumberId, waba_id: wabaId } });
    return NextResponse.json({ ok: true, sender });
  } catch {
    return NextResponse.json({ error: "שגיאה פנימית בתהליך החיבור ל־Meta." }, { status: 500 });
  }
}
