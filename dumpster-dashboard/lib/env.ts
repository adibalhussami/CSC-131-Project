// Startup check for required configuration, run once from instrumentation.ts.
// Missing variables fail fast with a message that says where to set them,
// instead of surfacing later as a confusing error on the first request.

export type EnvProblem = { name: string; message: string; fatal: boolean };

const MIN_SECRET_LENGTH = 32;
const WHERE = "Set it in .env (local) or Vercel > Project > Settings > Environment Variables.";

export function checkEnv(env: Record<string, string | undefined> = process.env): EnvProblem[] {
  const production = env.NODE_ENV === "production";
  const problems: EnvProblem[] = [];
  const add = (name: string, message: string, fatal = true) => problems.push({ name, message: `${name}: ${message} ${WHERE}`, fatal });

  const url = env.DATABASE_URL?.trim();
  if (!url) add("DATABASE_URL", "is not set; the app can't reach Postgres.");
  else if (!/^postgres(ql)?:\/\//.test(url)) add("DATABASE_URL", "must be a postgresql:// connection string.");

  const secret = env.AUTH_SECRET ?? "";
  if (!secret) add("AUTH_SECRET", "is not set; nobody can sign in. Generate one with `openssl rand -base64 32`.");
  // Not fatal so an existing deployment with a short secret keeps running;
  // the error is logged on every cold start until it's replaced.
  else if (production && secret.length < MIN_SECRET_LENGTH) {
    add("AUTH_SECRET", `is only ${secret.length} characters; use at least ${MIN_SECRET_LENGTH} (openssl rand -base64 32).`, false);
  }

  const apiKey = env.ADMIN_API_KEY;
  if (apiKey !== undefined && apiKey.length < MIN_SECRET_LENGTH) {
    add("ADMIN_API_KEY", `should be at least ${MIN_SECRET_LENGTH} characters, or unset to turn key access off.`, false);
  }
  // Email (password resets and invites). Optional; without it, admins copy links by hand.
  if (!!env.GMAIL_USER !== !!env.GMAIL_APP_PASSWORD) {
    add(env.GMAIL_USER ? "GMAIL_APP_PASSWORD" : "GMAIL_USER", "is missing, so password reset emails can't be sent. Set both or neither.", false);
  } else if (env.GMAIL_USER && production && !env.APP_URL && !env.VERCEL_PROJECT_PRODUCTION_URL) {
    add("APP_URL", "is not set, so emailed links would point to localhost. Set it to the site's address, e.g. https://your-app.vercel.app.", false);
  }
  return problems;
}

export function validateEnv(env: Record<string, string | undefined> = process.env) {
  const problems = checkEnv(env);
  for (const p of problems) console.error(`[env] ${p.message}`);
  const fatal = problems.filter(p => p.fatal);
  if (fatal.length) throw new Error(`Invalid environment configuration:\n- ${fatal.map(p => p.message).join("\n- ")}`);
}
