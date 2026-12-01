import { prismaBase as p } from "../src/lib/dbBase";
import { createOtpForPhone, verifyOtpForPhone } from "../src/lib/otp";

function assert(c: boolean, m: string) {
  if (!c) throw new Error("FAIL: " + m);
  console.log("  ✓ " + m);
}

async function main() {
  const staff = await p.staff.findFirst({
    where: { phone: { not: null }, active: true },
    select: { id: true, phone: true, name: true },
  });
  if (!staff?.phone) throw new Error("No demo staff with a phone to test against.");
  const phone = staff.phone;
  console.log(`Testing phone-OTP for ${staff.name} (${phone})\n`);

  const req = await createOtpForPhone(phone);
  assert(!!req.ok && !!req.devCode && /^\d{6}$/.test(req.devCode), "requestOtp returns a 6-digit devCode (demo mode)");
  const code = req.devCode as string;

  assert((await verifyOtpForPhone(phone, "000000")) === null, "a wrong code is rejected");
  assert((await verifyOtpForPhone(phone, "12345")) === null, "a malformed code is rejected");

  const user = await verifyOtpForPhone(phone, code);
  assert(user?.id === staff.id, "the correct code returns the staff user");

  assert((await verifyOtpForPhone(phone, code)) === null, "the code is single-use (rejected after success)");

  const req2 = await createOtpForPhone(phone);
  assert(req2.ok === false && !!req2.error, "a resend within the cooldown is rejected");

  const unknown = await createOtpForPhone("+91 00000 00001");
  assert(unknown.ok === true && !unknown.devCode, "an unknown number gets a generic ok with no code (no enumeration)");

  // cleanup — don't leave an OTP / cooldown on this real demo staff row
  await p.staff.update({ where: { id: staff.id }, data: { otpHash: null, otpExpiresAt: null, otpAttempts: 0, otpLastSentAt: null } });

  console.log("\n✅ ALL OTP CORE CHECKS PASSED");
}

main().catch((e) => { console.error("\n❌", e); process.exit(1); }).finally(() => p.$disconnect());
