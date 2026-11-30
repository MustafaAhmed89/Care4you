# Clinic OS — Multi-Tenant + Multi-Specialty Architecture & Implementation Plan

> **Status: DRAFT** · Author: Mustafa Ahmed · 2026-11-30
> Evolve the single-clinic **ortho** demo into a **multi-tenant SaaS "Clinic OS"**, configurable
> per **specialty** (Ortho, Dental, GP, …), where clinics **self-serve sign up** and get the
> screens/terminology for their specialty. First new vertical: **Dental**.
> This is the largest change to date — a product pivot to SaaS. Get the architecture right here
> and the rest (new specialties, features) slot in cleanly. Plan-first by design.

---

## 0. The two big bets (decided)
- **Tenancy:** full **multi-tenant SaaS** — one app, many clinics, isolated data. (Not per-deploy.)
- **First specialty:** **Dental** — the most distinct from ortho, so it proves the config layer and gives the strongest sales contrast.

Everything below serves those two.

---

## 1. End state (what "done" looks like)
1. **Multi-tenant:** every row belongs to a `Clinic`; a signed-in user only ever sees/touches their own clinic's data — enforced so a single forgotten filter can't leak across clinics.
2. **Specialty-configurable:** each clinic has a `specialty`; a **specialty registry** drives which modules/menus render, the terminology, the default catalogs, and the clinical screens.
3. **Self-serve onboarding:** `/signup` → create clinic + owner + pick specialty → seeded starter data → in the app.
4. **Dental vertical live:** odontogram (tooth chart), dental procedure catalog, dental terminology; physio/HEP off; imaging kept (OPG/dental X-ray is AERB-regulated too).
5. The seeded **"OrthoCure" demo clinic keeps working** as the default tenant throughout.

---

## 2. Where we are today (what we're changing)
- **Single clinic.** The app calls `prisma.clinic.findFirst()`; `Clinic` is a standalone table with **no relations** and no `clinicId` anywhere else. Seeded clinic: "OrthoCure".
- **Auth (F-23, live):** JWT session carries `staffId` + `role` (no `clinicId`). RBAC via `RESOURCE_ROLES` / `ACTION_ROLES` (PR-B).
- **~20 models, none tenant-scoped.** Data access is a shared `prisma` singleton (`src/lib/db.ts`), used directly in ~18 pages + ~19 server actions.
- **Hardcoded ortho/physio:** tagline, Imaging + AERB register, Physio packages/assessments/HEP, `Visit.injurySite`/`injurySide`, the exercise library, referral specialties.
- **Precedent for us:** `Clinic.pharmacyEnabled` already toggles a whole module on/off — the specialty system generalizes exactly this.

---

## 3. Architecture decisions (the part that must be right)

### 3.1 Tenancy model → shared database, row-level `clinicId`
| Option | Verdict |
|---|---|
| **Shared DB, shared schema, `clinicId` on every row** | ✅ **Chosen** — cheapest on Neon, simplest, right for many small clinics. |
| Schema-per-tenant | ❌ Operational overhead, migration pain at scale. |
| Database/Neon-branch-per-tenant | ❌ Overkill; expensive; slow onboarding. |

Isolation is enforced in the **app layer** (every query scoped by the session's `clinicId`), with **Postgres Row-Level Security (RLS)** documented as a Phase-2.5 hardening (defense-in-depth).

### 3.2 The scoping mechanism → auto-inject `clinicId` (don't hand-write it everywhere)
Hand-adding `where: { clinicId }` to ~100 query sites is the **#1 leak risk** — miss one and clinic A sees clinic B's patients. Instead:

- **`AsyncLocalStorage` (ALS)** holds the current request's `clinicId`. Set once per request from the session (in a small wrapper used by layout/pages/actions/route handlers — all Node runtime).
- **A Prisma Client extension (`$extends`)** intercepts every query: injects `where: { clinicId }` on reads/updates/deletes and sets `clinicId` on creates, reading it from ALS. So individual call-sites **can't forget** the filter — existing `prisma.patient.findMany()` calls become tenant-scoped with **no per-call edits**.
- **`src/lib/db.ts`** changes from a bare singleton to: a base client + the tenant-scoped extended client (`getTenantDb()` / an auto-scoped default). A separate **unscoped** client stays available for the few cross-tenant/system paths (below).

**Known caveats to handle explicitly (in the plan, not hand-waved):**
- **Public, login-free flows have no session `clinicId`** — the F-03 patient link (`/appt/[id]`, `respondToAppointment`) and `/api/reseed` cron. These must use the **unscoped** client and resolve the clinic from the record itself (the appt id → its clinic). *If auto-scoping hit these, they'd break or leak.*
- **Nested writes / `include` / raw SQL** need review — the extension covers top-level model ops; deep nested creates set `clinicId` on the parent, children inherit via relation.
- **ALS requires the Node runtime** (already true for our server code; never import the scoped client into edge middleware).

### 3.3 Auth → clinic binding
- Add **`Staff.clinicId`** → every user belongs to one clinic. On login, the F-23 `authorize`/`jwt`/`session` callbacks also put **`clinicId` in the JWT**; `getCurrentUser()` returns it; the request wrapper pushes it into ALS.
- **One user = one clinic** in v1 (multi-clinic membership is a later extension — noted in §8).

### 3.4 Specialty configuration → a typed code registry + a DB pointer
- **DB holds the pointer + overrides only:** `Clinic.specialty` (e.g. `ORTHO | DENTAL | GP | DERMA`) plus per-clinic module overrides (extend the `pharmacyEnabled` pattern).
- **Code holds the logic:** a `src/lib/specialties/` **registry** — one profile per specialty describing:
  - `label`, `defaultTagline`
  - `modules`: feature flags (`imaging`, `physio`, `hep`, `dentalChart`, `pharmacy`, `referrals`, …)
  - `nav`: which menu keys appear
  - `labels`: the terminology pack (`injurySite → "Tooth #"`, service types, encounter labels…)
  - `catalogs`: starter data (dental procedures, exercise library, price list)
  - `clinicalSections`: which visit/clinical blocks render
- **Effective config = specialty defaults ⊕ per-clinic overrides.** Resolved by one server helper `getClinicConfig()` (reads `Clinic.specialty` + overrides) and a client-safe `specialtyProfile(specialty)`.

### 3.5 Module flags & terminology wiring
- **Nav/route access** = `RESOURCE_ROLES` (role, PR-B) **×** enabled modules (specialty). `requireResource()` gains a module check; `ROLE_NAV` filters by enabled modules too. A role may permit "imaging", but if the clinic's specialty has imaging off, it's hidden and blocked.
- **Clinical forms** render sections by flag/specialty (ortho shows injury site/side; dental shows the odontogram; GP shows neither).
- **Labels** come from `config.labels` via a tiny `t(key)` helper — same screens, right words.

### 3.6 Self-serve signup / onboarding
- `/signup` (public): clinic name + specialty + owner email/password → creates `Clinic` + owner `Staff` (reuses F-23 auth) → seeds the specialty's starter catalog → signs them in. **Absorbs the deferred F-23 PR-C** (staff management becomes clinic-admin under onboarding).
- Guardrails: email verification + basic anti-abuse (open signup), DPDP consent capture at signup (ties into F-24).

---

## 4. Data-model changes

### 4.1 Multi-tenancy — add `clinicId` (additive, then backfill)
`Clinic` becomes the tenant root (gains relations). Add **`clinicId String` + `clinic Clinic @relation`** to every **directly-queried** model:

> **Staff, Patient, Appointment, Visit, ImagingStudy, ImagingOrder, HomeExerciseProgram, PhysioPackage, PhysioAssessment, Invoice, Message, Referral** (12).

**Pure child rows** (`Prescription, RxLine, HepExercise, PhysioSession, PhysioRomEntry, InvoiceLine, Payment`) are only ever reached via their parent, so they inherit tenancy. **Decision:** also denormalize `clinicId` onto them so the Prisma auto-scoping extension can cover **every** model uniformly and allow direct scoped queries later. (Costs a little write-time bookkeeping; buys uniform safety.)

Add `@@index([clinicId])` (and composite indexes like `@@index([clinicId, status])`) on hot tables.

### 4.2 `Clinic` gains specialty + onboarding fields
```prisma
model Clinic {
  // … existing …
  specialty       String   @default("ORTHO") // ORTHO | DENTAL | GP | DERMA | …
  moduleOverrides Json?    // per-clinic on/off deltas vs the specialty defaults
  // onboarding/admin
  slug            String?  @unique            // for future per-clinic subdomains (health.rhyfman.com style)
  // … relations to all tenant models …
}
```
(`pharmacyEnabled` stays, or folds into `moduleOverrides` — decide at build time.)

### 4.3 Email uniqueness under multi-tenancy
Email is the **global** login identity → one email = one `Staff` = one clinic. Keep a **global** `@unique(email)` (finally add the index the F-23 plan deferred — do it during this schema pass with the data-loss flag, since we're reworking the schema anyway).

### 4.4 Dental module (new models)
```prisma
model DentalChartEntry {        // one per tooth touched in a visit
  id          String @id @default(cuid())
  clinicId    String
  visitId     String
  toothNumber String  // FDI notation, e.g. "16", "T1"…
  condition   String? // caries | fractured | missing | …
  procedure   String? // scaling | filling | RCT | extraction | crown …
  surface     String? // M/O/D/B/L (optional)
  note        String?
  // relations: clinic, visit
}
```
- **Dental procedure catalog** (code constant, like `EXERCISE_LIBRARY`) → feeds the chart + billing line items.
- Treatment-plan-across-visits is **deferred** to a Dental v2 (dental is treatment-plan heavy, but v1 = per-visit procedures).

---

## 5. Dental specialty profile (first vertical)
| Aspect | Dental setting |
|---|---|
| Modules ON | queue, patients, **billing**, **Rx**, messages, **imaging (OPG/dental X-ray — AERB still applies)**, referrals |
| Modules OFF | physio, HEP (physio packages/assessments/exercise library) |
| New screen | **Odontogram** on the visit page (pick teeth → condition/procedure) |
| Terminology | hide injury site/side; add "Tooth #"; service types → dental (consult, scaling, filling, RCT…) |
| Catalog | dental procedure list (feeds chart + billing) |
| Branding | tagline default "Dentistry • Oral Care • Digital X-ray" |

---

## 6. Phased implementation plan
Recommended order optimizes for an **early visible win** (a working Dental demo) before the heavy, invisible infra. The specialty layer is single-clinic-safe and gets tenant-scoped for free in Phase 2.

| Phase | Scope | Ships | Effort |
|---|---|---|---|
| **P1 · Specialty framework + Dental** ✅ **DONE 2026-12-01 (PR open)** | Specialty registry, module-flag system (generalize `pharmacyEnabled`), terminology pack, `Clinic.specialty`; wire nav/routes/forms to it; build the **odontogram + dental catalog**; flip the demo clinic Ortho↔Dental. | **Demoable** Ortho/Dental switch 🦷 | ~4–6 d |
| **P2 · Multi-tenancy foundation** | `clinicId` on all models (additive + backfill to default clinic); ALS + Prisma auto-scoping extension; `Staff.clinicId` + `clinicId` in the JWT; scope every page/action/route; special-case the public `/appt` + cron paths; add the global `@unique(email)`. | Real tenant isolation | ~5–8 d |
| **P2.5 · Isolation hardening (optional)** | Postgres RLS as DB-level backstop; cross-tenant isolation tests. | DPDP-grade safety | ~2 d |
| **P3 · Signup & onboarding** | `/signup` (clinic + owner + specialty) → seed starter catalog → sign in; clinic-admin/staff management (absorbs F-23 PR-C); DPDP consent at signup. | True self-serve SaaS | ~3–5 d |

**Total ≈ 2.5–3 weeks** of assisted build. Each phase is its own PR(s) in a worktree, reviewed + merged like F-23.

> **Alternative order** (if you'd rather be foundation-correct first): P2 → P1 → P3. More "pure," but no visible output for ~a week. I recommend **P1-first**.

---

## 7. Tenant isolation & security (the thing we cannot get wrong)
- **Primary guard:** ALS + Prisma auto-scoping extension (§3.2) — call-sites can't forget `clinicId`.
- **Backstop:** Postgres RLS (P2.5) — the DB refuses cross-tenant rows even if app code slips.
- **Tests (mandatory for P2):** a suite asserting a user in Clinic A gets 404/empty for Clinic B's patient/invoice/visit ids, across pages **and** server actions.
- **Public flows audited:** `/appt/[id]`, `respondToAppointment`, `/api/reseed`, `/api/whatsapp/webhook` must use the **unscoped** client and resolve clinic from the record — never from a (missing) session.
- **DPDP:** multi-tenant identity + per-clinic scoping + signup consent is the foundation for **F-24 (consent/audit)**; the audit log keys on `clinicId` + `staffId`.

---

## 8. Risks & open questions
1. **Cross-tenant leak** (critical) → mitigated by §7; P2 isn't "done" until the isolation tests pass.
2. **RLS vs app-only scoping** — ship app-scoping in P2, decide on RLS in P2.5 (serverless + Prisma + RLS GUC is fiddly).
3. **One-user-one-clinic** assumption — fine for v1; multi-clinic membership = a join table later.
4. **Open signup abuse** — email verification + rate limiting before public launch.
5. **Dental depth** — v1 = per-visit procedures + odontogram; treatment plans / insurance are v2.
6. **Shared Neon DB across worktrees** — additive `db push` only; the `clinicId` backfill is a one-time scripted step; coordinate reseed.
7. **Billing/plans for the SaaS** (who pays, limits) — out of scope here; flag for product.

---

## 9. Backlog reconciliation (updates to JOURNAL §8)
- **Supersedes F-23 PR-C** (owner "View as" + staff mgmt) → becomes **clinic-admin** under P3 onboarding.
- **Reframes F-24 (DPDP)** → audit/consent now key on `clinicId`; sequence after P2.
- New epics: **F-30 Multi-tenancy**, **F-31 Specialty config**, **F-32 Dental vertical**, **F-33 Self-serve signup** (numbering TBD vs PRD).

---

## 10. What I need from you before build
1. **Confirm the build order:** P1 (Dental-first, recommended) vs P2 (multi-tenancy-first).
2. **Specialty list for the registry** beyond Ortho + Dental — which to stub as profiles now (GP, Derma, ENT, Pediatrics)? (Stubs are cheap; bespoke screens come later.)
3. **Signup openness:** fully public self-serve, or invite/approval-gated at first?
4. **RLS:** commit to P2.5 now, or app-scoping only until there's real multi-clinic data?

Once you're happy with §3 (the architecture), I'll start **Phase 1** in a worktree.
