import nodemailer, { type Transporter } from "nodemailer";

// Sends account emails (password reset, invites, "password changed") through a
// Gmail account with an app password. Without GMAIL_USER/GMAIL_APP_PASSWORD
// (e.g. on a laptop), nothing is sent: the email is printed to the server
// console instead, and callers show links on screen where that makes sense.

export const mailConfigured = () => !!(process.env.GMAIL_USER && process.env.GMAIL_APP_PASSWORD);

let transport: Transporter | null = null;
function transporter() {
  transport ??= nodemailer.createTransport({
    service: "gmail",
    auth: { user: process.env.GMAIL_USER, pass: process.env.GMAIL_APP_PASSWORD?.replace(/\s+/g, "") },
  });
  return transport;
}

// The site address used in emailed links. Never taken from the request's Host
// header, so a forged request can't make a reset email point somewhere else.
export function appUrl() {
  const explicit = process.env.APP_URL?.trim();
  if (explicit) return explicit.replace(/\/+$/, "");
  const vercel = process.env.VERCEL_PROJECT_PRODUCTION_URL?.trim();
  if (vercel) return `https://${vercel.replace(/\/+$/, "")}`;
  return "http://localhost:3000";
}

const escapeHtml = (s: string) => s.replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);

export type Mail = { to: string; subject: string; lines: string[]; link?: { href: string; label: string } };

// Returns true when the email was handed to Gmail. Never throws: a mail
// problem is logged and reported as "not sent".
export async function sendMail(m: Mail): Promise<boolean> {
  const text = [...m.lines, ...(m.link ? ["", `${m.link.label}: ${m.link.href}`] : []), "", "Sac State Waste Dashboard"].join("\n");
  if (!mailConfigured()) {
    console.info(`[mail] Email is not set up (GMAIL_USER / GMAIL_APP_PASSWORD). Would send to ${m.to}: "${m.subject}"\n${text}`);
    return false;
  }
  const html = `<div style="font-family:system-ui,sans-serif;font-size:15px;line-height:1.5;color:#1c1c1c;max-width:520px">
${m.lines.map(l => `<p>${escapeHtml(l)}</p>`).join("\n")}
${m.link ? `<p><a href="${escapeHtml(m.link.href)}" style="display:inline-block;background:#1f6f4a;color:#fff;padding:10px 18px;border-radius:6px;text-decoration:none">${escapeHtml(m.link.label)}</a></p>
<p style="font-size:13px;color:#555">Or paste this link into your browser:<br>${escapeHtml(m.link.href)}</p>` : ""}
<p style="font-size:13px;color:#555">Sac State Waste Dashboard</p></div>`;
  try {
    await transporter().sendMail({
      from: { name: process.env.MAIL_FROM_NAME?.trim() || "Sac State Waste Dashboard", address: process.env.GMAIL_USER! },
      to: m.to, subject: m.subject, text, html,
    });
    return true;
  } catch (err) {
    console.error("[mail] Sending failed:", err instanceof Error ? err.message : err);
    return false;
  }
}
