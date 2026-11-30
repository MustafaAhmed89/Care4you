"use client";

import { useState } from "react";
import { DENTAL_CONDITIONS, DENTAL_PROCEDURES } from "@/lib/constants";

// Clinic OS — Dental odontogram (FDI notation, permanent dentition). Tap a tooth to
// record its condition/procedure; serializes to a hidden `dentalChart` input that the
// visit form submits (createVisit persists DentalChartEntry rows). See CLINIC-OS-PLAN §4.4.
const UPPER = [18, 17, 16, 15, 14, 13, 12, 11, 21, 22, 23, 24, 25, 26, 27, 28];
const LOWER = [48, 47, 46, 45, 44, 43, 42, 41, 31, 32, 33, 34, 35, 36, 37, 38];

type Entry = { condition: string; procedure: string; note: string };
const EMPTY: Entry = { condition: "", procedure: "", note: "" };

export default function Odontogram() {
  const [entries, setEntries] = useState<Record<string, Entry>>({});
  const [sel, setSel] = useState<string | null>(null);

  const chart = Object.entries(entries)
    .filter(([, e]) => e.condition || e.procedure || e.note)
    .map(([toothNumber, e]) => ({ toothNumber, ...e }));

  const setField = (tooth: string, key: keyof Entry, val: string) =>
    setEntries((p) => ({ ...p, [tooth]: { ...EMPTY, ...p[tooth], [key]: val } }));

  const marked = (t: string) => {
    const e = entries[t];
    return !!(e && (e.condition || e.procedure));
  };

  const Row = ({ teeth }: { teeth: number[] }) => (
    <div className="flex justify-center gap-0.5">
      {teeth.map((n, i) => {
        const t = String(n);
        const isSel = sel === t;
        return (
          <button
            type="button"
            key={n}
            onClick={() => setSel(t)}
            className={`flex h-9 w-7 flex-col items-center justify-center rounded border text-[10px] leading-none transition ${i === 8 ? "ml-2" : ""} ${
              isSel
                ? "border-brand-600 ring-2 ring-brand-300"
                : marked(t)
                  ? "border-brand-500 bg-brand-50 font-semibold text-brand-700"
                  : "border-slate-200 text-slate-500 hover:border-slate-300"
            }`}
          >
            {t}
            {marked(t) && <span className="mt-0.5 h-1 w-1 rounded-full bg-brand-500" />}
          </button>
        );
      })}
    </div>
  );

  return (
    <div>
      <input type="hidden" name="dentalChart" value={JSON.stringify(chart)} />

      <div className="space-y-1 overflow-x-auto pb-1">
        <Row teeth={UPPER} />
        <Row teeth={LOWER} />
      </div>
      <p className="mt-2 text-[11px] text-slate-400">
        FDI notation · tap a tooth to record its condition/procedure · {chart.length} charted.
      </p>

      {sel &&
        (() => {
          const tooth = sel;
          const e = entries[tooth] ?? EMPTY;
          return (
            <div className="mt-3 rounded-lg border border-slate-200 bg-slate-50 p-3">
              <div className="mb-2 flex items-center justify-between">
                <p className="text-sm font-semibold text-slate-700">Tooth {tooth}</p>
                <button
                  type="button"
                  onClick={() => {
                    setEntries((p) => {
                      const n = { ...p };
                      delete n[tooth];
                      return n;
                    });
                    setSel(null);
                  }}
                  className="text-[11px] text-slate-400 hover:text-red-500"
                >
                  Clear
                </button>
              </div>
              <div className="grid grid-cols-1 gap-2 md:grid-cols-3">
                <select className="input" value={e.condition} onChange={(ev) => setField(tooth, "condition", ev.target.value)}>
                  <option value="">Condition…</option>
                  {DENTAL_CONDITIONS.map((c) => (
                    <option key={c} value={c}>
                      {c}
                    </option>
                  ))}
                </select>
                <select className="input" value={e.procedure} onChange={(ev) => setField(tooth, "procedure", ev.target.value)}>
                  <option value="">Procedure…</option>
                  {DENTAL_PROCEDURES.map((p) => (
                    <option key={p} value={p}>
                      {p}
                    </option>
                  ))}
                </select>
                <input className="input" placeholder="Note" value={e.note} onChange={(ev) => setField(tooth, "note", ev.target.value)} />
              </div>
            </div>
          );
        })()}

      {chart.length > 0 && (
        <div className="mt-3 flex flex-wrap gap-1.5">
          {chart.map((c) => (
            <button
              type="button"
              key={c.toothNumber}
              onClick={() => setSel(c.toothNumber)}
              className="rounded-full border border-brand-200 bg-brand-50 px-2 py-0.5 text-[11px] text-brand-700"
            >
              {c.toothNumber}
              {c.procedure ? ` · ${c.procedure}` : c.condition ? ` · ${c.condition}` : ""}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
