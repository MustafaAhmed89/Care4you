"use server";

import { createOtpForPhone, type RequestOtpResult } from "@/lib/otp";

// Public server action for the login page — request a WhatsApp OTP for a phone number.
// Thin wrapper; the logic lives in @/lib/otp so the Auth.js "otp" provider + tests share it.
export async function requestOtp(phone: string): Promise<RequestOtpResult> {
  return createOtpForPhone(phone);
}
