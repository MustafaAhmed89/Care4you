import NextAuth from "next-auth";
import Credentials from "next-auth/providers/credentials";
import bcrypt from "bcryptjs";
import { prismaBase } from "@/lib/dbBase";

// F-23 — real authentication. Email + password verified against the Staff table;
// identity/role travel in a JWT session cookie (no DB session table needed).
//
// NOTE: this module pulls in bcrypt + Prisma (Node runtime only). Do NOT import it
// from middleware (edge) — middleware does a lightweight session-cookie presence
// check instead, and real role enforcement runs server-side (see src/lib/session.ts).
export const { handlers, auth, signIn, signOut } = NextAuth({
  session: { strategy: "jwt" },
  trustHost: true,
  pages: { signIn: "/login" },
  providers: [
    Credentials({
      credentials: { email: {}, password: {} },
      authorize: async (creds) => {
        const email = String(creds?.email || "").trim().toLowerCase();
        const password = String(creds?.password || "");
        if (!email || !password) return null;

        // findFirst (not findUnique): the DB-level UNIQUE(email) index is deferred
        // (see schema note) — seed emails are distinct, so this is unambiguous.
        // Unscoped (prismaBase): login has no clinic in context yet — the staff row IS
        // what tells us the clinic. Email is the global login identity (one email = one clinic).
        const staff = await prismaBase.staff.findFirst({ where: { email } });
        if (!staff || !staff.active || !staff.passwordHash) return null;

        const ok = await bcrypt.compare(password, staff.passwordHash);
        if (!ok) return null;

        // best-effort last-login stamp; never block sign-in on it
        try {
          await prismaBase.staff.update({ where: { id: staff.id }, data: { lastLoginAt: new Date() } });
        } catch {
          /* ignore */
        }

        return { id: staff.id, name: staff.name, email: staff.email, role: staff.role, clinicId: staff.clinicId };
      },
    }),
  ],
  callbacks: {
    async jwt({ token, user }) {
      if (user) {
        (token as any).staffId = (user as any).id;
        (token as any).role = (user as any).role;
        (token as any).clinicId = (user as any).clinicId ?? null;
        token.name = user.name ?? token.name;
      }
      // Self-heal sessions whose JWT predates multi-tenancy (no clinicId claim): look it up
      // from the Staff row so users already logged in when this ships don't hit "no clinic in
      // context". Only runs while the claim is missing — one indexed PK lookup, then cached.
      if (!(token as any).clinicId && (token as any).staffId) {
        try {
          const s = await prismaBase.staff.findUnique({
            where: { id: (token as any).staffId },
            select: { clinicId: true },
          });
          (token as any).clinicId = s?.clinicId ?? null;
        } catch {
          /* ignore — the tenant resolver stays fail-closed if this can't run */
        }
      }
      return token;
    },
    async session({ session, token }) {
      if (session.user) {
        (session.user as any).staffId = (token as any).staffId;
        (session.user as any).role = (token as any).role;
        (session.user as any).clinicId = (token as any).clinicId ?? null;
      }
      return session;
    },
  },
});
