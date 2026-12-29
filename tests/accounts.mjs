import { PGlite } from "@electric-sql/pglite";
import { PGLiteSocketServer } from "@electric-sql/pglite-socket";
import { createServer } from "node:http";
import { readFileSync } from "node:fs";
import { spawn } from "node:child_process";
import { setTimeout as pause } from "node:timers/promises";
import assert from "node:assert/strict";
import { chromium } from "@playwright/test";
const db = await PGlite.create();
const ids = [crypto.randomUUID(), crypto.randomUUID()];
await db.exec(
  "create schema auth;create table auth.users(id uuid primary key);insert into auth.users values ('" +
    ids.join("'),('") +
    "');",
);
await db.exec(readFileSync("supabase/001_accounts.sql", "utf8"));
await db.exec(readFileSync("supabase/002_preferences.sql", "utf8"));
const socket = new PGLiteSocketServer({
  db,
  port: 3433,
  host: "127.0.0.1",
  maxConnections: 5,
});
await socket.start();
let otp;
const provider = createServer(async (req, res) => {
  let body = "";
  for await (const chunk of req) body += chunk;
  const data = JSON.parse(body);
  res.setHeader("Content-Type", "application/json");
  if (req.url === "/mail") {
    otp = data.text.match(/\d{6}/)[0];
    res.end("{}");
    return;
  }
  const email = data.email;
  res.end(
    JSON.stringify({
      user: { id: ids[Number(email[0])], email },
      access_token: "test",
      refresh_token: "test",
      expires_in: 3600,
      token_type: "bearer",
    }),
  );
});
await new Promise((resolve) => provider.listen(3434, "127.0.0.1", resolve));
const url = "http://127.0.0.1:3435";
const next = spawn(
  process.execPath,
  [
    "--import",
    "./tests/providers.mjs",
    "node_modules/next/dist/bin/next",
    "start",
    "-H",
    "127.0.0.1",
    "-p",
    "3435",
  ],
  {
    stdio: "inherit",
    env: {
      ...process.env,
      DATABASE_URL: "postgres://postgres@127.0.0.1:3433/postgres",
      SUPABASE_URL: "http://127.0.0.1:3434",
      SUPABASE_PUBLISHABLE_KEY: "test",
      RESEND_API_KEY: "test",
      RESEND_FROM: "test@example.com",
    },
  },
);
let browser;
try {
  for (let i = 0; i < 50; i++) {
    if (await fetch(url).catch(() => false)) break;
    await pause(100);
  }
  browser = await chromium.launch({ channel: "chrome" });
  const page = await browser.newPage();
  await page.goto(url);
  const api = async (action, fields = {}, path = "account", status = 200) => {
    const [s, j] = await page.evaluate(
      async ({ path, action, fields }) => {
        const r = await fetch(
          "/api/" + path,
          action
            ? {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({ action, ...fields }),
              }
            : {},
        );
        return [r.status, await r.json()];
      },
      { path, action, fields },
    );
    assert.equal(s, status, JSON.stringify({ action, path, s, j }));
    return j;
  };
  const creds = { email: "0@example.com", password: "example-password" };
  assert.equal((await api("signup", creds)).profile.userId, ids[0]);
  await api("track", { username: "Tester" });
  await api("track", { username: "Second" });
  assert.equal(
    (await api("primary", { username: "second" })).profile.chesscomUsername,
    "second",
  );
  assert.equal(
    (await api("sync", { username: "tester" }, "chesscom")).length,
    2,
  );
  assert.equal((await api("link", { link: "live-124" }, "chesscom")).length, 1);
  const ownerKey = "user:" + ids[0];
  const settings = {
    pieces: "Facet",
    theme: "Midnight",
    pack: "Soft",
    muted: true,
  };
  await api("preferences", { ownerKey, preferences: settings });
  assert.deepEqual((await api(null)).profile.preferences, settings);
  await api(
    "save",
    {
      ownerKey,
      games: [{ id: "test", pgn: "1. e4 *" }],
      solved: ["mate"],
      misses: [
        {
          id: "test:1",
          gameId: "test",
          ply: 1,
          title: "Miss",
          fen: "7k/8/8/8/8/8/P6p/2K5 w - - 0 1",
          solution: "a4",
          hint: "Pawn",
        },
      ],
    },
    "library",
  );
  assert.equal((await api(null, {}, "library")).misses[0].solution, "a4");
  assert.ok((await api("toggle")).challenge);
  assert.ok((await api("verify", { code: otp })).profile.twoFactorEnabled);
  await api("logout");
  await db.exec("update twin.profiles set last_sent=null");
  assert.ok((await api("login", creds)).challenge);
  await api(null, {}, "library", 401);
  await api(
    "verify",
    { code: otp === "000000" ? "000001" : "000000" },
    "account",
    401,
  );
  await api(null, {}, "library", 401);
  assert.equal((await api("verify", { code: otp })).profile.userId, ids[0]);
  await api("verify", { code: otp }, "account", 400);
  await api("logout");
  await api("login", { ...creds, email: "1@example.com" });
  assert.equal(
    (await api("track", { username: "TESTER" })).profile.chesscomUsername,
    "tester",
  );
  const other = await api(null, {}, "library");
  assert.deepEqual((await api(null)).profile.preferences, {});
  await api("preferences", { ownerKey, preferences: settings }, "account", 409);
  assert.equal(
    other.games.length + other.misses.length + other.solved.length,
    0,
  );
  await api("save", { ownerKey, solved: ["mate"] }, "library", 409);
  await api("logout");
  await page.reload();
  await page.getByText("Import PGN").click();
  await page.locator("textarea").fill('[White "GuestPlayer"]\n\n1. d4 d5 *');
  await page.getByText("Import & review").click();
  await page.waitForURL(/review\?game=/);
  await page.getByLabel("Account", { exact: true }).click();
  await page.getByLabel("Email", { exact: true }).fill("1@example.com");
  await page.getByLabel("Password", { exact: true }).fill(creds.password);
  await page.getByRole("button", { name: "Sign in", exact: true }).click();
  await page.getByText("Profile", { exact: true }).click();
  await page.getByText(/Move guest history/).click();
  await page.getByText("Profile", { exact: true }).click();
  assert.equal((await api(null, {}, "library")).games.length, 1);
  assert.equal(await page.getByText(/Move guest history/).count(), 0);
  await page.getByText("Sync & review").click();
  await page.waitForURL(/review\?game=cc-live-124/);
  assert.equal((await api(null, {}, "library")).games.length, 3);
  await page.getByText("Import PGN").click();
  await page.locator("textarea").fill("https://www.chess.com/game/live/123");
  await page.getByText("Import & review").click();
  await page.waitForURL(/review\?game=cc-live-123/);
  assert.equal((await api(null, {}, "library")).games.length, 3);
  console.log(
    "Passed session gating, OTP, owner isolation, primary handles, link and monthly archive checks.",
  );
} finally {
  await browser?.close();
  next.kill();
  provider.close();
  await socket.stop();
  await db.close();
}
