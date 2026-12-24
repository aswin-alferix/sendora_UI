# Delivery status tracking (bounced / failed emails)

**For:** sendors_API (NestJS)
**From:** Sendora UI
**Status:** UI is done and waiting on these API changes. It works with today's API and starts showing the new states automatically once this ships.

---

## 1. The problem

When a user sends an email, Sendora says **"Email sent"**, and the Sent list shows **Sent**, but that only means the mail provider (Resend / SendGrid) **accepted** the request. Whether it actually reached the inbox is decided minutes later by the recipient's mail server, and Sendora never finds out.

So these cases show up as "Sent" today:

| What really happened | Example |
|---|---|
| Hard bounce | Mailbox doesn't exist, domain has no mail server |
| Blocked / rejected | Recipient's server refused it (spam filter, policy) |
| Dropped by the provider | Address is on the provider's suppression list |
| Failed at send time | Scheduled email fails when its time comes (quota, domain not verified) |
| Marked as spam | Delivered, but the recipient reported it |
| Delayed | Temporary problem, provider still retrying |

Only errors returned **synchronously** by the provider API are caught today (`send.service.ts` → `status: 'failed'`).

### What the code does today

- `src/emails/send.service.ts`: sends, then writes one `Email` row per provider call (one per recipient in send-separately mode) with `status` = `sent` | `scheduled` | `failed`.
- `src/emails/email.schema.ts`: `providerMessageId` is stored for **Resend** (`data.id`). The schema already has `error`.
- `src/mail/mail-sender.service.ts` → SendGrid: returns `{ ok: true, status: 202 }` **without an id**. The `X-Message-Id` response header is dropped, so SendGrid emails can't be matched to later events at all.
- Microsoft 365 (Graph) `sendMail` returns 202 with no id and has no delivery events.

---

## 2. Goal

1. Receive the provider's delivery events (webhooks) and update the email's status: delivered, delayed, bounced, failed, marked as spam.
2. Store the **reason** (bounce message, drop reason) so the UI can show *why*.
3. For emails sent to several people at once, keep a **per-recipient** result where the provider tells us which address failed.
4. Keep a short **timeline** of events per email.

**Phase 1 (this doc):** Resend and SendGrid.
**Phase 2 (later, see §10):** Microsoft 365, auto-flagging bounced contacts.

---

## 3. Status model

`EMAIL_STATUSES` grows from 3 to 7 values. The UI already understands all of them (`sendora_UI/src/lib/email-status.ts`).

| status | Meaning | UI label | Counted as |
|---|---|---|---|
| `scheduled` | Waiting for its send time | Scheduled | Scheduled |
| `sent` | Accepted by provider, no delivery result yet | Sent | Sent |
| `delayed` | Temporary failure, provider retrying | Delayed | Sent |
| `delivered` | Recipient's server accepted it | Delivered | Sent |
| `complained` | Delivered, recipient marked it spam | Marked spam | Sent |
| `bounced` | Recipient's server rejected it permanently | Bounced | **Failed** |
| `failed` | Couldn't be sent (API error, dropped, suppressed, quota) | Failed | **Failed** |

### Precedence (events arrive out of order)

Providers don't guarantee event order (a bounce can arrive after "delivered"). Only move **forward** in this ranking:

```
scheduled (0) < sent (1) < delayed (2) < delivered (3) < complained (4) < bounced (5) = failed (5)
```

```ts
const RANK: Record<EmailStatus, number> = {
  scheduled: 0, sent: 1, delayed: 2, delivered: 3, complained: 4, bounced: 5, failed: 5,
};
const next = RANK[incoming] > RANK[current] ? incoming : current;
```

Every event still goes into the timeline, even if it doesn't change the status.

When an email has several recipients, the **email's** status is the **worst** recipient status (highest rank). The detail page shows each recipient separately.

---

## 4. Data model changes

### 4.1 `Email` (`src/emails/email.schema.ts`)

```ts
export const EMAIL_STATUSES = [
  'scheduled', 'sent', 'delayed', 'delivered', 'complained', 'bounced', 'failed',
] as const;

// new fields
@Prop() statusUpdatedAt?: Date;

/** Machine-readable failure kind, e.g. 'hard_bounce', 'blocked', 'dropped', 'suppressed', 'quota'. */
@Prop() errorType?: string;
// `error` (existing) = human-readable reason shown in the UI

/** One entry per address in to/cc/bcc. Only filled when the email had 2+ recipients. */
@Prop({ type: [{ _id: false, email: String, status: String, error: String, updatedAt: Date }], default: undefined })
recipients?: { email: string; status: EmailStatus; error?: string; updatedAt?: Date }[];

/** Delivery timeline, oldest first. Cap at 30 entries. */
@Prop({ type: [{ _id: false, type: String, at: Date, recipient: String, detail: String }], default: undefined })
events?: { type: string; at: Date; recipient?: string; detail?: string }[];

/** Provider event ids already applied (Resend svix-id / SendGrid sg_event_id), for de-duplication. Cap at 50. */
@Prop({ type: [String], default: undefined, select: false })
processedEventIds?: string[];

/** Last time the reconcile job checked this email with the provider (§8). */
@Prop() lastSyncedAt?: Date;
```

New index for webhook lookups:

```ts
EmailSchema.index({ provider: 1, providerMessageId: 1 });
```

### 4.2 `MailCredentials` (`src/emails/mail-credentials.schema.ts`)

Per user and provider, because every user brings **their own** Resend / SendGrid account:

```ts
@Prop() resendWebhookId?: string;
@Prop() resendWebhookSecretEnc?: string;   // signing secret (whsec_...), encrypted with TokenCipherService
@Prop() resendWebhookToken?: string;       // random URL token, see §6

@Prop() sendgridWebhookId?: string;
@Prop() sendgridWebhookPublicKey?: string; // public key (not secret), used to verify signatures
@Prop() sendgridWebhookToken?: string;

@Prop() resendTrackingError?: string;      // last reason registration failed (shown in Settings)
@Prop() sendgridTrackingError?: string;
```

Index `resendWebhookToken` and `sendgridWebhookToken` (unique, sparse).

---

## 5. Changes to the send path

File: `src/emails/send.service.ts` and `src/mail/mail-sender.service.ts`.

1. **Create the log id before sending.** Generate `const logId = newId()` before calling the provider and pass it to `emails.log({ id: logId, ... })`. The provider gets that id as a tag, so every event can be matched even if message-id lookup fails.
2. **Resend:** add a tag to the payload:
   ```ts
   tags: [{ name: 'sendora_email_id', value: logId }]
   ```
   (Tag values allow only ASCII letters, numbers, `_` and `-`, so check `newId()` output fits.)
3. **SendGrid:**
   - Read the message id from the `X-Message-Id` response header on 202 and return it as `id`. This is a bug fix: today it is lost.
   - Add `custom_args: { sendora_email_id: logId }` to the personalization. SendGrid echoes custom args as top-level keys on every event.
4. **Recipients:** when `to + cc + bcc` has 2+ addresses, write `recipients = all.map(email => ({ email, status: <same as email status> }))`.
5. Set `statusUpdatedAt` on every write.

Nothing else in the send flow changes. The 200 / 207 / 502 responses stay the same.

---

## 6. Registering the webhook automatically

Users shouldn't have to copy webhook URLs into Resend/SendGrid by hand. Do it when they save their API key (`POST /api/mail/credentials`) and undo it when they remove it.

### 6.1 Endpoint URL

```
{WEBHOOK_BASE_URL}/api/webhooks/resend/{resendWebhookToken}
{WEBHOOK_BASE_URL}/api/webhooks/sendgrid/{sendgridWebhookToken}
```

- `WEBHOOK_BASE_URL`: **new env var**, the public HTTPS URL of the API (e.g. `https://api.sendora.example.com`). Add it to `env.validation.ts` as optional. If it is empty (local dev), **skip registration** and log one info line. Resend emails are then still updated by the reconcile job (§8).
- The token is `crypto.randomBytes(24).toString('base64url')`, created once per user and provider. It tells us **which user's** secret to verify with. Never put the userId in the URL.

### 6.2 Resend

On save:

```
POST https://api.resend.com/webhooks
Authorization: Bearer <user's Resend key>
{ "endpoint": "<url above>",
  "events": ["email.sent","email.delivered","email.delivery_delayed","email.bounced",
             "email.complained","email.failed","email.suppressed"] }
→ { "id": "...", "signing_secret": "whsec_..." }
```

Store `id` and the encrypted `signing_secret`. On key removal or replacement: `DELETE https://api.resend.com/webhooks/{id}` (ignore 404).

> A Resend key with **"Sending access"** only can't create webhooks. On 401/403, save the key anyway, set `resendTrackingError = "Delivery tracking needs a Resend API key with Full access."` and return it to the UI (§9.3).

### 6.3 SendGrid

On save:

1. Create an Event Webhook: `POST https://api.sendgrid.com/v3/user/webhooks/event/settings` with `enabled: true`, `url`, `friendly_name: "Sendora"`, and the events `processed`, `delivered`, `deferred`, `bounce`, `dropped`, `spam_report` set to `true` (all others `false`). Keep the returned `id`.
2. Turn on signing: `PATCH https://api.sendgrid.com/v3/user/webhooks/event/settings/signed/{id}` with `{ "enabled": true }`. The response holds the `public_key`. Store it.

On removal: delete that webhook by id.

> Check the field names against SendGrid's Event Webhook API reference while building this. If the key lacks the needed permission, or the account already has the maximum number of event webhooks, save the key anyway and set `sendgridTrackingError` with a plain-language message.

---

## 7. Webhook endpoints

New `WebhooksController` in the emails module:

```
POST /api/webhooks/resend/:token
POST /api/webhooks/sendgrid/:token
```

- `@Public()`: providers can't send our JWT. The global `JwtAuthGuard` must let it through, and so must `RolesGuard`.
- `@SkipThrottle()`: providers send bursts.
- **Raw body is required** for signature checks. In `main.ts`:
  ```ts
  const app = await NestFactory.create<NestExpressApplication>(AppModule, { rawBody: true });
  ```
  Then read `req.rawBody` (`RawBodyRequest<Request>`). Don't bind a DTO with `@Body()`, because the global `ValidationPipe` (`forbidNonWhitelisted`) would reject provider fields.
- Always answer fast: verify, update the database, then return `200 {}`. Bad signature → `401` (no details). Unknown token → `404`. Event for an email we don't know → `200` (otherwise the provider keeps retrying).

### 7.1 Verifying Resend (Svix signature)

Headers: `svix-id`, `svix-timestamp`, `svix-signature`.

```ts
import { createHmac, timingSafeEqual } from 'node:crypto';

function verifyResend(raw: Buffer, h: Record<string, string | undefined>, secret: string): boolean {
  const id = h['svix-id'], ts = h['svix-timestamp'], sigHeader = h['svix-signature'];
  if (!id || !ts || !sigHeader) return false;
  if (Math.abs(Date.now() / 1000 - Number(ts)) > 300) return false;            // 5 min replay window
  const key = Buffer.from(secret.replace(/^whsec_/, ''), 'base64');
  const expected = createHmac('sha256', key).update(`${id}.${ts}.${raw.toString('utf8')}`).digest();
  return sigHeader.split(' ').some((part) => {
    const [version, sig] = part.split(',');
    if (version !== 'v1' || !sig) return false;
    const given = Buffer.from(sig, 'base64');
    return given.length === expected.length && timingSafeEqual(given, expected);
  });
}
```

Use `svix-id` as the event id for de-duplication.

### 7.2 Verifying SendGrid (ECDSA signature)

Headers: `X-Twilio-Email-Event-Webhook-Signature`, `X-Twilio-Email-Event-Webhook-Timestamp`.

```ts
import { createPublicKey, verify } from 'node:crypto';

function verifySendgrid(raw: Buffer, signature: string, timestamp: string, publicKeyB64: string): boolean {
  if (Math.abs(Date.now() / 1000 - Number(timestamp)) > 300) return false;
  const key = createPublicKey({ key: Buffer.from(publicKeyB64, 'base64'), format: 'der', type: 'spki' });
  return verify('sha256', Buffer.concat([Buffer.from(timestamp, 'utf8'), raw]), key, Buffer.from(signature, 'base64'));
}
```

The body is an **array** of events. Use `sg_event_id` for de-duplication.

### 7.3 Processing one event

```
1. Find the user from :token → MailCredentials.
2. Find the Email: by tag/custom arg `sendora_email_id` (id + userId),
   else by provider + providerMessageId + userId.
   (SendGrid: providerMessageId = part of sg_message_id before the first ".")
3. If eventId is in processedEventIds → skip.
4. Map the event to a status (tables below).
5. Update the recipient row (if the event names one and recipients exist),
   then email.status = worst recipient status, or apply precedence (§3) when there are no recipient rows.
6. If the new status is bounced/failed: set error + errorType.
7. Push to events (cap 30), push eventId to processedEventIds (cap 50), set statusUpdatedAt.
```

Use one `findOneAndUpdate` per event, or read, modify and `save()` with a version check, so two events arriving together don't overwrite each other.

### 7.4 Resend → status

| Resend event | status | `error` / `detail` |
|---|---|---|
| `email.sent` | `sent` (also moves `scheduled` → `sent` and sets `sentAt`) | none |
| `email.delivered` | `delivered` | none |
| `email.delivery_delayed` | `delayed` | none |
| `email.bounced` | `bounced` | `data.bounce.message`, errorType from `data.bounce.type` |
| `email.complained` | `complained` | none |
| `email.failed` | `failed` | `data.failed.reason` (e.g. `reached_daily_quota`) |
| `email.suppressed` | `failed` | "This address is on your Resend suppression list.", errorType `suppressed` |

Resend events are per **email**, not per address. If the email has one recipient, update that recipient row. If it has several, apply the event to the email only (the provider doesn't say which address it was).

### 7.5 SendGrid → status

| SendGrid `event` | status | `error` / `detail` |
|---|---|---|
| `processed` | `sent` | none |
| `delivered` | `delivered` | none |
| `deferred` | `delayed` | `response` |
| `bounce` (`type: bounce`) | `bounced` | `reason`, errorType `hard_bounce` |
| `bounce` (`type: blocked`) | `bounced` | `reason`, errorType `blocked` |
| `dropped` | `failed` | `reason` (e.g. "Bounced Address"), errorType `dropped` |
| `spamreport` | `complained` | none |

SendGrid events carry `email`, so always update that recipient row.

Make `error` readable: trim it to about 300 characters and never include API keys or headers.

---

## 8. Reconcile job (safety net and local dev)

Webhooks can be missed (endpoint down, `WEBHOOK_BASE_URL` not set locally). For **Resend only** (SendGrid has no free per-message lookup):

- Every 10 minutes, take up to 100 emails where `provider = 'resend'`, `status ∈ {sent, delayed}` (or `scheduled` with `scheduledAt < now`), `createdAt > now − 72h`, and `lastSyncedAt` is empty or older than 10 minutes.
- For each: `GET https://api.resend.com/emails/{providerMessageId}` with that user's key. Map `last_event` through the table in §7.4 (`bounced`, `delivered`, `delivery_delayed`, `complained`, `failed`, `sent`…). Apply precedence, set `lastSyncedAt`.
- A plain `setInterval` started in `onModuleInit` is enough, so there's no new dependency. If the API ever runs as more than one instance, guard it with a small lock document in Mongo.

---

## 9. API contract the UI uses

### 9.1 `GET /api/emails`

Unchanged shape. `status` can now be any of the 7 values, and `error` should be included when present:

```json
{ "items": [
  { "id": "a1", "to": ["ravi@example.com"], "subject": "Test", "status": "bounced",
    "error": "550 5.1.1 The email account that you tried to reach does not exist.",
    "createdAt": "2026-12-03T10:00:00Z", "sentAt": "2026-12-03T10:00:01Z" }
]}
```

`?status=` should accept all 7 values (it uses `EMAIL_STATUSES` already). The UI filters by bucket on the client, so there is no need for a `status=failed` that also returns bounced.

### 9.2 `GET /api/emails/:id`

Adds `statusUpdatedAt`, `recipients`, `events` (don't return `processedEventIds`):

```json
{
  "id": "a1", "status": "bounced", "provider": "resend",
  "fromEmail": "team@alferix.com", "to": ["a@x.com", "b@y.com"], "subject": "Test",
  "createdAt": "...", "sentAt": "...", "statusUpdatedAt": "2026-12-03T10:02:13Z",
  "error": "550 5.1.1 User unknown", "errorType": "hard_bounce",
  "recipients": [
    { "email": "a@x.com", "status": "delivered", "updatedAt": "..." },
    { "email": "b@y.com", "status": "bounced", "error": "550 5.1.1 User unknown", "updatedAt": "..." }
  ],
  "events": [
    { "type": "sent", "at": "2026-12-03T10:00:01Z" },
    { "type": "delivered", "at": "2026-12-03T10:00:04Z", "recipient": "a@x.com" },
    { "type": "bounced", "at": "2026-12-03T10:02:13Z", "recipient": "b@y.com", "detail": "550 5.1.1 User unknown" }
  ]
}
```

`events[].type` uses the status names from §3, plus `suppressed` where useful.

### 9.3 `GET /api/mail/credentials` (optional, nice to have)

Add tracking state per provider so Settings → Mail can show "Delivery tracking: On / Off (reason)":

```json
{ "resend": { "saved": true, "hint": "ab12", "tracking": true },
  "sendgrid": { "saved": true, "hint": "9f3c", "tracking": false,
                "trackingError": "Delivery tracking needs a SendGrid key with Mail Settings access." } }
```

---

## 10. Phase 2 (not in this task)

- **Microsoft 365:** `sendMail` gives no id and no events. Bounces come back as non-delivery reports in the sender's mailbox. Possible approach: send via *create draft → send* to get the `internetMessageId`, then subscribe to the mailbox (Graph change notifications) or poll for NDR messages and match on the original message id. Needs `Mail.Read` permission. Until then, Microsoft 365 emails stay "Sent".
- **Contacts:** on a hard bounce, mark the contact (`emailStatus: 'bounced'`) so Compose can warn before sending again.

---

## 11. Security checklist

- [ ] Signatures verified on **every** webhook request, using the raw body, constant-time compare, 5-minute timestamp window
- [ ] Webhook signing secret encrypted at rest (`TokenCipherService`); never logged; never returned by any endpoint
- [ ] URL token is random and per user; the userId is never in the URL
- [ ] Email lookup always scoped to the token's `userId` (one user's webhook can't touch another user's emails)
- [ ] Duplicate events ignored (`processedEventIds`)
- [ ] Webhook routes are `@Public()` + `@SkipThrottle()` only, and no other route is opened
- [ ] Logs carry ids and event types only, no full payloads

## 12. How to test

- **Resend:** send to its test inboxes: `delivered@resend.dev`, `bounced@resend.dev`, `complained@resend.dev`. Each should end in Delivered / Bounced / Marked spam within a minute.
- **SendGrid:** use "Test Your Integration" on the Event Webhook in SendGrid settings, then send to an address on a domain that doesn't exist.
- **Locally:** expose the API with a tunnel (e.g. VS Code port forwarding, set to public) and set `WEBHOOK_BASE_URL` to it, or rely on the reconcile job for Resend.
- **Unit tests:** status precedence reducer, both signature verifiers (good / bad / expired), event → status mapping.

## 13. Questions for the product owner

1. Should **"Marked spam"** count as **Failed** on the dashboard? (Current plan: no. It was delivered, so it shows a warning badge only.)
2. Should a **hard-bounced** contact be blocked or just warned in Compose? (Phase 2)
3. How long should event timelines be kept? (Current plan: last 30 events per email, kept with the email.)

---

## Already done on the UI (sendora_UI)

| File | Change |
|---|---|
| `src/lib/email-status.ts` | New. The 7 statuses, labels, colours, and bucket (sent / scheduled / failed) |
| `src/app/sent/page.tsx` | Shows Delivered / Delayed / Bounced / Marked spam…; hovering the badge shows the reason; the Failed filter includes bounced; the CSV export has a Reason column |
| `src/app/sent/[id]/page.tsx` | Reason box (red for failed/bounced, amber for delayed/spam), per-recipient results, delivery timeline, "Updated" time; Resend button for bounced too |
| `src/app/page.tsx` (Dashboard) | Counts and chart use buckets: bounced counts as Failed, delivered/delayed as Sent |
| `src/app/history/page.tsx` | "Email bounced for…", "Email delivered to…" activity lines |

Unknown status values fall back to "Sent", so the UI keeps working before, during and after the rollout.
