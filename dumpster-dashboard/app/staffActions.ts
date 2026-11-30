"use server";

import bcrypt from "bcryptjs";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import type { UserRole } from "@prisma/client";
import { db } from "@/lib/db";
import { createSession, requireAdmin } from "@/lib/auth";
import { audit, clientIp } from "@/lib/audit";
import { normalizeEmail, normalizeUsername, passwordProblem, staffChangeBlocked } from "@/lib/accounts";
import { emailLink, findLink, notifyPasswordChanged } from "@/lib/passwordReset";
import { isRateLimited, rateLimit } from "@/lib/rateLimit";
import { STAFF_LINK_COOKIE, type StaffLink } from "@/lib/staff";

const str = (f: FormData, k: string) => String(f.get(k) ?? "").trim();
const STAFF = "/admin/staff";
const fail = (error: string): never => redirect(`${STAFF}?error=${encodeURIComponent(error)}`);
const roleOf = (v: string): UserRole => (v === "ADMIN" ? "ADMIN" : "EMPLOYEE");
const activeAdmins = () => db.user.count({ where: { role: "ADMIN", active: true } });

// When email isn't set up (or sending failed), the admin sees the link once to
// pass on by hand. Same pattern as new driver PINs.
async function showLinkOnce(l: StaffLink) {
  (await cookies()).set(STAFF_LINK_COOKIE, JSON.stringify(l), {
    httpOnly: true, sameSite: "strict", path: STAFF, maxAge: 600, secure: process.env.NODE_ENV === "production",
  });
}

async function staffById(form: FormData) {
  const id = Number(str(form, "id"));
  const u = Number.isInteger(id) ? await db.user.findFirst({ where: { id, role: { not: "DRIVER" } } }) : null;
  if (!u) fail("That account no longer exists.");
  return u!;
}

export async function createStaff(form: FormData) {
  await requireAdmin();
  const displayName = str(form, "displayName").slice(0, 60);
  const username = normalizeUsername(form.get("username"));
  const email = normalizeEmail(form.get("email"));
  const role = roleOf(str(form, "role"));
  const setup = str(form, "setup") === "password" ? "password" : "invite";
  if (displayName.length < 2) fail("Enter the person's full name.");
  if (!username) fail("Usernames are 3–32 lowercase letters, numbers, dots, dashes or underscores.");
  if (!email) fail("Enter a valid email address. It's used for password resets.");
  if (await db.user.findUnique({ where: { username: username! }, select: { id: true } })) fail(`The username ${username} is taken.`);
  if (await db.user.findUnique({ where: { email: email! }, select: { id: true } })) fail("Another account already uses that email.");

  let passwordHash: string | null = null;
  if (setup === "password") {
    const pw = String(form.get("password") ?? "");
    const problem = passwordProblem(pw, pw);
    if (problem) fail(`Temporary password: ${problem}`);
    passwordHash = await bcrypt.hash(pw, 10);
  }
  const user = await db.user.create({ data: { username: username!, displayName, email, role, passwordHash } });
  await audit("staff.create", { target: user.username, detail: { role, email, setup } });

  if (setup === "invite") {
    const { sent, link } = await emailLink(user, "INVITE");
    if (!sent) await showLinkOnce({ username: user.username, email: email!, link, purpose: "invite" });
    redirect(`${STAFF}?saved=${sent ? "invited" : "created-link"}`);
  }
  redirect(`${STAFF}?saved=created`);
}

export async function updateStaff(form: FormData) {
  const session = await requireAdmin();
  const user = await staffById(form);
  const displayName = str(form, "displayName").slice(0, 60);
  const email = normalizeEmail(form.get("email"));
  const role = roleOf(str(form, "role"));
  if (displayName.length < 2) fail("Enter the person's full name.");
  if (!email) fail("Enter a valid email address.");
  if (await db.user.findFirst({ where: { email: email!, id: { not: user.id } }, select: { id: true } })) fail("Another account already uses that email.");
  if (role !== user.role && role !== "ADMIN") {
    const blocked = staffChangeBlocked("demote", user, session.uid, await activeAdmins());
    if (blocked) fail(blocked);
  }

  await db.user.update({
    where: { id: user.id },
    // A role change signs them out so their next sign-in gets the new access.
    data: { displayName, email, role, ...(role !== user.role ? { sessionVersion: { increment: 1 } } : {}) },
  });
  await audit("staff.update", {
    target: user.username,
    detail: { ...(displayName !== user.displayName && { name: [user.displayName, displayName] }), ...(email !== user.email && { email: [user.email, email] }), ...(role !== user.role && { role: [user.role, role] }) },
  });
  redirect(`${STAFF}?saved=updated`);
}

export async function sendStaffReset(form: FormData) {
  await requireAdmin();
  const user = await staffById(form);
  if (!user.email) fail(`Add an email for ${user.username} first.`);
  if (!user.active) fail("Reactivate the account first.");
  const invite = !user.passwordHash;
  const { sent, link } = await emailLink(user, invite ? "INVITE" : "RESET");
  await audit(invite ? "staff.invite.resend" : "staff.reset.send", { target: user.username, detail: { emailed: sent } });
  if (!sent) await showLinkOnce({ username: user.username, email: user.email!, link, purpose: invite ? "invite" : "reset" });
  redirect(`${STAFF}?saved=${sent ? "reset-sent" : "reset-link"}`);
}

export async function setStaffActive(form: FormData) {
  const session = await requireAdmin();
  const user = await staffById(form);
  const active = str(form, "active") === "true";
  if (!active) {
    const blocked = staffChangeBlocked("deactivate", user, session.uid, await activeAdmins());
    if (blocked) fail(blocked);
  }
  await db.user.update({
    where: { id: user.id },
    data: { active, ...(active ? {} : { sessionVersion: { increment: 1 } }), failedLogins: 0, lockedUntil: null },
  });
  if (!active) await db.passwordResetToken.deleteMany({ where: { userId: user.id, usedAt: null } });
  await audit(active ? "staff.reactivate" : "staff.deactivate", { target: user.username });
  redirect(`${STAFF}?saved=${active ? "reactivated" : "deactivated"}`);
}

export async function deleteStaff(form: FormData) {
  const session = await requireAdmin();
  const user = await staffById(form);
  if (str(form, "confirm") !== "yes") fail("Tick the box to confirm the delete.");
  const blocked = staffChangeBlocked("delete", user, session.uid, await activeAdmins());
  if (blocked) fail(blocked);
  // Tasks assigned to them become unassigned; reset links are deleted with them.
  await db.user.delete({ where: { id: user.id } });
  await audit("staff.delete", { target: user.username, detail: { role: user.role, email: user.email } });
  redirect(`${STAFF}?saved=deleted`);
}

export async function dismissStaffLink() {
  await requireAdmin();
  (await cookies()).delete({ name: STAFF_LINK_COOKIE, path: STAFF });
  redirect(STAFF);
}

// ---- Public: forgot password / set password (staff only) ----

const RESETS_PER_IP = 5; // per 15 minutes
const RESETS_PER_ACCOUNT = 3; // per hour

// Always ends on the same "check your email" message, whether or not the
// account exists, so this can't be used to discover usernames or emails.
export async function requestPasswordReset(form: FormData) {
  const who = str(form, "identifier").toLowerCase().slice(0, 254);
  const ip = (await clientIp()) ?? "unknown";
  const done = () => redirect("/forgot-password?sent=1");
  if (!who) redirect("/forgot-password?error=1");
  if (isRateLimited(`reset-ip:${ip}`, RESETS_PER_IP)) done();
  rateLimit(`reset-ip:${ip}`, RESETS_PER_IP, 15 * 60_000);

  const user = await db.user.findFirst({ where: who.includes("@") ? { email: who } : { username: who } });
  if (!user || user.role === "DRIVER" || !user.active || !user.email) {
    await audit("password.reset.request", { actor: { name: who.slice(0, 100), role: "ANONYMOUS" }, detail: { result: "no-eligible-account" } });
    done();
  }
  const account = user!;
  if (isRateLimited(`reset-user:${account.id}`, RESETS_PER_ACCOUNT)) done();
  rateLimit(`reset-user:${account.id}`, RESETS_PER_ACCOUNT, 60 * 60_000);
  const { sent } = await emailLink(account, account.passwordHash ? "RESET" : "INVITE");
  await audit("password.reset.request", { actor: { id: account.id, name: account.username, role: "ANONYMOUS" }, detail: { emailed: sent } });
  done();
}

export async function completePasswordReset(form: FormData) {
  const token = str(form, "token");
  const back = (error: string): never => redirect(`/reset-password?token=${encodeURIComponent(token)}&error=${encodeURIComponent(error)}`);
  const link = await findLink(token);
  if (!link || link.state !== "ok") redirect(`/reset-password?token=${encodeURIComponent(token)}`);
  const password = String(form.get("password") ?? "");
  const problem = passwordProblem(password, String(form.get("confirm") ?? ""));
  if (problem) back(problem);

  const now = new Date();
  // Claiming the token with a conditional update (only while unused and
  // unexpired) means a link can't be used twice, even by two requests at once.
  const claimed = await db.passwordResetToken.updateMany({ where: { id: link!.id, usedAt: null, expiresAt: { gt: now } }, data: { usedAt: now } });
  if (claimed.count !== 1) redirect(`/reset-password?token=${encodeURIComponent(token)}`);
  const user = await db.user.update({
    where: { id: link!.userId },
    data: { passwordHash: await bcrypt.hash(password, 10), sessionVersion: { increment: 1 }, failedLogins: 0, lockedUntil: null, lastLoginAt: now },
  });
  await db.passwordResetToken.deleteMany({ where: { userId: user.id, usedAt: null } });
  await audit(link!.purpose === "INVITE" ? "password.invite.accept" : "password.reset", { actor: { id: user.id, name: user.username, role: user.role } });
  if (link!.purpose === "RESET") await notifyPasswordChanged(user);
  await createSession({ username: user.username, role: user.role, uid: user.id, name: user.displayName ?? undefined, sv: user.sessionVersion });
  redirect("/?welcome=1");
}
