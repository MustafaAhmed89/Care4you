import SignupForm from "@/components/SignupForm";

export const dynamic = "force-dynamic";

// Phase 3 — public self-serve signup. Rendered "bare" by the root layout (no staff shell),
// and allowed through the middleware auth gate (see PUBLIC_PREFIXES).
export default function SignupPage() {
  return (
    <div className="flex min-h-screen items-center justify-center bg-slate-100 p-4">
      <SignupForm />
    </div>
  );
}
