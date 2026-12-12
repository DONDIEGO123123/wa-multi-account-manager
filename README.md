# WA Multi Account Manager

Starter foundation for a private WhatsApp Business account management dashboard.

## Stack
- Next.js 14 / React 18 / TypeScript
- Supabase Auth and database client
- Vercel deployment

## Environment
Copy the keys from your Supabase and Meta dashboards into Vercel Environment Variables. Never commit secrets or service-role tokens.

Required for login: `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY`.

## Current scope
This initial commit provides the application shell, authentication entry point, and health endpoint. Meta Embedded Signup, phone verification, campaign execution, WhatsApp messaging, webhook processing, and production authorization hardening are not yet implemented. Do not use it to send messages until those features and Meta permissions are implemented and tested.
