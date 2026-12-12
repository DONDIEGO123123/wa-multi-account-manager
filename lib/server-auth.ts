import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import type { NextRequest } from "next/server";

export async function getRequestContext(request: NextRequest) {
  const authorization = request.headers.get("authorization") || "";
  const token = authorization.startsWith("Bearer ") ? authorization.slice(7) : "";
  if (!token) return { error: "נדרשת התחברות", status: 401 as const };
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const anon = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  const service = process.env.WH_SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !anon || !service) return { error: "הגדרות Supabase חסרות בשרת", status: 503 as const };
  const authClient = createClient(url, anon, { auth: { persistSession: false, autoRefreshToken: false } });
  const { data: { user }, error } = await authClient.auth.getUser(token);
  if (error || !user) return { error: "ההתחברות פגה. יש להתחבר מחדש.", status: 401 as const };
  const admin = createClient(url, service, { auth: { persistSession: false, autoRefreshToken: false } });
  let { data: org } = await admin.from("organizations").select("id,name").eq("owner_user_id", user.id).limit(1).maybeSingle();
  if (!org) {
    const { data, error: insertError } = await admin.from("organizations").insert({ owner_user_id: user.id, name: "הארגון שלי" }).select("id,name").single();
    if (insertError || !data) return { error: "לא ניתן ליצור ארגון במערכת", status: 500 as const };
    org = data;
  }
  return { user, admin, organization: org };
}

export function encryptAccessToken(token: string) {
  const key = process.env.WH_TOKEN_ENCRYPTION_KEY;
  const serviceKey = process.env.WH_SUPABASE_SERVICE_ROLE_KEY;
  if (!key && !serviceKey) throw new Error("Server encryption key is not configured");
  const raw = key ? Buffer.from(key, "base64") : require("crypto").createHmac("sha256", serviceKey).update("wa-multi-account-manager/token-encryption/v1").digest();
  if (raw.length !== 32) throw new Error("WH_TOKEN_ENCRYPTION_KEY must be base64-encoded 32 bytes");
  const { randomBytes, createCipheriv } = require("crypto");
  const nonce = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", raw, nonce);
  const encrypted = Buffer.concat([cipher.update(token, "utf8"), cipher.final()]);
  return { encrypted_access_token: encrypted.toString("base64"), nonce: nonce.toString("base64"), auth_tag: cipher.getAuthTag().toString("base64") };
}

export function decryptAccessToken(row: { encrypted_access_token: string; nonce: string; auth_tag: string }) {
  const key = process.env.WH_TOKEN_ENCRYPTION_KEY;
  const serviceKey = process.env.WH_SUPABASE_SERVICE_ROLE_KEY;
  if (!key && !serviceKey) throw new Error("Server encryption key is not configured");
  const raw = key ? Buffer.from(key, "base64") : require("crypto").createHmac("sha256", serviceKey).update("wa-multi-account-manager/token-encryption/v1").digest();
  if (raw.length !== 32) throw new Error("WH_TOKEN_ENCRYPTION_KEY must be base64-encoded 32 bytes");
  const { createDecipheriv } = require("crypto");
  const decipher = createDecipheriv("aes-256-gcm", raw, Buffer.from(row.nonce, "base64"));
  decipher.setAuthTag(Buffer.from(row.auth_tag, "base64"));
  return Buffer.concat([decipher.update(Buffer.from(row.encrypted_access_token, "base64")), decipher.final()]).toString("utf8");
}
