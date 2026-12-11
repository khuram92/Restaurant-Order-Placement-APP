import nodemailer, { type Transporter } from "nodemailer";


export const sendEmail = async (
  to: string,
  subject: string,
  html: string,
  text: string,
) => {
  if (process.env.BREVO_API_KEY) return sendWithBrevo(to, subject, html, text);
  return sendWithSmtp(to, subject, html, text);
};

// ---------- Brevo (HTTPS API) ----------

const sendWithBrevo = async (
  to: string,
  subject: string,
  html: string,
  text: string,
) => {
  const email = process.env.BREVO_SENDER_EMAIL;
  if (!email) throw new Error("BREVO_SENDER_EMAIL is missing in .env");

  const res = await fetch("https://api.brevo.com/v3/smtp/email", {
    method: "POST",
    headers: {
      "api-key": process.env.BREVO_API_KEY as string,
      "content-type": "application/json",
      accept: "application/json",
    },
    body: JSON.stringify({
      sender: { name: process.env.BREVO_SENDER_NAME || "DailyBrew", email },
      to: [{ email: to }],
      subject,
      htmlContent: html,
      textContent: text,
    }),
    signal: AbortSignal.timeout(10_000), // never hang a login on a slow email service
  });

  if (!res.ok) {
    // Brevo explains what's wrong (bad key, sender not verified, daily limit…)
    const detail = await res.text().catch(() => "");
    throw new Error(`Brevo ${res.status}: ${detail.slice(0, 300)}`);
  }
};

// ---------- SMTP (local development) ----------

let transporter: Transporter | null = null;

// Created on first use, so .env is already loaded
const getTransporter = (): Transporter => {
  if (transporter) return transporter;

  const { SMTP_HOST, SMTP_PORT, SMTP_USER, SMTP_PASS } = process.env;
  if (!SMTP_HOST || !SMTP_USER || !SMTP_PASS) {
    throw new Error("Email is not set up: add BREVO_API_KEY (or SMTP settings) in .env");
  }

  const port = Number(SMTP_PORT) || 465;
  transporter = nodemailer.createTransport({
    host: SMTP_HOST,
    port,
    secure: port === 465, // 465 = SSL, 587 = STARTTLS
    auth: { user: SMTP_USER, pass: SMTP_PASS },
  });
  return transporter;
};

const sendWithSmtp = async (
  to: string,
  subject: string,
  html: string,
  text: string,
) => {
  await getTransporter().sendMail({
    from: process.env.MAIL_FROM || process.env.SMTP_USER,
    to,
    subject,
    html,
    text,
  });
};