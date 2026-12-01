"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { UserPlus, KeyRound, Power, PowerOff } from "lucide-react";
import { createStaff, setStaffActive, resetStaffPassword } from "@/app/actions";
import { ROLE_LABELS } from "@/lib/constants";

type StaffRow = { id: string; name: string; role: string; phone: string | null; email: string | null; active: boolean };

const ROLE_OPTIONS = Object.entries(ROLE_LABELS) as [string, string][];

export default function StaffManager({ staff, currentStaffId }: { staff: StaffRow[]; currentStaffId: string }) {
  const router = useRouter();

  const [add, setAdd] = useState({ name: "", role: "FRONT_DESK", phone: "", email: "", password: "" });
  const [addErr, setAddErr] = useState<string | null>(null);
  const [adding, setAdding] = useState(false);

  const [resetFor, setResetFor] = useState<string | null>(null);
  const [resetPw, setResetPw] = useState("");
  const [resetErr, setResetErr] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);

  async function submitAdd(e: React.FormEvent) {
    e.preventDefault();
    setAdding(true);
    setAddErr(null);
    const fd = new FormData();
    Object.entries(add).forEach(([k, v]) => fd.append(k, v));
    const res = await createStaff(fd);
    setAdding(false);
    if (!res.ok) {
      setAddErr(res.error ?? "Could not add this team member.");
      return;
    }
    setAdd({ name: "", role: "FRONT_DESK", phone: "", email: "", password: "" });
    router.refresh();
  }

  async function toggleActive(row: StaffRow) {
    setBusyId(row.id);
    const fd = new FormData();
    fd.append("id", row.id);
    fd.append("active", String(!row.active));
    await setStaffActive(fd);
    setBusyId(null);
    router.refresh();
  }

  async function submitReset(id: string) {
    setResetErr(null);
    setBusyId(id);
    const fd = new FormData();
    fd.append("id", id);
    fd.append("password", resetPw);
    const res = await resetStaffPassword(fd);
    setBusyId(null);
    if (!res.ok) {
      setResetErr(res.error ?? "Could not reset the password.");
      return;
    }
    setResetFor(null);
    setResetPw("");
    router.refresh();
  }

  return (
    <div className="space-y-5">
      {/* Add team member */}
      <div className="rounded-2xl border border-slate-200 bg-white shadow-card">
        <div className="border-b border-slate-100 px-5 py-3">
          <p className="flex items-center gap-2 text-sm font-semibold text-slate-800">
            <UserPlus size={16} className="text-brand-600" /> Add a team member
          </p>
          <p className="text-xs text-slate-400">They sign in with their phone + a WhatsApp code. Email + password are an optional non-WhatsApp fallback.</p>
        </div>
        <form onSubmit={submitAdd} className="grid grid-cols-2 gap-4 p-5">
          <div>
            <label className="label">Name</label>
            <input value={add.name} onChange={(e) => setAdd({ ...add, name: e.target.value })} required className="input" />
          </div>
          <div>
            <label className="label">Role</label>
            <select value={add.role} onChange={(e) => setAdd({ ...add, role: e.target.value })} className="input">
              {ROLE_OPTIONS.map(([key, label]) => (
                <option key={key} value={key}>
                  {label}
                </option>
              ))}
            </select>
          </div>
          <div className="col-span-2">
            <label className="label">Phone (WhatsApp)</label>
            <input type="tel" value={add.phone} onChange={(e) => setAdd({ ...add, phone: e.target.value })} required className="input" placeholder="98860 22334" />
          </div>
          <p className="col-span-2 border-t border-slate-100 pt-3 text-xs text-slate-400">Optional — a non-WhatsApp fallback login:</p>
          <div>
            <label className="label">Email (optional)</label>
            <input type="email" value={add.email} onChange={(e) => setAdd({ ...add, email: e.target.value })} className="input" />
          </div>
          <div>
            <label className="label">Password (optional)</label>
            <input type="text" value={add.password} onChange={(e) => setAdd({ ...add, password: e.target.value })} minLength={8} className="input" placeholder="min 8 characters" />
          </div>
          {addErr && <p className="col-span-2 text-sm text-red-600">{addErr}</p>}
          <div className="col-span-2 flex justify-end">
            <button type="submit" disabled={adding} className="btn-primary disabled:opacity-60">
              {adding ? "Adding…" : "Add team member"}
            </button>
          </div>
        </form>
      </div>

      {/* Staff list */}
      <div className="rounded-2xl border border-slate-200 bg-white shadow-card">
        <div className="border-b border-slate-100 px-5 py-3">
          <p className="text-sm font-semibold text-slate-800">Team ({staff.length})</p>
        </div>
        <ul className="divide-y divide-slate-100">
          {staff.map((s) => (
            <li key={s.id} className="px-5 py-3">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="min-w-0">
                  <p className="text-sm font-medium text-slate-800">
                    {s.name}
                    {s.id === currentStaffId && <span className="ml-2 text-xs font-normal text-slate-400">(you)</span>}
                    {!s.active && <span className="ml-2 rounded-full bg-slate-100 px-2 py-0.5 text-[11px] font-medium text-slate-500">Deactivated</span>}
                  </p>
                  <p className="text-xs text-slate-500">
                    {ROLE_LABELS[s.role] ?? s.role} · {s.phone ?? "no phone"}{s.email ? ` · ${s.email}` : ""}
                  </p>
                </div>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      setResetErr(null);
                      setResetPw("");
                      setResetFor(resetFor === s.id ? null : s.id);
                    }}
                    className="btn-ghost btn-sm"
                  >
                    <KeyRound size={14} /> Reset password
                  </button>
                  <button
                    type="button"
                    disabled={busyId === s.id || (s.active && s.id === currentStaffId)}
                    onClick={() => toggleActive(s)}
                    title={s.active && s.id === currentStaffId ? "You can't deactivate your own account" : ""}
                    className="btn-ghost btn-sm disabled:opacity-40"
                  >
                    {s.active ? <PowerOff size={14} /> : <Power size={14} />} {s.active ? "Deactivate" : "Activate"}
                  </button>
                </div>
              </div>
              {resetFor === s.id && (
                <div className="mt-3 flex flex-wrap items-center gap-2 rounded-lg bg-slate-50 p-3">
                  <input
                    type="text"
                    value={resetPw}
                    onChange={(e) => setResetPw(e.target.value)}
                    minLength={8}
                    placeholder="New temporary password (min 8)"
                    className="input flex-1"
                  />
                  <button type="button" disabled={busyId === s.id || resetPw.length < 8} onClick={() => submitReset(s.id)} className="btn-primary btn-sm disabled:opacity-60">
                    Set password
                  </button>
                  <button type="button" onClick={() => setResetFor(null)} className="btn-ghost btn-sm">
                    Cancel
                  </button>
                  {resetErr && <p className="w-full text-sm text-red-600">{resetErr}</p>}
                </div>
              )}
            </li>
          ))}
        </ul>
      </div>
    </div>
  );
}
