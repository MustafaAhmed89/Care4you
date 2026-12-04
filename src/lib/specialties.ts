// Clinic OS — specialty registry (Phase 1).
// A clinic's `specialty` (stored on the Clinic row) selects one profile here, which
// drives: which modules/menus render, the terminology, and which clinical sections show.
// This generalizes the existing `pharmacyEnabled` module toggle into a full per-specialty
// config. Code-based (typed + versioned); the DB only stores the chosen key + overrides.
// See CLINIC-OS-PLAN.md §3.4–3.5.

import type { ResourceKey } from "./constants";
import {
  XRAY_REGIONS,
  XRAY_VIEWS,
  DENTAL_XRAY_REGIONS,
  DENTAL_XRAY_VIEWS,
  REFERRAL_SPECIALTIES,
  DENTAL_REFERRAL_SPECIALTIES,
} from "./constants";

export type SpecialtyKey = "ORTHO" | "DENTAL" | "GP" | "DERMA";

// Toggleable modules = routing resources (nav + pages) plus specialty-specific extras.
export type ModuleKey = ResourceKey | "dentalChart" | "pharmacy";

// Terminology pack — same screens, different words per specialty.
export type SpecialtyLabels = {
  tagline: string;
  visitNoun: string; // "Consultation" | "Encounter" | "Sitting"
  chiefComplaint: string; // label for Visit.complaint
  providerTitle: string; // the doctor's professional title on letters (referral letterhead/signature), per specialty
  siteLabel?: string; // Visit.injurySite reused as a generic "site" (ortho: Injury site, derma: Lesion site); undefined = hide
  sideLabel?: string; // Visit.injurySide; undefined = hide
};

// Imaging vocabulary pack — the imaging order/capture/upload forms are one set of screens
// whose suggestions + placeholders change per specialty (ortho knees/views vs dental IOPA/OPG).
export type ImagingVocab = {
  regions: readonly string[]; // body-part / region datalist suggestions
  views: readonly string[]; // projection/view datalist suggestions
  regionPlaceholder: string; // region input placeholder
  viewPlaceholder: string; // view input placeholder
  reportPlaceholder: string; // report/impression placeholder
  machinePlaceholder: string; // X-ray machine model placeholder (capture form)
};

export type SpecialtyProfile = {
  key: SpecialtyKey;
  label: string; // human name, e.g. "Orthopaedics"
  // Modules this specialty turns ON. Effective access = role perms (RESOURCE_ROLES)
  // ∩ these ∩ per-clinic overrides. Anything omitted is OFF.
  modules: Partial<Record<ModuleKey, boolean>>;
  labels: SpecialtyLabels;
  imaging: ImagingVocab; // drives the imaging forms' suggestions/placeholders
  referralSpecialties: readonly string[]; // onward-referral specialty datalist
  clinical: {
    injuryFields: boolean; // show Visit injury site/side block
    odontogram: boolean; // show the dental tooth chart
  };
};

// Modules common to essentially every clinic.
const CORE: Partial<Record<ModuleKey, boolean>> = {
  queue: true,
  patients: true,
  visit: true,
  rx: true,
  billing: true,
  messages: true,
  reports: true,
  settings: true,
};

// Imaging vocab packs — one per specialty that uses the imaging module.
const ORTHO_IMAGING: ImagingVocab = {
  regions: XRAY_REGIONS,
  views: XRAY_VIEWS,
  regionPlaceholder: "Right Knee",
  viewPlaceholder: "AP + Lateral",
  reportPlaceholder: "e.g. No fracture; soft-tissue swelling.",
  machinePlaceholder: "Siemens Multix",
};
const DENTAL_IMAGING: ImagingVocab = {
  regions: DENTAL_XRAY_REGIONS,
  views: DENTAL_XRAY_VIEWS,
  regionPlaceholder: "IOPA — 36",
  viewPlaceholder: "Periapical",
  reportPlaceholder: "e.g. Deep caries 36 with periapical radiolucency.",
  machinePlaceholder: "Carestream CS 8100",
};
const DERMA_IMAGING: ImagingVocab = {
  // "imaging" is reused for clinical photographs in dermatology.
  regions: ["Clinical photograph", "Dermoscopy", "Wood's lamp"],
  views: [],
  regionPlaceholder: "Affected area — e.g. left forearm",
  viewPlaceholder: "",
  reportPlaceholder: "e.g. Well-defined erythematous plaque with scale.",
  machinePlaceholder: "Clinical camera / dermatoscope",
};

export const SPECIALTIES: Record<SpecialtyKey, SpecialtyProfile> = {
  ORTHO: {
    key: "ORTHO",
    label: "Orthopaedics",
    modules: { ...CORE, physio: true, hep: true, imaging: true, referral: true },
    labels: {
      tagline: "Orthopaedics • Physiotherapy • Digital X-ray",
      visitNoun: "Consultation",
      chiefComplaint: "Chief complaint",
      providerTitle: "Orthopaedic Surgeon",
      siteLabel: "Injury site",
      sideLabel: "Side",
    },
    imaging: ORTHO_IMAGING,
    referralSpecialties: REFERRAL_SPECIALTIES,
    clinical: { injuryFields: true, odontogram: false },
  },

  DENTAL: {
    key: "DENTAL",
    label: "Dental",
    // Dental keeps imaging (OPG / dental X-ray is AERB-regulated too) + referrals;
    // physio + HEP are OFF; the odontogram is ON.
    modules: { ...CORE, imaging: true, referral: true, dentalChart: true },
    labels: {
      tagline: "Dentistry • Oral Care • Digital X-ray",
      visitNoun: "Consultation",
      chiefComplaint: "Chief complaint",
      providerTitle: "Dentist",
      // no injury site/side for dental — the odontogram replaces it
    },
    imaging: DENTAL_IMAGING,
    referralSpecialties: DENTAL_REFERRAL_SPECIALTIES,
    clinical: { injuryFields: false, odontogram: true },
  },

  // --- stub profiles (modules/labels only; bespoke screens come later) ---
  GP: {
    key: "GP",
    label: "General Physician",
    modules: { ...CORE, referral: true }, // no imaging/physio/hep by default
    labels: {
      tagline: "Family Medicine • General Practice",
      visitNoun: "Consultation",
      chiefComplaint: "Presenting complaint",
      providerTitle: "General Physician",
    },
    imaging: ORTHO_IMAGING, // imaging module is off for GP; generic default if ever enabled
    referralSpecialties: REFERRAL_SPECIALTIES,
    clinical: { injuryFields: false, odontogram: false },
  },

  DERMA: {
    key: "DERMA",
    label: "Dermatology",
    modules: { ...CORE, imaging: true, referral: true }, // imaging reused for clinical photos
    labels: {
      tagline: "Dermatology • Skin & Aesthetics",
      visitNoun: "Consultation",
      chiefComplaint: "Chief complaint",
      providerTitle: "Dermatologist",
      siteLabel: "Lesion site",
    },
    imaging: DERMA_IMAGING,
    referralSpecialties: REFERRAL_SPECIALTIES,
    clinical: { injuryFields: false, odontogram: false },
  },
};

export function specialtyProfile(key: string | null | undefined): SpecialtyProfile {
  return SPECIALTIES[(key as SpecialtyKey)] ?? SPECIALTIES.ORTHO;
}

export function moduleEnabled(profile: SpecialtyProfile, m: ModuleKey): boolean {
  return profile.modules[m] ?? false;
}

export const SPECIALTY_LABELS: Record<SpecialtyKey, string> = {
  ORTHO: "Orthopaedics",
  DENTAL: "Dental",
  GP: "General Physician",
  DERMA: "Dermatology",
};
