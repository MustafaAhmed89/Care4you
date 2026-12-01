# Phone-OTP Authentication — Implementation Plan

> **DRAFT** · Author: Mustafa Ahmed · 2026-12-01
> Lets clinic staff **and** the owner sign in with their phone number + a one-time code
> over WhatsApp, instead of needing an email address. Keeps email+password as a fallback.

---

## 1. Why

Front-desk / physio / pharmacist staff at small clinics usually have **no work email**, but
almost all have **WhatsApp**. The app is already WhatsApp-first with a working sender
(`src/lib/messaging.ts`: `getProvider()` → Mock by default, Meta Cloud for real sends), so
OTP-over-WhatsApp reuses infrastructure we already have rather than adding a channel.

**Decisions locked (from the design chat):**
- **WhatsApp-only** OTP to start (SMS/DLT deferred).
- **Passwordless** — a fresh code each login (no PIN yet).
- **Email + password kept** as a fallback; the owner-set temp password stays for a staffer with no WhatsApp.
- **Everyone** (owner included) can log in by phone-OTP.
- **Demo shows the code on screen** (the mock sender doesn't really deliver it).

---

## 2. Identity & auth model

- A `Staff` can authenticate **two ways**, both resolving to the same account + the same JWT
  (`staffId` / `role` / `clinicId` — unchanged): **phone → OTP** (primary) and/or
  **email → password** (fallback).
- **Phone becomes a global login identity** (unique across all clinics, like email). Enforced
  in app code (the DB `UNIQUE` stays deferred, same `--accept-data-loss` constraint as email).
- Email and password both stay **optional**.
- **Phone matching:** stored numbers look like `"+91 98861 20001"`; a user may type `9886120001`
  or `+919886120001`. We normalise to digits (`normalizePhone` already exists) and match on the
  normalised form, assuming **+91** for a bare 10-digit input. (Edge: numbers already stored
  without a country code — handled by comparing the last 10 digits as a fallback.)

---

## 3. Flows

### 3.1 Login (two-step, phone-or-email) — `LoginForm`
- One field: **"Phone number or email."**
- Looks like a **phone** → **Request code** → 6-digit code sent to their WhatsApp → enter the
  6 digits → signed in.
- Looks like an **email** → password field → signed in (the existing flow, untouched).
- **Demo:** the code is shown inline ("Demo code: 123456"); the demo quick-fill chips stay.

### 3.2 Invite a team member — `StaffManager` (`/settings/staff`)
- The add-staff form becomes **name + role + phone** (email + temp password move to an optional
  "advanced" line — the no-WhatsApp fallback). No password required in the common case.
- Optional nicety: a WhatsApp "You've been added to **<clinic>** — sign in at <url>" welcome.

### 3.3 Signup — `SignupForm`
- Add an **owner phone** field (required) alongside the existing name / email / password, so the
  owner immediately has a phone-OTP identity.
- Phone is **not** OTP-verified at signup (email+password is the guaranteed first login; the
  first phone-OTP login effectively verifies the number). *(OTP-verified signup = future option.)*

---

## 4. OTP mechanics

- **`requestOtp(identifier)`** — public server action (unscoped `prismaBase`, no clinic context):
  1. Normalise → resolve the `Staff` by phone (global). Not found → return a **generic** "if that
     number is registered, a code is on its way" (avoids phone enumeration).
  2. Generate a 6-digit code; store **`otpHash`** (hashed, never plaintext) + **`otpExpiresAt`**
     (10 min); reset `otpAttempts`. Stamp `otpLastSentAt`.
  3. **Rate-limit:** ≤ 1 send / 30 s and ≤ 5 / hour per number (reject politely otherwise).
  4. Send via the messaging provider (§5). Return `{ ok, devCode? }` — `devCode` included **only**
     in demo/dev so the UI can display it.
- **Verify** — a second Auth.js **Credentials provider `"otp"`** (§6): `authorize({ phone, code })`
  → find `Staff` → check hash matches, not expired, `otpAttempts < 5`, `active` → **clear the OTP**
  + stamp `lastLoginAt` → return `{ id, role, clinicId }` (same shape as password login). Wrong
  code → increment `otpAttempts`.
- **Security:** hashed + single-use (cleared on success) + 10-min expiry + 5-attempt lockout +
  request rate-limit + generic response. Nothing new leaves the tenant boundary.

---

## 5. Sending the code (reuse `src/lib/messaging.ts`)

- Add an **`OTP` message type** (or a small `sendLoginCode(phone, code)` helper) that builds the
  message and sends via `getProvider()`.
- Staff OTP sends **bypass the patient `optedIn` gate** (the staffer requested their own code —
  implicit consent), unlike patient broadcasts.
- **Mock (default / demo):** no real delivery; the code reaches the UI through `requestOtp`'s
  `devCode`.
- **Real WhatsApp:** needs a Meta template carrying the code as a body param — ideally an
  **Authentication-category** template (copy-code button), though a Utility template with the code
  in the body also works. `MetaCloudProvider.send` already posts body params; the auth-template
  *button* component is a small addition. Documented as a one-time setup in `WHATSAPP.md`.

---

## 6. Schema (additive `prisma db push`)

```
model Staff {
  …
  otpHash       String?
  otpExpiresAt  DateTime?
  otpAttempts   Int       @default(0)
  otpLastSentAt DateTime?
}
```
No new table — OTP state lives on the `Staff` row (found by phone). Phone uniqueness stays
app-enforced.

## 7. Auth.js (`src/lib/auth.ts`)

- Add a **second `Credentials` provider, id `"otp"`** (`{ phone, code }`) next to the existing
  `"credentials"` (email+password). Both authorise against `Staff` and return the same object;
  the `jwt` / `session` callbacks are unchanged (so `getCurrentUser`, tenant scoping, RBAC all
  keep working as-is).
- The login page calls `signIn("otp", …)` or `signIn("credentials", …)` depending on the method.

---

## 8. Demo

- `requestOtp` returns `devCode` when demo mode is on → `LoginForm` shows "Demo code: NNNNNN".
- Seeded demo staff already have phone numbers, so demo phone-OTP works out of the box; seed each
  demo staffer's phone as a known value so the quick-fill can target it.

---

## 9. Milestones

- **M1 — OTP core.** Schema fields; `requestOtp` (generate/hash/store/rate-limit) + `sendLoginCode`
  via the provider; the Auth.js `"otp"` provider. Verify request→verify in isolation.
- **M2 — Login UI.** Two-step phone-or-email `LoginForm` (request + 6-box code entry) + demo code
  surfacing. Verify a demo staffer logs in by OTP end-to-end.
- **M3 — Signup + invite.** `SignupForm` gains a phone field; `StaffManager` add-staff becomes
  phone-first (email/password optional). Verify owner + a newly-invited staffer by phone-OTP.
- **M4 — Docs + PR.** JOURNAL + DEMO + a `WHATSAPP.md` note on the OTP/auth template; open the PR.

---

## 10. Out of scope (noted)

SMS channel (India DLT) as a fallback · a 4-digit PIN for fast re-login · emailed magic-link
invites · OTP-verified signup · owner "View as" impersonation.
