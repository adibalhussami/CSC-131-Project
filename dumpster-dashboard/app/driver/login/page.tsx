import { safeReturnTo } from "@/lib/auth";
import { driverLogin } from "../../actions";
import SecretInput from "../../login/SecretInput";
import SubmitButton from "../../login/SubmitButton";
import "../../login/login.css";

export const metadata = { title: "Driver Sign-in" };

function errorMessage(error: string, mins?: string) {
  if (error !== "locked") return "That username and PIN don't match. Check the PIN your supervisor gave you.";
  const n = Number(mins);
  const wait = Number.isInteger(n) && n > 0 ? `${n} minute${n === 1 ? "" : "s"}` : "up to 15 minutes";
  return `Too many wrong PINs, so this account is locked. Wait ${wait}, or ask a supervisor for a new PIN.`;
}

export default async function DriverLoginPage({ searchParams }: { searchParams: Promise<{ error?: string; next?: string; mins?: string }> }) {
  const sp = await searchParams;
  const next = safeReturnTo(sp.next);
  const scanned = new URLSearchParams(next.split("?")[1] ?? "").get("bin")?.slice(0, 30);
  return (
    <main className="login-panel">
      <div className="login-brand">
        <span className="login-brand-name">Sac State Waste Dashboard</span>
        <h1 className="page-title">Driver sign-in</h1>
        <p className="login-lede">
          {scanned ? <>Sign in to log a pickup for bin <b>{scanned}</b>. </> : null}
          Use the username and 6-digit PIN from your supervisor. You&apos;ll stay signed in on this phone for 30 days.
        </p>
      </div>
      {sp.error && <p className="login-message" role="alert">{errorMessage(sp.error, sp.mins)}</p>}
      <form action={driverLogin}>
        <input type="hidden" name="next" value={next} />
        <label htmlFor="username">Username</label>
        <input id="username" name="username" type="text" autoComplete="username" autoCapitalize="none" autoCorrect="off"
          spellCheck={false} required autoFocus placeholder="e.g. maria.lopez" />
        <label htmlFor="pin">PIN</label>
        <SecretInput id="pin" name="pin" label="PIN" inputMode="numeric" pattern="\d{6}" maxLength={6} minLength={6}
          autoComplete="current-password" required placeholder="6 digits" aria-describedby="pin-help" />
        <p className="login-help" id="pin-help">Forgot your PIN? A supervisor can give you a new one.</p>
        <SubmitButton pendingText="Signing in…">Sign in</SubmitButton>
      </form>
      <p className="login-switch">Supervisor or admin? <a href="/login">Staff sign-in</a></p>
    </main>
  );
}
