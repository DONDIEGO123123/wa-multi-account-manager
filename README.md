# WA Multi Account Manager

Hebrew RTL dashboard for managing WhatsApp Business Cloud API assets.

## Implemented in this repository
- Supabase email/password login (no public registration UI).
- Organization-scoped sender, contact, template and campaign data access.
- Meta WhatsApp Embedded Signup v4 launch flow (Facebook Login for Business SDK).
- Server-side exchange of the one-time Embedded Signup code, phone registration, WABA webhook subscription and encrypted storage of business tokens.
- Meta webhook signature verification and event capture.
- Contacts with explicit opt-in status, template drafts and campaign drafts.
- Campaign queue with one-minute Vercel Cron worker, opt-in-only recipient selection, approved-template-only sends, and basic delivery status reconciliation from webhooks.

## Required runtime configuration
Existing Supabase settings: `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY`, and server-only `WH_SUPABASE_SERVICE_ROLE_KEY`.

Meta settings required to connect numbers:
- `NEXT_PUBLIC_META_APP_ID` — Meta app ID.
- `NEXT_PUBLIC_META_CONFIG_ID` — Facebook Login for Business configuration ID for Embedded Signup v4.
- `META_APP_ID` and `META_APP_SECRET` — server-side Meta app credentials. Never expose the secret with a NEXT_PUBLIC_ prefix.
- `META_WEBHOOK_VERIFY_TOKEN` — a random verification string configured identically in Meta's webhook settings.
- `META_GRAPH_VERSION` — currently defaults to v27.0.

Token encryption uses optional `WH_TOKEN_ENCRYPTION_KEY` (base64-encoded 32-byte key); when omitted, a derived key uses the server-only Supabase service-role credential. The encrypted token table is service-role-only and is not exposed to authenticated users.

## Meta setup prerequisites
The Meta app must have Facebook Login for Business configured for WhatsApp Embedded Signup v4, the production HTTPS domain allow-listed, the required WhatsApp permissions approved for the intended use, and the business/provider onboarding prerequisites completed. The Meta webhook callback URL is `https://YOUR_DOMAIN/api/webhooks/meta`, with the `account_update`, `messages`, and relevant status fields subscribed as appropriate.

Meta controls app review, Advanced Access, Tech Provider/Solution Partner eligibility, business verification, and messaging billing. The app cannot bypass those approvals. Standard Cloud API registration requires a six-digit two-step verification PIN for each number. Numbers already on the WhatsApp Business app may require the separate coexistence onboarding flow.

## Important operational limits
- Campaign launch creates queued jobs for contacts with recorded opt-in. The worker sends approved Meta templates in batches of 25 per minute. Keep the first live campaign small and monitor delivery before scaling.
- Template drafts are not automatically approved by Meta. Business-initiated messages must use Meta-approved templates and contacts with recorded opt-in.
- Webhook events are captured; sent/delivered/read/failed statuses are reconciled and inbound STOP/unsubscribe replies mark contacts opted out. A full two-way inbox is still pending.
- Do not use for production bulk messaging until send queues, rate limits, opt-out handling, delivery reconciliation, monitoring and end-to-end tests are complete.

## Security
Never commit secrets. Service-role credentials and Meta App Secret are server-only. Customer business tokens are encrypted at rest and must never be returned to the browser. Rotate any credential that has been pasted into chat or committed to Git history.
