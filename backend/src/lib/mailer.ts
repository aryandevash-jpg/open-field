import nodemailer, { type Transporter } from "nodemailer";
import { env } from "../config/env.js";

// Outgoing email. Priority:
//   1. test override (`setMailOverride`)
//   2. Resend REST API (`RESEND_API_KEY`) — zero extra dependencies
//   3. SMTP (`SMTP_URL`, e.g. smtp://user:pass@smtp.example.com:587)
//   4. server console (local development)
//
// Sending never throws: a failed email is logged, and the request that
// triggered it still succeeds (the user can ask for the email again).

export type Mail = { to: string; subject: string; text: string; html?: string };

const RESEND_ENDPOINT = "https://api.resend.com/emails";

let transport: Transporter | undefined;
let override: ((mail: Mail) => Promise<void>) | undefined;

// Tests capture mail instead of sending it.
export const setMailOverride = (fn: ((mail: Mail) => Promise<void>) | undefined) => {
  override = fn;
};

export const sendViaResend = async (apiKey: string, from: string, mail: Mail) => {
  const response = await fetch(RESEND_ENDPOINT, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${apiKey}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      from,
      to: [mail.to],
      subject: mail.subject,
      text: mail.text,
      ...(mail.html ? { html: mail.html } : {}),
    }),
  });
  if (!response.ok) {
    const details = await response.text().catch(() => "");
    throw new Error(`Resend API error ${response.status}: ${details}`);
  }
};

export const sendMail = async (mail: Mail) => {
  try {
    if (override) return await override(mail);
    if (env.RESEND_API_KEY) {
      await sendViaResend(env.RESEND_API_KEY, env.MAIL_FROM, mail);
      return;
    }
    if (!env.SMTP_URL) {
      console.log(`\n[mail] to: ${mail.to}\n[mail] subject: ${mail.subject}\n${mail.text}\n`);
      return;
    }
    transport ??= nodemailer.createTransport(env.SMTP_URL);
    await transport.sendMail({ from: env.MAIL_FROM, ...mail });
  } catch (error) {
    console.error(`Could not send "${mail.subject}" to ${mail.to}`, error);
  }
};
