"use client";

import { useRef } from "react";
import { Stethoscope } from "lucide-react";
import { setSpecialty } from "@/app/actions";
import { SPECIALTY_LABELS } from "@/lib/specialties";

// Clinic OS — owner/admin picks the clinic's specialty; submits on change and the
// server action re-skins the app (modules, menus, terminology) via revalidate.
export default function SpecialtySwitcher({ current }: { current: string }) {
  const formRef = useRef<HTMLFormElement>(null);
  return (
    <form ref={formRef} action={setSpecialty} className="flex items-center gap-3">
      <Stethoscope className="h-4 w-4 shrink-0 text-slate-400" />
      <select
        name="specialty"
        defaultValue={current}
        onChange={() => formRef.current?.requestSubmit()}
        className="input max-w-xs"
      >
        {Object.entries(SPECIALTY_LABELS).map(([value, label]) => (
          <option key={value} value={value}>
            {label}
          </option>
        ))}
      </select>
    </form>
  );
}
