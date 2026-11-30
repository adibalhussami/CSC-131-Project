import { getSession, isStaff } from "@/lib/auth";
import { redirect } from "next/navigation";
import { changePassword } from "../actions";
import Preferences from "./Preferences";
import "./settings.css";

export const metadata = { title: "Settings" };

const ROLE_LABEL = { ADMIN: "Admin", EMPLOYEE: "Employee", DRIVER: "Driver" } as const;
const PW_ERRORS: Record<string, string> = {
  current: "Your current password is wrong.",
  short: "The new password must be at least 8 characters.",
  match: "The two new passwords don't match.",
};

// Personal settings for anyone signed in (drivers too). Campus-wide setup is in
// the Admin Panel (/admin).
export default async function SettingsPage({ searchParams }: { searchParams: Promise<{ pw?: string }> }) {
  const session = await getSession();
  if (!session) redirect("/login");
  const sp = await searchParams;
  const staff = isStaff(session);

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
          </dl>

          {staff ? (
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
          ) : (
            <p className="settings-help">Your PIN is set by an admin. If you forget it, ask an admin for a new one.</p>
          )}
        </section>
      </div>
    </main>
  );
}
