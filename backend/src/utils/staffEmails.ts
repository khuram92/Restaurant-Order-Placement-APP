import { sendEmail } from "./mailer.js";

type CredentialsEmail = {
  to: string;
  firstName: string;
  password: string;
  restaurantName: string;
  kind: "welcome" | "reset";
};

/** Emails a manager their login details (new account or password reset) */
export const sendManagerCredentials = async ({
  to,
  firstName,
  password,
  restaurantName,
  kind,
}: CredentialsEmail) => {
  const isWelcome = kind === "welcome";
  const subject = isWelcome
    ? `You're the manager of ${restaurantName}`
    : "Your password has been reset";
  const intro = isWelcome
    ? `You've been added as the manager of <b>${restaurantName}</b>.`
    : `Your password for <b>${restaurantName}</b> has been reset by the admin.`;

  const html = `
    <div style="font-family:Arial,sans-serif;max-width:460px;margin:auto;padding:24px;border:1px solid #e9e4de;border-radius:12px">
      <h2 style="color:#563517;margin:0 0 12px">Hi ${firstName},</h2>
      <p style="color:#2e2117">${intro}</p>
      <p style="color:#2e2117">Log in with <b>Staff Login</b> in the DailyBrew app:</p>
      <table style="background:#f6f3ef;border-radius:8px;padding:12px;width:100%">
        <tr><td style="color:#756555">Email</td><td style="color:#2e2117"><b>${to}</b></td></tr>
        <tr><td style="color:#756555">Password</td><td style="color:#2e2117;font-family:monospace;font-size:16px"><b>${password}</b></td></tr>
      </table>
      <p style="color:#756555;font-size:13px;margin-top:16px">
        You'll be asked to choose your own password the first time you log in. Don't share this email.
      </p>
    </div>
  `;
  const text = `Hi ${firstName}, ${isWelcome ? `you're the manager of ${restaurantName}` : "your password was reset"}. Email: ${to}  Password: ${password}  (you'll be asked to change it when you log in)`;

  await sendEmail(to, subject, html, text);
};
