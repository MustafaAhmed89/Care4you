"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { signIn } from "next-auth/react";
import { signUp } from "@/app/signup/actions";
import { PRODUCT_NAME, PRODUCT_TAGLINE, PRODUCT_INITIALS } from "@/lib/constants";
import { SPECIALTY_LABELS, type SpecialtyKey } from "@/lib/specialties";

const SPECIALTY_OPTIONS = Object.entries(SPECIALTY_LABELS) as [SpecialtyKey, string][];
const field =
  "w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-brand-500 focus:outline-none";

export default function SignupForm() {
  const router = useRouter();
  const [form, setForm] = useState({ clinicName: "", specialty: "ORTHO", ownerName: "", phone: "", email: "", password: "" });
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  const set = (k: keyof typeof form) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) =>
    setForm((f) => ({ ...f, [k]: e.target.value }));

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setLoading(true);
    setError(null);
    const fd = new FormData();
    Object.entries(form).forEach(([k, v]) => fd.append(k, v));
    const res = await signUp(fd);
    if (!res.ok) {
      setError(res.error);
      setLoading(false);
      return;
    }
    // Account created — sign the owner in, then land on the dashboard.
    const signin = await signIn("credentials", { email: res.email, password: form.password, redirect: false });
    setLoading(false);
    if (signin?.error) {
      router.push("/login");
      return;
    }
    router.push("/");
    router.refresh();
  }

  return (
    <div className="w-full max-w-sm rounded-2xl border border-slate-200 bg-white p-6 shadow-card">
      <div className="mb-6 flex items-center gap-3">
        <span className="flex h-11 w-11 items-center justify-center rounded-xl bg-brand-600 text-sm font-bold text-white">
          {PRODUCT_INITIALS}
        </span>
        <div className="min-w-0">
          <p className="truncate text-base font-semibold text-slate-800">{PRODUCT_NAME}</p>
          <p className="truncate text-xs text-slate-400">{PRODUCT_TAGLINE}</p>
        </div>
      </div>

      <h1 className="mb-1 text-lg font-semibold text-slate-800">Create your clinic</h1>
      <p className="mb-4 text-sm text-slate-500">Set up your workspace in under a minute.</p>

      <form onSubmit={submit} className="space-y-3">
        <div>
          <label className="mb-1 block text-xs font-medium text-slate-600">Clinic name</label>
          <input value={form.clinicName} onChange={set("clinicName")} required placeholder="e.g. Sunrise Clinic" className={field} />
        </div>
        <div>
          <label className="mb-1 block text-xs font-medium text-slate-600">Specialty</label>
          <select value={form.specialty} onChange={set("specialty")} className={field}>
            {SPECIALTY_OPTIONS.map(([key, label]) => (
              <option key={key} value={key}>
                {label}
              </option>
            ))}
          </select>
        </div>
        <div>
          <label className="mb-1 block text-xs font-medium text-slate-600">Your name</label>
          <input value={form.ownerName} onChange={set("ownerName")} required placeholder="Dr. …" className={field} />
        </div>
        <div>
          <label className="mb-1 block text-xs font-medium text-slate-600">Phone (WhatsApp)</label>
          <input type="tel" value={form.phone} onChange={set("phone")} required placeholder="98860 22334" className={field} />
          <p className="mt-1 text-xs text-slate-400">You'll sign in with a code sent here.</p>
        </div>
        <div>
          <label className="mb-1 block text-xs font-medium text-slate-600">Email</label>
          <input type="email" autoComplete="username" value={form.email} onChange={set("email")} required className={field} />
        </div>
        <div>
          <label className="mb-1 block text-xs font-medium text-slate-600">Password</label>
          <input type="password" autoComplete="new-password" value={form.password} onChange={set("password")} required minLength={8} className={field} />
          <p className="mt-1 text-xs text-slate-400">At least 8 characters.</p>
        </div>
        {error && <p className="text-sm text-red-600">{error}</p>}
        <button
          type="submit"
          disabled={loading}
          className="w-full rounded-lg bg-brand-600 px-4 py-2 text-sm font-semibold text-white hover:bg-brand-700 disabled:opacity-60"
        >
          {loading ? "Creating your clinic…" : "Create clinic"}
        </button>
      </form>

      <p className="mt-4 text-center text-xs text-slate-500">
        Already have an account?{" "}
        <Link href="/login" className="font-medium text-brand-700 hover:underline">
          Sign in
        </Link>
      </p>
    </div>
  );
}
