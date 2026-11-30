import type { TokenPurpose } from "@prisma/client";
import { db } from "@/lib/db";
import { INVITE_DAYS, RESET_MINUTES, hashToken, looksLikeToken, newToken, tokenState } from "@/lib/accounts";
import { appUrl, sendMail } from "@/lib/mail";

type Person = { id: number; username: string; displayName: string | null; email: string | null };
const nameOf = (u: Person) => u.displayName?.trim() || u.username;

// Makes a fresh one-time link for this person. Any older unused link for them
// stops working, so only the newest email counts.
export async function issueLink(userId: number, purpose: TokenPurpose) {
  const { token, hash } = newToken();
  const ms = purpose === "INVITE" ? INVITE_DAYS * 86_400_000 : RESET_MINUTES * 60_000;
  await db.$transaction([
    db.passwordResetToken.deleteMany({ where: { userId, usedAt: null } }),
    db.passwordResetToken.create({ data: { userId, tokenHash: hash, purpose, expiresAt: new Date(Date.now() + ms) } }),
  ]);
  return `${appUrl()}/reset-password?token=${token}`;
}

// Emails a reset (or invite) link. Returns the link too, so an admin can copy
// it when email isn't set up; never show it to the person requesting a reset.
export async function emailLink(user: Person, purpose: TokenPurpose) {
  const link = await issueLink(user.id, purpose);
  const sent = !!user.email && await sendMail(purpose === "INVITE"
    ? {
      to: user.email,
      subject: "Your Sac State Waste Dashboard account",
      lines: [
        `Hi ${nameOf(user)},`,
        `An account was created for you on the Sac State Waste Dashboard. Your username is ${user.username}.`,
        `Choose a password to finish setting it up. This link works once and expires in ${INVITE_DAYS} days.`,
      ],
      link: { href: link, label: "Set your password" },
    }
    : {
      to: user.email,
      subject: "Reset your Sac State Waste Dashboard password",
      lines: [
        `Hi ${nameOf(user)},`,
        `Someone asked to reset the password for ${user.username}. If that was you, choose a new password below.`,
        `This link works once and expires in ${RESET_MINUTES} minutes. If you didn't ask for this, you can ignore this email; your password hasn't changed.`,
      ],
      link: { href: link, label: "Choose a new password" },
    });
  return { sent, link };
}

export async function findLink(raw: unknown) {
  if (!looksLikeToken(raw)) return null;
  const t = await db.passwordResetToken.findUnique({
    where: { tokenHash: hashToken(raw) },
    include: { user: { select: { id: true, username: true, displayName: true, email: true, role: true, active: true } } },
  });
  if (!t || t.user.role === "DRIVER" || !t.user.active) return null;
  return { ...t, state: tokenState(t) };
}

export async function notifyPasswordChanged(user: Person) {
  if (!user.email) return;
  await sendMail({
    to: user.email,
    subject: "Your Sac State Waste Dashboard password was changed",
    lines: [
      `Hi ${nameOf(user)},`,
      `The password for ${user.username} was just changed, and you were signed out everywhere else.`,
      "If this wasn't you, contact an admin right away.",
    ],
  });
}
