import { getSession, isStaff } from "@/lib/auth";
import { redirect } from "next/navigation";
import { db } from "@/lib/db";
import { changeMyEmail, changePassword } from "../actions";
import Preferences from "./Preferences";
import "./settings.css";

export const metadata = { title: "Settings" };

const ROLE_LABEL = { ADMIN: "Admin", EMPLOYEE: "Employee", DRIVER: "Driver" } as const;
const PW_ERRORS: Record<string, string> = {
  current: "Your current password is wrong.",
  short: "The new password must be at least 8 characters.",
  match: "The two new passwords don't match.",
};
const EMAIL_MESSAGES: Record<string, string> = {
  invalid: "Enter a valid email address.",
  current: "Your current password is wrong.",
  taken: "Another account already uses that email.",
};

// Personal settings for anyone signed in (drivers too). Campus-wide setup is in
// the Admin Panel (/admin).
export default async function SettingsPage({ searchParams }: { searchParams: Promise<{ pw?: string; em?: string }> }) {
  const session = await getSession();
  if (!session) redirect("/login");
  const sp = await searchParams;
  const staff = isStaff(session);
  const email = staff ? (await db.user.findUnique({ where: { id: session.uid }, select: { email: true } }))?.email ?? null : null;

  return (
    <main className="settings-page">
      <h1 className="page-title">Settings</h1>
      <p className="page-intro">
        Your own preferences.{session.role === "ADMIN" && <> Campus setup (buildings, bins, drivers, rates, data) is in the <a href="/admin">Admin Panel</a>.</>}
      </p>

      <div className="settings-stack">
        <Preferences showStartPage={staff} />

        <section className="card prefs-card" aria-labelledby="account-h">
          <h2 id="account-h">Account</h2>
          <dl className="account-facts">
            <div><dt>Signed in as</dt><dd>{session.name ?? session.username}</dd></div>
            <div><dt>Username</dt><dd><code>{session.username}</code></dd></div>
            <div><dt>Role</dt><dd>{ROLE_LABEL[session.role]}</dd></div>
            {staff && <div><dt>Email</dt><dd>{email ?? <span className="cell-none">None yet</span>}</dd></div>}
          </dl>

          {staff ? (
            <>
            {!email && (
              <p className="banner banner-info">
                <b>Add your email</b> so you can reset your password if you forget it. It&apos;s only used for account recovery.
              </p>
            )}
            <details className="pw-details" open={!!sp.em || !email}>
              <summary>{email ? "Change email" : "Add your email"}</summary>
              {sp.em === "ok" && <p className="banner">Email saved.</p>}
              {sp.em && EMAIL_MESSAGES[sp.em] && <p className="banner banner-error">{EMAIL_MESSAGES[sp.em]}</p>}
              <form action={changeMyEmail} className="record-form">
                <div>
                  <label htmlFor="email">Email</label>
                  <input id="email" name="email" type="email" autoComplete="email" maxLength={254} defaultValue={email ?? ""} required />
                </div>
                <div>
                  <label htmlFor="email-current">Current password</label>
                  <input id="email-current" name="current" type="password" autoComplete="current-password" required />
                </div>
                <button className="btn" type="submit">Save Email</button>
              </form>
            </details>
            <details className="pw-details" open={!!sp.pw}>
              <summary>Change password</summary>
              {sp.pw === "ok" && <p className="banner">Password changed.</p>}
              {sp.pw && PW_ERRORS[sp.pw] && <p className="banner banner-error">{PW_ERRORS[sp.pw]}</p>}
              <form action={changePassword} className="record-form">
                <div>
                  <label htmlFor="current">Current password</label>
                  <input id="current" name="current" type="password" autoComplete="current-password" required />
                </div>
                <div>
                  <label htmlFor="next">New password</label>
                  <input id="next" name="next" type="password" autoComplete="new-password" minLength={8} required />
                </div>
                <div>
                  <label htmlFor="confirm">New password again</label>
                  <input id="confirm" name="confirm" type="password" autoComplete="new-password" minLength={8} required />
                </div>
                <button className="btn" type="submit">Change Password</button>
              </form>
            </details>
            </>
          ) : (
            <p className="settings-help">Your PIN is set by an admin. If you forget it, ask an admin for a new one.</p>
          )}
        </section>
      </div>
    </main>
  );
}
