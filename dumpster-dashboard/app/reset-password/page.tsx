import { completePasswordReset } from "../staffActions";
import SecretInput from "../login/SecretInput";
import SubmitButton from "../login/SubmitButton";
import { MIN_PASSWORD } from "@/lib/accounts";
import { findLink } from "@/lib/passwordReset";
import "../login/login.css";

export const metadata = { title: "Choose a Password", referrer: "no-referrer" };

// Opened from an emailed link (?token=...). Shows why a link can't be used
// instead of failing on submit.
export default async function ResetPasswordPage({ searchParams }: { searchParams: Promise<{ token?: string; error?: string }> }) {
  const sp = await searchParams;
  const link = await findLink(sp.token);
  const invite = link?.purpose === "INVITE";

  if (!link || link.state !== "ok") {
    const why = !link ? "This link isn't valid. It may have been replaced by a newer email."
      : link.state === "used" ? "This link was already used."
        : "This link has expired.";
    return (
      <main className="login-panel">
        <div className="login-brand">
          <span className="login-brand-name">Sac State Waste Dashboard</span>
          <h1 className="page-title">Link can&apos;t be used</h1>
        </div>
        <p className="login-message" role="alert">{why}</p>
        <p className="login-lede">Ask for a new one below, or ask an admin to send you a new invite.</p>
        <p className="login-switch"><a href="/forgot-password">Get a new reset link</a> · <a href="/login">Sign in</a></p>
      </main>
    );
  }

  return (
    <main className="login-panel">
      <div className="login-brand">
        <span className="login-brand-name">Sac State Waste Dashboard</span>
        <h1 className="page-title">{invite ? "Set up your account" : "Choose a new password"}</h1>
        <p className="login-lede">
          {invite ? "Welcome" : "Hi"} {link.user.displayName || link.user.username}. Your username is <b>{link.user.username}</b>.
          {!invite && " Choosing a new password signs you out on every other device."}
        </p>
      </div>
      {sp.error && <p className="login-message" role="alert">{sp.error.slice(0, 120)}</p>}
      <form action={completePasswordReset}>
        <input type="hidden" name="token" value={sp.token} />
        <input type="text" name="username" value={link.user.username} autoComplete="username" readOnly hidden />
        <label htmlFor="password">New password</label>
        <SecretInput id="password" name="password" label="new password" autoComplete="new-password" required minLength={MIN_PASSWORD} />
        <label htmlFor="confirm">New password again</label>
        <SecretInput id="confirm" name="confirm" label="new password again" autoComplete="new-password" required minLength={MIN_PASSWORD} />
        <p className="login-lede" style={{ margin: 0 }}>At least {MIN_PASSWORD} characters.</p>
        <SubmitButton pendingText="Saving…">{invite ? "Set password and sign in" : "Save and sign in"}</SubmitButton>
      </form>
    </main>
  );
}
