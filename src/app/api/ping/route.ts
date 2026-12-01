import { NextResponse } from "next/server";
import { prismaBase } from "@/lib/dbBase";

// Warmup / health ping. Runs a trivial `SELECT 1` so the serverless (scale-to-zero) Neon
// compute stays awake: point a scheduler at it every few minutes during clinic hours to avoid
// cold-start lag on the first click after idle. Unauthenticated and strictly read-only (no
// data is exposed or changed), so any uptime pinger can hit it with zero config.
//
// Scheduling (the non-code half): Vercel Cron only fires daily on the Hobby plan, so it can't
// keep the DB warm — use a free external 1-minute pinger (e.g. cron-job.org) pointed at
// https://<host>/api/ping during clinic hours, or disable Neon autosuspend (paid). See JOURNAL.

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET() {
  const startedAt = Date.now();
  try {
    await prismaBase.$queryRaw`SELECT 1`;
    return NextResponse.json({ ok: true, db: "up", ms: Date.now() - startedAt });
  } catch (e: any) {
    // A cold Neon compute can refuse the very first connection (P1001) while it wakes. Report
    // 503 rather than 500 so the pinger retries and the next ping (wake now in flight) succeeds.
    return NextResponse.json(
      { ok: false, db: "down", error: String(e?.message ?? e) },
      { status: 503 },
    );
  }
}
