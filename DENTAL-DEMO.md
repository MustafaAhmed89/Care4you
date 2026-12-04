# Dentist Demo Runbook — "Protect & scale your reputation"

> **DRAFT** · Author: Mustafa Ahmed · 2026-12-04
> A ready-to-run pitch for a **well-run dental clinic** — the first vertical we're taking to market.
> Companion to [`DEMO.md`](DEMO.md) (the full use-case catalog). This file is the **dental-specific
> script**: the angle, the pre-demo setup, the click-path, and the talking points.
>
> **The demo clinic is branded via env** (neutral default **"BrightSmile Dental Care"** in code, since
> this repo is public). Point it at a real prospect by setting the `DEMO_DENTAL_*` env vars — see
> [§ Brand the demo](#1-brand-the-demo-as-the-prospect-2-min). Keep the prospect's real name out of git.

---

## The angle — why "protect & scale", not "fix your problems"

A clinic with a strong reputation and loyal patients **doesn't have an obvious problem to fix** — so
don't pitch like it does. The risk to a good clinic isn't bad reviews; it's the **quiet leaks** that
erode a great reputation as it gets busier:

- a patient who was never reminded about their **6-month cleaning** and quietly drifted to the clinic down the road;
- a **treatment plan** (RCT → crown, implant stages) that stalled because nobody followed up;
- a **reschedule** request that fell through the WhatsApp cracks, so the chair sat empty;
- an **X-ray licence renewal** (AERB) that crept up unnoticed;
- front-desk quality that slips on the busy days — the days that matter most.

> **One-liner:** *"You've built a reputation most clinics would kill for. This is the operating layer
> that protects it — and lets you grow without it slipping. Every recall sent, every plan followed
> through, every patient reminded, on the WhatsApp they already use."*

The product doesn't *fix* their clinic — it **systematizes the discipline** that earned the reputation,
so it holds at 2× the patient volume.

---

## Pre-demo setup

### 1. Brand the demo as the prospect (2 min)

The dental demo clinic reads its identity from env vars (neutral defaults ship in code). To put the
**prospect's own name on the letterhead** for the pitch, set these in **Vercel → Project → Settings →
Environment Variables** (Production), then redeploy *or* trigger a reseed (below):

| Env var | Sets | Neutral default (in code) |
|---|---|---|
| `DEMO_DENTAL_NAME` | Clinic name (sidebar + every letterhead) | `BrightSmile Dental Care` |
| `DEMO_DENTAL_DOCTOR` | Owner dentist's name (+ AERB RSO) | `Dr. Anita Rao` |
| `DEMO_DENTAL_ADDRESS` | Clinic address | `100 Promenade Road, Frazer Town, Bengaluru 560005` |
| `DEMO_DENTAL_PHONE` | Clinic phone | `+91 80 4100 2200` |
| `DEMO_DENTAL_CONSULT_FEE` | Consultation fee (₹) | `300` |
| `DEMO_DENTAL_INITIALS` | Logo initials | `BS` |

> Set the same vars in your local `.env` if you demo from `localhost`. **Never commit `.env`**, and
> **don't hardcode a prospect's name into the seed** — the repo is public. Fictional patients, tooth
> charts and compliance numbers stay in code; only the clinic's *identity* comes from env.

**Make it live after setting env:** the clinic is (re)created by the daily reseed. To refresh on demand:
```powershell
curl -H "Authorization: Bearer <CRON_SECRET>" https://care4you.vercel.app/api/reseed
```
(Or `npm run seed` locally against the same DB.) The demo data refreshes nightly at 05:30 IST anyway, so
"today" always has a live queue.

### 2. Sign in to the dental clinic

- Go to **`/login`** → under **"Dental clinic"** click **Dentist / Owner** → **Sign in**
  (the demo password auto-fills). Front Desk and Admin logins are there too, to show role-based views.
- You land in the dental tenant: the sidebar shows the clinic name + *"Dentistry • Oral Care • Digital
  X-ray"*, **no Physiotherapy menu** (the product adapts to the specialty), and an X-ray/Imaging menu.

> The ortho+physio demo clinic still exists under its own logins — the two are separate tenants on one
> deployment, which is itself a nice "this is multi-clinic SaaS" aside if the prospect asks.

---

## The 7-minute demo script

Each beat: **what to click** → **what to say** (reputation framing). Seeded "star" patients are in bold.

### 1. The whole clinic on one screen — *Today's Queue*
- **Click:** land on `/` (Queue · Today). Point to the live queue under the dentist, the day stats
  (Waiting / In consult / Done / No-shows / **Collected today ₹8,700**), and the **Reschedule &
  cancellation requests** card up top.
- **Say:** *"This is your clinic right now — who's waiting, who's done, what's been collected. Nothing
  lives in someone's head or a paper register. On your busiest day, you still see everything."*

### 2. Never lose a patient — the 6-month recall *(the growth lever)*
- **Click:** `WhatsApp` → show the **recall** message to **Sneha Kulkarni** ("it's been 6 months since
  your last cleaning…"). Then open **Sneha** → she's booked in today off that recall.
- **Say:** *"A recalled patient is a returning patient. Miss the recall and they don't complain — they
  just quietly go to the clinic that *did* remind them. This sends every 6-month recall automatically,
  on WhatsApp. One recovered patient a week is the whole subscription, many times over."*

### 3. Treatment plans that don't stall — *RCT → crown*
- **Click:** open **Rohan Desai** → the visit shows diagnosis *"Irreversible pulpitis, 36"*, the
  **tooth chart** (tooth 36 · Root canal (RCT) · Caries), the prescription, and **Billing: RCT ₹6,300,
  ₹3,000 balance** on a multi-visit plan. (Also **Mohan Prabhu** — fractured 11 → crown, pre-op X-ray
  ordered.)
- **Say:** *"Multi-visit work — root canals, crowns, implants — is where revenue and reputation both
  leak. The plan, the tooth, the balance and the next step are all here, so no case is forgotten
  half-finished and no patient is left wondering what's next."*

### 4. No dropped patients — reschedule & cancel over WhatsApp
- **Click:** back to `/` → the requests card: **Nadia Rahman** (asked to move to a morning) and
  **Suresh Babu** (cancelled, travelling). Each has the patient's note + phone + **Mark handled**.
- **Say:** *"When a patient can't make it, they tap a link — they don't ghost. You see it instantly and
  refill the chair. An empty chair is lost income; a silent no-show is a patient you might never chase."*

### 5. Every interaction looks premium — the thing that *built* the reputation
- **Click:** on **Rohan** → **Print Rx** (clean letterhead, dentist's name + reg no, generic names,
  Schedule-H flags). Then **Imran Pasha** → **Refer** → the **referral letter** to the oral &
  maxillofacial surgeon (impacted wisdom tooth, OPG findings). Then `WhatsApp` → Imran's **OPG shared**.
- **Say:** *"Every prescription, referral and report that leaves your clinic is on your letterhead,
  consistent, professional — the small signals patients read as 'this place is excellent'. That's the
  reputation, made repeatable instead of depending on who's at the desk that day."*

### 6. Inspection-ready dental X-ray — AERB
- **Click:** `X-ray · Imaging` → the **AERB compliance** banner (licence, RSO = the dentist, renewal
  date + days left), the **technician worklist** (Mohan's pre-crown IOPA awaiting capture), and
  **View / print register**.
- **Say:** *"Dental X-ray is AERB-regulated. Every exposure is logged into the register automatically,
  and we warn you before the licence renewal is due. Compliance you don't have to think about — until
  an inspector asks, and then it's one click."*

### 7. Run the practice on numbers — *Reports*
- **Click:** `Reports` → Collected today, no-show %, outstanding dues, **revenue by service line**
  (Consultations / Procedures / X-ray), 7-day collections chart.
- **Say:** *"After a month, the numbers make your decisions for you — which treatments pay, who owes
  what, how many no-shows you're recovering. This is how you scale without losing the grip you have now."*

### Close — *"your data is always yours"*
- **Click:** `Settings` → **Export & backup** (CSV per record + full JSON).
- **Say:** *"No lock-in. One click and your whole patient list and history is yours to take. You're
  never trapped — which is exactly why it's safe to put your clinic on it."*

---

## Objection handling

| They say | You say |
|---|---|
| *"My patients won't use an app."* | *"They won't — there's no app. Everything goes over the WhatsApp they already use all day."* |
| *"We're doing fine without it."* | *"You are — that's the point. This isn't to fix a problem; it's to make sure 'fine' holds when you're twice as busy. The leaks start exactly when you're too busy to notice them."* |
| *"Is my patient data safe / private?"* | *"Your clinic's data is isolated from every other clinic, you sign in with a role, and you can export or delete it anytime. (India's DPDP consent + audit surfacing is on the near-term roadmap.)"* |
| *"The app felt a little slow."* | *"Known — the database is being moved to a region near India; it's a one-time infra change, not the design."* (See `JOURNAL.md` §8.3.) |
| *"What does it cost?"* | Anchor on value: *"One recovered recall or no-show a week covers it."* Pricing is still being validated — don't over-commit. |

---

## Reference

- **Logins (demo):** `/login` → **Dental clinic** group → *Dentist / Owner* · *Front Desk* · *Admin*
  (shared demo password, auto-filled in demo mode). Emails: `owner@dental.demo`, `frontdesk@dental.demo`,
  `admin@dental.demo`.
- **Data refresh:** nightly 05:30 IST auto-reseed; manual via `/api/reseed` (bearer `CRON_SECRET`) or
  `npm run seed`. Seeded fresh each time, so the demo never goes stale.
- **Star dental patients:** Rohan (RCT→crown plan), Sneha (6-month recall), Imran (impacted wisdom →
  OPG → oral-surgeon referral), Mohan (fractured tooth → crown, X-ray ordered), Nadia (reschedule),
  Suresh (cancel), Aarav (child, milk-tooth filling), Priyanka (whitening consult), Ananya (filling).
- **Reuse for the next prospect:** change the `DEMO_DENTAL_*` env vars, reseed. No code change.
- **Full feature catalog + talking points:** [`DEMO.md`](DEMO.md).
