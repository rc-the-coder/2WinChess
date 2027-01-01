// Resolve the same values for status checks, login, signup and email delivery.
// Only capability flags and missing variable names may cross the server boundary.
export function accountConfig(env: Record<string, string | undefined>) {
  const get = (...names: string[]) =>
    names.map((name) => env[name]?.trim()).find(Boolean);
  const values = {
    DATABASE_URL: get("DATABASE_URL", "POSTGRES_URL", "SUPABASE_DB_URL"),
    SUPABASE_URL: get("SUPABASE_URL", "NEXT_PUBLIC_SUPABASE_URL"),
    SUPABASE_PUBLISHABLE_KEY: get(
      "SUPABASE_PUBLISHABLE_KEY",
      "SUPABASE_ANON_KEY",
      "NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY",
      "NEXT_PUBLIC_SUPABASE_ANON_KEY",
      "NEXT_PUBLIC_SUPABASE_PUBLISHABLE_DEFAULT_KEY",
    ),
    SUPABASE_SECRET_KEY: get(
      "SUPABASE_SECRET_KEY",
      "SUPABASE_SERVICE_ROLE_KEY",
    ),
    RESEND_API_KEY: get("RESEND_API_KEY"),
    RESEND_FROM: get("RESEND_FROM", "RESEND_FROM_EMAIL"),
  };
  const configured = !!(
    values.DATABASE_URL &&
    values.SUPABASE_URL &&
    values.SUPABASE_PUBLISHABLE_KEY
  );
  const resend = !!(values.RESEND_API_KEY && values.RESEND_FROM);
  return {
    values,
    status: {
      configured,
      resend,
      signupEnabled: configured && resend && !!values.SUPABASE_SECRET_KEY,
      testSender: resend && /@resend\.dev>?$/i.test(values.RESEND_FROM!),
      missing: Object.entries(values)
        .filter(([, value]) => !value)
        .map(([key]) => key),
    },
  };
}
export const { values: credentials, status: accountStatus } = accountConfig(
  process.env,
);
