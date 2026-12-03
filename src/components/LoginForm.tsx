"use client";

import { useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import Link from "next/link";
import { signIn } from "next-auth/react";
import { requestOtp } from "@/app/login/actions";
import { DEMO_LOGINS, DEMO_LOGINS_DENTAL, DEMO_PASSWORD, PRODUCT_NAME, PRODUCT_TAGLINE, PRODUCT_INITIALS } from "@/lib/constants";

const DEMO_MODE = process.env.NEXT_PUBLIC_DEMO_MODE !== "false";
const field = "w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-brand-500 focus:outline-none";
const btn = "w-full rounded-lg bg-brand-600 px-4 py-2 text-sm font-semibold text-white hover:bg-brand-700 disabled:opacity-60";
const demoPill = "rounded-full border border-slate-300 bg-slate-50 px-3 py-1 text-xs font-medium text-slate-600 hover:border-brand-400 hover:text-brand-700";
const demoGroupLabel = "mb-1.5 text-[11px] font-semibold uppercase tracking-wide text-slate-400";

type Step = "identifier" | "password" | "otp";

// Two-step sign-in: enter a phone or email → phones get a WhatsApp OTP, emails use a password.
export default function LoginForm() {
  const router = useRouter();
  const params = useSearchParams();
  const callbackUrl = params.get("callbackUrl") || "/";

  const [step, setStep] = useState<Step>("identifier");
  const [identifier, setIdentifier] = useState("");
  const [password, setPassword] = useState("");
  const [code, setCode] = useState("");
  const [devCode, setDevCode] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  const isEmail = (s: string) => s.includes("@");
  function back() {
    setStep("identifier");
    setPassword("");
    setCode("");
    setDevCode(null);
    setError(null);
  }
  function finish(res: { error?: string } | undefined, failMsg: string) {
    setLoading(false);
    if (res?.error) {
      setError(failMsg);
      return;
    }
    router.push(callbackUrl);
    router.refresh();
  }

  async function onContinue(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    const id = identifier.trim();
    if (!id) return setError("Enter your phone number or email.");
    if (isEmail(id)) return setStep("password");
    setLoading(true);
    const res = await requestOtp(id);
    setLoading(false);
    if (!res.ok) return setError(res.error ?? "Could not send a code. Try again.");
    setDevCode(res.devCode ?? null);
    setStep("otp");
  }

  async function onPassword(e: React.FormEvent) {
    e.preventDefault();
    setLoading(true);
    setError(null);
    finish(await signIn("credentials", { email: identifier.trim().toLowerCase(), password, redirect: false }), "Invalid email or password.");
  }

  async function onOtp(e: React.FormEvent) {
    e.preventDefault();
    setLoading(true);
    setError(null);
    finish(await signIn("otp", { phone: identifier.trim(), code: code.trim(), redirect: false }), "That code isn't right or has expired.");
  }

  async function resend() {
    setError(null);
    setLoading(true);
    const res = await requestOtp(identifier.trim());
    setLoading(false);
    if (!res.ok) return setError(res.error ?? "Could not resend.");
    setDevCode(res.devCode ?? null);
  }

  function fillDemo(demoEmail: string) {
    setIdentifier(demoEmail);
    setPassword(DEMO_PASSWORD);
    setError(null);
    setStep("password");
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

      <h1 className="mb-1 text-lg font-semibold text-slate-800">Sign in</h1>
      <p className="mb-4 text-sm text-slate-500">
        {step === "identifier" && "Enter your phone or email to continue."}
        {step === "password" && "Enter your password."}
        {step === "otp" && "Enter the 6-digit code sent to your WhatsApp."}
      </p>

      {step === "identifier" && (
        <form onSubmit={onContinue} className="space-y-3">
          <div>
            <label className="mb-1 block text-xs font-medium text-slate-600">Phone or email</label>
            <input
              value={identifier}
              onChange={(e) => setIdentifier(e.target.value)}
              autoFocus
              required
              className={field}
              placeholder="98860 22334  ·  or you@clinic.com"
            />
          </div>
          {error && <p className="text-sm text-red-600">{error}</p>}
          <button type="submit" disabled={loading} className={btn}>
            {loading ? "Please wait…" : "Continue"}
          </button>
        </form>
      )}

      {step === "password" && (
        <form onSubmit={onPassword} className="space-y-3">
          <div className="flex items-center justify-between text-xs">
            <span className="truncate text-slate-500">{identifier}</span>
            <button type="button" onClick={back} className="shrink-0 font-medium text-brand-700 hover:underline">
              change
            </button>
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium text-slate-600">Password</label>
            <input type="password" autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} autoFocus required className={field} />
          </div>
          {error && <p className="text-sm text-red-600">{error}</p>}
          <button type="submit" disabled={loading} className={btn}>
            {loading ? "Signing in…" : "Sign in"}
          </button>
        </form>
      )}

      {step === "otp" && (
        <form onSubmit={onOtp} className="space-y-3">
          <div className="flex items-center justify-between text-xs">
            <span className="truncate text-slate-500">Code sent to {identifier}</span>
            <button type="button" onClick={back} className="shrink-0 font-medium text-brand-700 hover:underline">
              change
            </button>
          </div>
          {devCode && (
            <div className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-800">
              Demo code: <span className="font-mono text-sm font-semibold tracking-wider">{devCode}</span>
            </div>
          )}
          <div>
            <label className="mb-1 block text-xs font-medium text-slate-600">6-digit code</label>
            <input
              inputMode="numeric"
              autoComplete="one-time-code"
              maxLength={6}
              value={code}
              onChange={(e) => setCode(e.target.value.replace(/\D/g, ""))}
              autoFocus
              required
              className={`${field} text-center font-mono text-lg tracking-[0.5em]`}
              placeholder="••••••"
            />
          </div>
          {error && <p className="text-sm text-red-600">{error}</p>}
          <button type="submit" disabled={loading || code.length !== 6} className={btn}>
            {loading ? "Signing in…" : "Sign in"}
          </button>
          <button type="button" onClick={resend} disabled={loading} className="w-full text-center text-xs font-medium text-brand-700 hover:underline disabled:opacity-60">
            Resend code
          </button>
        </form>
      )}

      {DEMO_MODE && step === "identifier" && (
        <div className="mt-5 border-t border-slate-100 pt-4">
          <p className="mb-2 text-xs font-medium text-slate-500">Demo logins — click to fill, then Sign in</p>
          <p className={demoGroupLabel}>Ortho + Physio clinic</p>
          <div className="flex flex-wrap gap-2">
            {DEMO_LOGINS.map((d) => (
              <button key={d.email} type="button" onClick={() => fillDemo(d.email)} className={demoPill}>
                {d.label}
              </button>
            ))}
          </div>
          <p className={`${demoGroupLabel} mt-3`}>Dental clinic</p>
          <div className="flex flex-wrap gap-2">
            {DEMO_LOGINS_DENTAL.map((d) => (
              <button key={d.email} type="button" onClick={() => fillDemo(d.email)} className={demoPill}>
                {d.label}
              </button>
            ))}
          </div>
        </div>
      )}

      <p className="mt-4 text-center text-xs text-slate-500">
        New clinic?{" "}
        <Link href="/signup" className="font-medium text-brand-700 hover:underline">
          Create an account
        </Link>
      </p>
    </div>
  );
}
