import { sendEmail } from "./mailer.js";
import type { Channel } from "./otp.js";
import { sendSms } from "./sms.js";

const OTP_EXPIRES_MINUTES = Number(process.env.OTP_EXPIRES_MINUTES) || 5;

const otpEmailHtml = (code: string) => `
<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width,initial-scale=1" />
  <meta name="color-scheme" content="light only" />
  <title>Your DailyBrew code</title>
</head>
<body style="margin:0;padding:0;background:#f3ebe2;">
  <!-- Preview text (shows in the inbox list) -->
  <div style="display:none;max-height:0;overflow:hidden;opacity:0;">
    ${code} is your DailyBrew sign-in code. It expires in ${OTP_EXPIRES_MINUTES} minutes.
  </div>

  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#f3ebe2;padding:32px 12px;">
    <tr>
      <td align="center">
        <table role="presentation" width="100%" cellpadding="0" cellspacing="0"
          style="max-width:440px;background:#ffffff;border-radius:20px;overflow:hidden;font-family:Arial,Helvetica,sans-serif;box-shadow:0 6px 24px rgba(61,37,16,0.12);">

          <!-- Brown header -->
          <tr>
            <td align="center" style="background:#563517;padding:28px 24px;">
              <div style="font-family:Georgia,'Times New Roman',serif;font-size:30px;font-weight:bold;color:#ffffff;line-height:1;">
                Daily<span style="color:#c8a888;">Brew</span>
              </div>
              <div style="font-size:12px;letter-spacing:2px;text-transform:uppercase;color:#e9e4de;margin-top:8px;">
                ☕ Fresh coffee, every day
              </div>
            </td>
          </tr>

          <!-- Body -->
          <tr>
            <td style="padding:32px 28px 8px;">
              <h1 style="margin:0 0 8px;font-size:22px;color:#2e2117;">Your sign-in code</h1>
              <p style="margin:0;font-size:15px;line-height:22px;color:#756555;">
                Enter this code in the DailyBrew app to continue.
              </p>
            </td>
          </tr>

          <!-- Code (one tap selects all of it) -->
          <tr>
            <td align="center" style="padding:20px 28px 8px;">
              <div style="display:inline-block;background:#f7f1ea;border:2px dashed #c8a888;border-radius:16px;padding:18px 28px;
                          font-family:'Courier New',Courier,monospace;font-size:36px;font-weight:bold;letter-spacing:10px;color:#3d2510;
                          -webkit-user-select:all;user-select:all;cursor:pointer;">
                ${code}
              </div>
              <div style="font-size:12px;color:#86613f;margin-top:10px;">
                Tap the code to select it, then copy
              </div>
            </td>
          </tr>

          <!-- Expiry badge -->
          <tr>
            <td align="center" style="padding:16px 28px 24px;">
              <span style="display:inline-block;background:#563517;color:#ffffff;font-size:13px;font-weight:bold;
                           border-radius:999px;padding:8px 16px;">
                ⏱ Expires in ${OTP_EXPIRES_MINUTES} minutes
              </span>
            </td>
          </tr>

          <!-- Security tip -->
          <tr>
            <td style="padding:0 28px 28px;">
              <table role="presentation" width="100%" cellpadding="0" cellspacing="0"
                style="background:#f6f3ef;border-left:4px solid #563517;border-radius:10px;">
                <tr>
                  <td style="padding:14px 16px;font-size:13px;line-height:20px;color:#756555;">
                    🔒 <strong style="color:#2e2117;">Keep it private.</strong>
                    DailyBrew will never ask for this code by phone, chat or email.
                    If you didn't try to sign in, you can safely ignore this email.
                  </td>
                </tr>
              </table>
            </td>
          </tr>

          <!-- Footer -->
          <tr>
            <td align="center" style="background:#efe3d6;padding:18px 24px;font-size:12px;line-height:18px;color:#86613f;">
              Sent by DailyBrew · This is an automated message, please don't reply.
            </td>
          </tr>
        </table>
      </td>
    </tr>
  </table>
</body>
</html>
`;

export const sendOtp = async (
  identifier: string,
  channel: Channel,
  code: string,
) => {
  if (channel === "email") {
    await sendEmail(
      identifier,
      `${code} is your DailyBrew code`,
      otpEmailHtml(code),
      `Your DailyBrew code is ${code}. It expires in ${OTP_EXPIRES_MINUTES} minutes.`,
    );
    return;
  }


  await sendSms(
    identifier,
    `Your DailyBrew code is ${code}. It expires in ${OTP_EXPIRES_MINUTES} minutes. Don't share it with anyone.`,
  );
};
