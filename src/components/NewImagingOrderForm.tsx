"use client";

import { createImagingOrder } from "@/app/actions";
import { XRAY_SIDES } from "@/lib/constants";

// F-09 — doctor places an imaging order that lands in the technician worklist.
// Region/view vocabulary is specialty-driven (ortho knees/views vs dental IOPA/OPG) — passed in.
export default function NewImagingOrderForm({
  patients,
  doctors,
  regions,
  views,
  regionPlaceholder,
  viewPlaceholder,
}: {
  patients: { id: string; name: string; phone: string }[];
  doctors: { id: string; name: string }[];
  regions: readonly string[];
  views: readonly string[];
  regionPlaceholder: string;
  viewPlaceholder: string;
}) {
  return (
    <form action={createImagingOrder} className="grid grid-cols-2 gap-3 p-5">
      <div className="col-span-2">
        <label className="label">Patient</label>
        <select name="patientId" required className="input">
          {patients.map((p) => (
            <option key={p.id} value={p.id}>
              {p.name} · {p.phone}
            </option>
          ))}
        </select>
      </div>
      <div>
        <label className="label">Region</label>
        <input name="region" required className="input" list="xray-regions" placeholder={regionPlaceholder} />
        <datalist id="xray-regions">
          {regions.map((r) => (
            <option key={r} value={r} />
          ))}
        </datalist>
      </div>
      <div>
        <label className="label">View</label>
        <input name="view" className="input" list="xray-views" placeholder={viewPlaceholder} />
        <datalist id="xray-views">
          {views.map((v) => (
            <option key={v} value={v} />
          ))}
        </datalist>
      </div>
      <div>
        <label className="label">Side</label>
        <select name="side" className="input" defaultValue="NA">
          {XRAY_SIDES.map((s) => (
            <option key={s.value} value={s.value}>
              {s.label}
            </option>
          ))}
        </select>
      </div>
      <div>
        <label className="label">Referring doctor</label>
        <select name="orderedById" className="input">
          {doctors.map((d) => (
            <option key={d.id} value={d.id}>
              {d.name}
            </option>
          ))}
        </select>
      </div>
      <div className="col-span-2">
        <label className="label">Clinical note (optional)</label>
        <input name="note" className="input" placeholder="Indication — reason for the study" />
      </div>
      <div className="col-span-2 flex justify-end">
        <button className="btn-primary">Place order</button>
      </div>
    </form>
  );
}
