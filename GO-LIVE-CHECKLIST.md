# OrthoCare — Go-Live Checklist (real clinics)

> **DRAFT** · Author: Mustafa Ahmed · 2026-12-01
> The product is **built and deployed** (multi-tenant Clinic OS, real auth + phone-OTP, full
> clinical depth). This is the path from "demoable" to **onboarding real clinics with real
> patient data**. Owner column: 👤 = you (accounts/policy/decisions), 🤖 = me (code).

---

## 1. Blockers — must be done before ANY real patient data

| # | Item | Owner | Effort | Status |
|---|---|---|---|---|
| 1.1 | **Real WhatsApp go-live (Meta Cloud API)** — see §1.1 below | 👤 + 🤖 | ~½ day + template-approval wait | ⬜ mock only today |
| 1.2 | **DPDP (India) data protection** — consent record, audit surfacing, privacy policy, retention/erasure | 👤 policy + 🤖 UI | Medium | ⬜ (WhatsApp opt-in partly covers consent) |
| 1.3 | **DB integrity constraints** — `UNIQUE(email)`, `UNIQUE(phone)`, `clinicId NOT NULL` (one `prisma db push --accept-data-loss`; app-enforced today) | 🤖 prep + 👤 approve | Small | ⬜ |

### 1.1 Real WhatsApp — currently on the mock sender (nothing actually sends)
This gates the **entire value prop**: patient reminders **and** the phone-OTP login codes.
- ⬜ Meta Business account + WhatsApp Business app (👤)
- ⬜ Phone-number ID + **permanent** access token (👤)
- ⬜ Create + get approved the **6 Utility templates** (`appt_confirmation`, `appt_reminder_24h`, `appt_reminder_2h`, `report_ready`, `followup_recall`, `payment_reminder`) — `WHATSAPP.md` §2
- ⬜ Create + get approved the **`login_code` Authentication template** (phone-OTP) — `WHATSAPP.md` §2 note
- ⬜ Set `MESSAGING_PROVIDER=meta` + `WHATSAPP_*` env in Vercel; redeploy
- ⬜ Set `WHATSAPP_VERIFY_TOKEN` + `WHATSAPP_APP_SECRET`; subscribe the app to the `messages` field (delivery/read webhook, `WHATSAPP.md` §4b)
- ⬜ Test a real send to a real **opted-in** number (seeded demo numbers are fake and will fail)

---

## 2. Commercial — only if launching as a paid product

| # | Item | Owner | Effort | Status |
|---|---|---|---|---|
| 2.1 | **Billing / trial** — Razorpay (India) integration, trial period, subscription gating, GST on the SaaS fee | 👤 account+pricing + 🤖 code | Large (own mini-project) | ⬜ |
| 2.2 | **First-run experience** — a "clear sample data" action + an empty-state getting-started nudge for a brand-new clinic | 🤖 | Small | ⬜ (we seed sample data on signup) |

---

## 3. Production hardening & scale

| # | Item | Owner | Effort | Status |
|---|---|---|---|---|
| 3.1 | **Object storage for X-ray images** (Vercel Blob / S3) — data-URLs today won't scale (bloats rows) | 🤖 | Medium | ⬜ |
| 3.2 | **Error monitoring + uptime alerting** (Sentry or similar) | 🤖 | Small | ⬜ |
| 3.3 | **Rate-limiting / abuse protection** on public endpoints (signup, OTP request) — OTP has a 30s cooldown; signup is open | 🤖 | Small–Med | ⬜ (partial) |
| 3.4 | **Backups** — confirm Neon point-in-time restore + document the restore runbook | 👤 + 🤖 | Small | ⬜ |
| 3.5 | **Phone matching at scale** — store a normalised phone + index it (findMany-match today) | 🤖 | Small | ⬜ |
| 3.6 | **Postgres RLS** (DB-level tenant isolation, defense-in-depth) — deferred; app-layer isolation is tested | 🤖 | Large | 🧊 deferred |
| 3.7 | **Offline-tolerant mode** — flagged as a real buying criterion in research | 🤖 | Large | ⬜ (validate demand first) |

---

## 4. Onboarding / branding (nice-to-have)

| # | Item | Owner | Effort | Status |
|---|---|---|---|---|
| 4.1 | **Per-clinic subdomains** (`smile.rhyfman.com`) — wildcard DNS + middleware routing | 👤 DNS + 🤖 code | Medium | ⬜ |
| 4.2 | **Owner "View as"** a staff role (support/debugging) — last sliver of F-23 | 🤖 | Small | ⬜ |

---

## 5. Validate with real clinics (decisions, not code)

- ⬜ Pricing / willingness-to-pay
- ⬜ Kannada / Hindi UI need
- ⬜ Whether targets run a pharmacy (gates the pharmacy module)
- ⬜ Offline need (gates §3.7)

---

## Suggested first three (minimum viable launch)

1. **Real WhatsApp go-live (§1.1)** — without it, no reminders and no login codes actually send. Mostly your setup; I've already written the code + `WHATSAPP.md` guide.
2. **DB constraints (§1.3) + DPDP basics (§1.2)** — integrity + legal footing for real patient data.
3. **Billing (§2.1)** — only if you're charging from day one; skip for a free pilot.

Everything else (subdomains, object storage, offline, RLS, pharmacy) can follow once a clinic or two is live and you've validated §5.
