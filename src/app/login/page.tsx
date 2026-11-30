import { Suspense } from "react";
import LoginForm from "@/components/LoginForm";

export const dynamic = "force-dynamic";

// Sign-in page. PLATFORM-branded — multi-tenant, so the clinic is resolved from the
// user's account on login (not shown here). Rendered "bare" by the root layout.
export default function LoginPage() {
  return (
    <div className="flex min-h-screen items-center justify-center bg-slate-100 p-4">
      <Suspense fallback={null}>
        <LoginForm />
      </Suspense>
    </div>
  );
}
