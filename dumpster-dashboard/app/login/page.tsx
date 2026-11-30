import { login } from "../actions";
import SecretInput from "./SecretInput";
import SubmitButton from "./SubmitButton";
import "./login.css";

export const metadata = { title: "Staff Sign-in" };

const lockedMessage = (mins?: string) => {
  const n = Number(mins);
  const wait = Number.isInteger(n) && n > 0 ? `${n} minute${n === 1 ? "" : "s"}` : "15 minutes";
  return `Too many attempts. Try again in ${wait}, or ask an admin to help.`;
};

export default async function LoginPage({ searchParams }: { searchParams: Promise<{ error?: string; logout?: string; mins?: string }> }) {
  const sp = await searchParams;
  const error = sp.error === "locked" ? lockedMessage(sp.mins)
    : sp.error ? "That username (or email) and password don't match. Passwords are case-sensitive." : null;
  return (
    <main className="login-panel">
      <div className="login-brand">
        <span className="login-brand-name">Sac State Waste Dashboard</span>
        <h1 className="page-title">Staff sign-in</h1>
        <p className="login-lede">For supervisors and admins managing campus pickups.</p>
      </div>
      {error && <p className="login-message" role="alert">{error}</p>}
      {sp.logout && !error && <p className="login-note" role="status">You&apos;ve been signed out.</p>}
      <form action={login}>
        <label htmlFor="username">Username or email</label>
        <input id="username" name="username" type="text" autoComplete="username" autoCapitalize="none" autoCorrect="off"
          spellCheck={false} required autoFocus aria-invalid={!!sp.error || undefined} />
        <label htmlFor="password">Password</label>
        <SecretInput id="password" name="password" label="password" autoComplete="current-password" required />
        <a className="login-forgot" href="/forgot-password">Forgot password?</a>
        <SubmitButton pendingText="Signing in…">Sign in</SubmitButton>
      </form>
      <p className="login-switch">Driver? <a href="/driver/login">Sign in with your PIN</a></p>
    </main>
  );
}
