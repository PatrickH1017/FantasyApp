// Outbound email with one pluggable transport.
//
// - RESEND_API_KEY + EMAIL_FROM set  → sends through Resend's HTTP API (no SDK needed).
// - otherwise, in development         → prints the email to the terminal so you can
//                                        click the link without any email account.
// - otherwise, in production          → isMailConfigured() is false; callers should
//                                        tell the user the feature isn't available yet.
//
// Anything that needs email later (verification, digests, alert delivery) should go
// through sendEmail() so switching providers is a one-file change.

import { env } from "@/lib/env";

export type Email = {
  to: string;
  subject: string;
  text: string;
  html?: string;
};

export function isMailConfigured(): boolean {
  return Boolean(env.resendApiKey && env.emailFrom) || !env.isProduction;
}

export async function sendEmail(email: Email): Promise<void> {
  if (env.resendApiKey && env.emailFrom) {
    const res = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${env.resendApiKey}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        from: env.emailFrom,
        to: [email.to],
        subject: email.subject,
        text: email.text,
        ...(email.html ? { html: email.html } : {}),
      }),
    });
    if (!res.ok) {
      throw new Error(`Resend rejected the email: ${res.status} ${await res.text()}`);
    }
    return;
  }

  if (!env.isProduction) {
    console.log(
      [
        "",
        "┌──────────── email (dev transport — not actually sent) ────────────",
        `│ to:      ${email.to}`,
        `│ subject: ${email.subject}`,
        "├───────────────────────────────────────────────────────────────────",
        ...email.text.split("\n").map((line) => `│ ${line}`),
        "└───────────────────────────────────────────────────────────────────",
        "",
      ].join("\n"),
    );
    return;
  }

  throw new Error("Email is not configured (set RESEND_API_KEY and EMAIL_FROM).");
}
