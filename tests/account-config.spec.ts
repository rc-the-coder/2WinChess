import { test, expect } from "@playwright/test";
import { accountConfig } from "../src/server/account-config";
test("Vercel aliases enable accounts without exposing credentials", () => {
  const env = {
    POSTGRES_URL: "private-db",
    NEXT_PUBLIC_SUPABASE_URL: "project",
    NEXT_PUBLIC_SUPABASE_PUBLISHABLE_DEFAULT_KEY: "public",
    SUPABASE_SERVICE_ROLE_KEY: "secret",
    RESEND_API_KEY: "mail-secret",
    RESEND_FROM_EMAIL: "2WinChess <onboarding@resend.dev>",
  };
  expect(accountConfig(env).status).toEqual({
    configured: true,
    signupEnabled: true,
    resend: true,
    testSender: true,
    missing: [],
  });
  expect(
    accountConfig({ ...env, RESEND_FROM_EMAIL: " " }).status,
  ).toMatchObject({
    configured: true,
    signupEnabled: false,
    resend: false,
    missing: ["RESEND_FROM"],
  });
  expect(
    accountConfig({ ...env, NEXT_PUBLIC_SUPABASE_URL: "" }).status,
  ).toMatchObject({ configured: false, missing: ["SUPABASE_URL"] });
});
