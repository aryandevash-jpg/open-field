import nodemailer, { type Transporter } from "nodemailer";
import { env } from "../config/env.js";

// Outgoing email. With SMTP_URL (e.g. smtp://user:pass@smtp.example.com:587)
// mail goes through that server; without it each message is printed to the
// server console, which is enough to follow links in local development.
// Sending never throws: a failed email is logged, and the request that
// triggered it still succeeds (the user can ask for the email again).

export type Mail = { to: string; subject: string; text: string };

let transport: Transporter | undefined;
let override: ((mail: Mail) => Promise<void>) | undefined;

// Tests capture mail instead of sending it.
export const setMailOverride = (fn: ((mail: Mail) => Promise<void>) | undefined) => {
  override = fn;
};

export const sendMail = async (mail: Mail) => {
  try {
    if (override) return await override(mail);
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
