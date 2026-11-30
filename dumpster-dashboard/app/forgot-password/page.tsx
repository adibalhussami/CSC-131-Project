import { requestPasswordReset } from "../staffActions";
import SubmitButton from "../login/SubmitButton";
import { RESET_MINUTES } from "@/lib/accounts";
import "../login/login.css";

export const metadata = { title: "Forgot Password" };

export default async function ForgotPasswordPage({ searchParams }: { searchParams: Promise<{ sent?: string; error?: string }> }) {
  const sp = await searchParams;
  return (
    <main className="login-panel">
      <div className="login-brand">
        <span className="login-brand-name">Sac State Waste Dashboard</span>
        <h1 className="page-title">Forgot your password?</h1>
        <p className="login-lede">
          For staff and admins. Enter your username or email and we&apos;ll email you a link to choose a new password.
        </p>
      </div>
      {sp.sent ? (
        <p className="login-note" role="status">
          If that account exists and has an email on file, a reset link is on its way. It expires in {RESET_MINUTES} minutes.
          Check your spam folder if it doesn&apos;t arrive. No email on your account? Ask an admin to reset your password.
        </p>
      ) : (
        <>
          {sp.error && <p className="login-message" role="alert">Enter your username or email.</p>}
          <form action={requestPasswordReset}>
            <label htmlFor="identifier">Username or email</label>
            <input id="identifier" name="identifier" type="text" autoComplete="username" autoCapitalize="none" autoCorrect="off"
              spellCheck={false} maxLength={254} required autoFocus />
            <SubmitButton pendingText="Sending…">Email me a reset link</SubmitButton>
          </form>
        </>
      )}
      <p className="login-switch"><a href="/login">Back to sign-in</a></p>
      <p className="login-switch">Driver? Ask an admin for a new PIN.</p>
    </main>
  );
}
