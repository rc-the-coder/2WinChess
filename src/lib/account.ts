export type Platform = "lichess" | "chesscom";
export type Profile = {
  preferences?: Partial<import("./preferences").Preferences>;
  userId: string;
  email: string;
  twoFactorEnabled: boolean;
  chesscomUsername?: string;
  premium: boolean;
  lichessUsername?: string;
  tracked: { platform: Platform; usernameLower: string; isPrimary: boolean }[];
};
export type Identity = {
  configured: boolean;
  signupEnabled?: boolean;
  missing?: string[];
  testSender?: boolean;
  resend: boolean;
  profile?: Profile;
};
export async function request<T = Identity>(
  route: string,
  body?: unknown,
): Promise<T> {
  const r = await fetch("/api/" + route, {
    cache: "no-store",
    ...(body
      ? {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(body),
        }
      : {}),
  });
  const data = await r.json();
  if (!r.ok) throw Error(data.error || "Request failed.");
  return data;
}
export function message(e: unknown) {
  return e instanceof Error ? e.message : "Please try again.";
}
