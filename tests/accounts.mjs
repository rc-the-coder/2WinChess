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
await db.exec(readFileSync("supabase/003_training.sql", "utf8"));
await db.exec(readFileSync("supabase/004_verification.sql", "utf8"));
await db.exec(
  "create role anon;create role authenticated;create role service_role bypassrls;",
);
await db.exec(readFileSync("supabase/005_puzzle_pack.sql", "utf8"));
const socket = new PGLiteSocketServer({
  db,
  port: 3433,
  host: "127.0.0.1",
  maxConnections: 5,
});
await socket.start();
let otp,
  adminRequests = 0,
  rejectCreation = true;
const provider = createServer(async (req, res) => {
  let body = "";
  for await (const chunk of req) body += chunk;
  if (req.url.startsWith("/auth/v1/admin/")) {
    adminRequests++;
    assert.equal(req.method, "POST");
    assert.equal(req.headers.apikey, "test-admin");
  }
  const data = JSON.parse(body);
  res.setHeader("Content-Type", "application/json");
  if (req.url === "/mail") {
    otp = data.text.match(/\d{6}/)[0];
    if (data.subject.includes("Welcome")) {
      assert.match(data.html, /2WinChess/);
      assert.ok(data.html.includes(otp));
    }
    res.end("{}");
    return;
  }
  const email = data.email;
  if (req.url === "/auth/v1/signup")
    throw Error("Default Supabase confirmation triggered");
  if (req.url === "/auth/v1/admin/users") {
    assert.equal(data.email_confirm, true);
    if (rejectCreation) {
      res.statusCode = 401;
      res.end(JSON.stringify({ message: "Invalid API key" }));
      return;
    }
    res.end(JSON.stringify({ id: ids[0], email }));
    return;
  }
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
      // PGlite has a single backend connection.
      DATABASE_POOL_SIZE: "1",
      DATABASE_URL: "postgres://postgres@127.0.0.1:3433/postgres",
      SUPABASE_URL: "http://127.0.0.1:3434",
      SUPABASE_SECRET_KEY: "test-admin",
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

  assert.deepEqual((await api(null)).missing, []);
  assert.equal((await api(null)).signupEnabled, true);
  const importGame = (link, status = 200) =>
    api("import", { url: link }, "import", status);
  for (const link of [
    "lichess.org/AbCd1234/black#3",
    "https://lichess.org/study/AbCd1234/Chapter1",
    "https://lichess.org/study/AbCd1234",
  ]) {
    const result = await importGame(link);
    assert.match(result.pgn, /d4 d5/);
    assert.doesNotMatch(result.pgn, /Second/);
  }
  assert.equal(
    (await importGame("https://www.chess.com/game/live/124")).id,
    "cc-live-124",
  );
  assert.equal(
    (await importGame("chess.com/analysis/game/daily/456")).id,
    "cc-daily-456",
  );
  for (const [key, status] of [
    ["Rate0001", 429],
    ["Priv0001", 403],
    ["Slow0001", 504],
    ["bad", 400],
  ])
    await importGame("https://lichess.org/" + key, status);
  await importGame("https://lichess.org.example.org/AbCd1234", 400);
  await importGame("https://chess.com@lichess.org/AbCd1234", 400);

  const fresh = await importGame("https://www.chess.com/game/125?ref=share");
  assert.match(fresh.pgn, /1\. e4 e5/);
  assert.equal(fresh.source.verified, false);
  const recent = await importGame("https://www.chess.com/game/128");
  assert.equal(recent.source.verified, true);
  assert.deepEqual(recent.source.clocks, [594.2, 580.3]);
  assert.deepEqual(recent.source.white, {
    name: "tester",
    rating: 814,
    country: "ca",
  });
  assert.deepEqual(recent.source.black, {
    name: "other",
    rating: 826,
    country: "us",
    flair: {
      description: "Brilliant!!",
      image: "https://images.chesscomfiles.com/chess-flair/chess/brilliant.png",
    },
  });
  assert.equal(
    (await importGame("https://www.chess.com/game/129")).source.verified,
    false,
  );
  await importGame("https://www.chess.com/game/126", 404);
  await importGame("https://www.chess.com/game/127", 400);
  const proof = await importGame("https://lichess.org/AbCd1234");
  assert.equal(proof.source.verified, false);
  assert.deepEqual(proof.source.clocks, [59.42, 58.03]);
  assert.equal(
    (await importGame("https://www.chess.com/game/124")).source.verified,
    true,
  );
  assert.equal(
    (await importGame("https://www.chess.com/game/123")).source.verified,
    false,
  );
  assert.equal(proof.source.white.name, "ActualWhite");
  assert.equal(proof.source.contentHash.length, 64);
  const checked = await api(
    "check",
    {
      check: [
        proof,
        { ...proof, pgn: proof.pgn + " " },
        { ...proof, source: { ...proof.source, verified: true } },
        { ...proof, source: { ...proof.source, white: { name: "Fake" } } },
      ],
    },
    "import",
  );
  assert.ok(checked[0]);
  assert.equal(checked[1], null);
  assert.equal(checked[2], null);
  assert.equal(checked[3], null);
  const guestPage = await browser.newPage();
  await guestPage.goto(url + "/review");
  for (const [link, id, move] of [
    [
      "https://lichess.org/study/AbCd1234/Chapter1",
      "study-AbCd1234-Chapter1",
      "d4",
    ],
    ["https://www.chess.com/game/124", "cc-live-124", "e4"],
    ["https://www.chess.com/game/daily/456", "cc-daily-456", "c4"],
  ]) {
    await guestPage.getByText("Import PGN").click();
    await guestPage.getByLabel("PGN", { exact: true }).fill(link);
    await guestPage.getByText("Import & review").click();
    await guestPage.waitForURL(url + "/review?game=" + id, { timeout: 5000 });
    await guestPage
      .locator(".moves button")
      .first()
      .filter({ hasText: move })
      .waitFor({ timeout: 5000 });
  }
  await guestPage.goto(url + "/review");
  await guestPage.getByText("Import PGN").click();
  await guestPage.locator("textarea").fill("https://lichess.org/AbCd1234");
  await guestPage.getByText("Import & review").click();
  await guestPage.waitForURL(/game=li-AbCd1234/);
  await guestPage.reload();
  await guestPage.getByRole("button", { name: "Report", exact: true }).click();
  await guestPage
    .locator(".gameReport")
    .getByText(/ActualWhite/)
    .waitFor({ timeout: 5000 });
  assert.doesNotMatch(
    await guestPage.locator(".gameReport").innerText(),
    /Fake|9999/,
  );
  assert.match(
    await guestPage.locator(".gameReport").innerText(),
    /Unverified PGN/,
  );
  await guestPage.close();
  const creds = { email: "0@example.com", password: "example-password" };
  assert.ok((await api("signup", creds)).challenge);
  assert.equal(adminRequests, 0);
  assert.match(otp, /^\d{6}$/);
  assert.match(
    (
      await api(
        "verify",
        { code: otp, password: creds.password },
        "account",
        503,
      )
    ).error,
    /SUPABASE_SECRET_KEY/,
  );
  assert.equal(adminRequests, 1);
  await api(null, {}, "library", 401);
  rejectCreation = false;
  assert.ok((await api("signup", creds)).challenge);
  const pending = (
    await db.query("select * from twin.challenges where purpose='signup'")
  ).rows[0];
  assert.equal(pending.code_hash.length, 64);
  assert.notEqual(pending.code_hash, otp);
  await api("signup", creds, "account", 429);
  await api(null, {}, "library", 401);
  await api(
    "verify",
    { code: otp === "000000" ? "000001" : "000000", password: creds.password },
    "account",
    401,
  );
  assert.equal(
    (await api("verify", { code: otp, password: creds.password })).profile
      .userId,
    ids[0],
  );
  await api("verify", { code: otp, password: creds.password }, "account", 400);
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
  const li = { platform: "lichess", username: "tester" };
  await api("track", { ...li, username: "../bad" }, "account", 400);
  assert.equal((await api("track", li)).profile.lichessUsername, "tester");
  assert.equal((await api("sync", li, "lichess"))[0].id, "li-AbCd1234");
  await api("track", { ...li, username: "Other" });
  assert.equal(
    (await api("primary", { ...li, username: "other" })).profile
      .lichessUsername,
    "other",
  );
  assert.equal(
    (await api("remove", { ...li, username: "other" })).profile.lichessUsername,
    "tester",
  );
  await api("remove", li);
  await api("sync", li, "lichess", 400);
  const ownerKey = "user:" + ids[0];
  const settings = {
    pieces: "Facet",
    theme: "Midnight",
    pack: "Soft",
    muted: true,
    mutedPacks: ["Stone"],
  };
  await api("preferences", {
    ownerKey,
    preferences: { ...settings, premium: true },
  });
  const account = (await api(null)).profile;
  assert.equal(account.premium, false);
  const catalog = await api(null, {}, "puzzles");
  assert.equal(catalog.remaining, 5);
  assert(!catalog.items[0].solution);
  for (const { id } of catalog.items.slice(0, 4))
    await api("start", { id }, "puzzles");
  assert.equal((await api("retry", { id: "mate" }, "puzzles")).remaining, 1);
  const statuses = await page.evaluate(
    async (ids) =>
      Promise.all(
        ids.map(
          async (id) =>
            (
              await fetch("/api/puzzles", {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({ id }),
              })
            ).status,
        ),
      ),
    catalog.items.slice(4, 6).map((p) => p.id),
  );
  assert.deepEqual(statuses.sort(), [200, 429]);
  await api("save", { ownerKey, solved: ["smother"] }, "library", 403);
  await db.exec("update twin.puzzle_days set day=day-1");
  assert.equal((await api(null, {}, "puzzles")).remaining, 5);
  assert.deepEqual((await api(null)).profile.preferences, settings);
  await api("start", { id: "mate" }, "puzzles");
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
  const miss = (await api(null, {}, "library")).misses[0];
  await api(
    "save",
    {
      ownerKey,
      misses: Array.from({ length: 26 }, (_, i) => ({
        ...miss,
        id: "extra:" + i,
      })),
    },
    "library",
  );
  const latest = (await api(null, {}, "library")).misses;
  assert.equal(latest.length, 5);
  assert.equal(latest[0].id, "extra:25");
  assert.ok(latest.some((x) => x.id === miss.id));
  await api("save", { ownerKey, solved: [miss.id] }, "library");
  await api("save", { ownerKey, solved: ["extra:0"] }, "library", 403);
  const overflow = await api(
    "save",
    { ownerKey, misses: [{ ...miss, id: "blocked" }] },
    "miss-puzzles",
  );
  assert.equal(overflow.upgrade, "/premium");
  assert.deepEqual(overflow.misses, latest);
  await api(
    "save",
    { ownerKey, misses: [{ ...miss, id: "blocked2" }] },
    "library",
  );
  assert.equal(
    (await db.query("select count(*)::int as n from twin.misses")).rows[0].n,
    5,
  );
  await page.goto(url + "/miss-puzzles?game=blocked");
  await page.waitForURL(/\/premium$/, { timeout: 8000 });
  await page
    .getByRole("heading", { name: "Premium Coming Soon" })
    .waitFor({ timeout: 5000 });
  await page.getByText("Back to Miss Puzzles").click();
  await page.getByText(/Tracking paused/).waitFor({ timeout: 5000 });
  await db.exec("update twin.miss_days set day=day-1");
  assert.equal((await api(null, {}, "miss-puzzles")).misses.length, 0);
  await api("save", { ownerKey, misses: latest.slice(0, 4) }, "miss-puzzles");
  await Promise.all(
    ["last-a", "last-b"].map((id) =>
      api("save", { ownerKey, misses: [{ ...miss, id }] }, "miss-puzzles"),
    ),
  );
  const locked = await api(null, {}, "miss-puzzles");
  assert.equal(locked.misses.length, 5);
  assert.equal(locked.misses.filter((m) => m.id.startsWith("last-")).length, 1);
  assert.equal(locked.locked, true);
  assert.match(locked.missDay, /^\d{4}-\d{2}-\d{2}$/);
  await db.exec(
    "insert into public.puzzles(puzzle_id,fen,moves,rating,themes) values ('ABCDE','rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1','e2e4 e7e5 g1f3 b8c6',1195,array['opening','fork'])",
  );
  const pack = await api(
    null,
    {},
    "puzzles?theme=fork&minRating=1100&maxRating=1200",
  );
  assert.equal(pack.items[0].id, "lichess:ABCDE");
  assert.equal(pack.items[0].solution, undefined);
  assert.equal((await api(null, {}, "puzzles?theme=pin")).items.length, 0);
  await page.goto(url + "/puzzles");
  await page.getByLabel("Theme", { exact: true }).selectOption("fork");
  await page
    .getByRole("heading", { name: "Fork #ABCDE" })
    .waitFor({ timeout: 5000 });
  await page.getByRole("button", { name: "Start puzzle" }).click();
  await page.getByText(/Black to move/).waitFor({ timeout: 5000 });
  const drill = await api("start", { id: "lichess:ABCDE" }, "puzzles");
  assert.match(drill.item.fen, / b /);
  assert.equal(drill.item.solution, "e5");
  assert.deepEqual(drill.item.continuation, ["Nf3", "Nc6"]);
  await api("save", { ownerKey, solved: [drill.item.id] }, "library");
  await db.exec(
    `update twin.profiles set preferences=preferences || '{"premium":true}'::jsonb`,
  );
  await api("preferences", { ownerKey, preferences: settings });
  assert.equal((await api(null)).profile.premium, true);
  await api(
    "save",
    {
      ownerKey,
      misses: Array.from({ length: 26 }, (_, i) => ({
        ...miss,
        id: "premium:" + i,
      })),
    },
    "miss-puzzles",
  );
  assert.equal((await api(null, {}, "library")).misses.length, 25);
  assert.equal(
    (await api("start", { id: "smother" }, "puzzles")).remaining,
    null,
  );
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
  await page.goto(url);
  await page.getByText("Import PGN").click();
  await page.locator("textarea").fill('[White "GuestPlayer"]\n\n1. d4 d5 *');
  await page.getByText("Import & review").click();
  await page.waitForURL(/review\?game=/);
  await page.evaluate(() =>
    localStorage.setItem(
      "2win:preferences:guest:" + localStorage.getItem("2win:deviceId"),
      JSON.stringify({ theme: "Ocean", pack: "Soft", pieces: "Arc" }),
    ),
  );
  await page.getByLabel("Account", { exact: true }).click();
  await page.getByLabel("Email", { exact: true }).fill("1@example.com");
  await page.getByLabel("Password", { exact: true }).fill(creds.password);
  await page.getByRole("button", { name: "Sign in", exact: true }).click();
  await page.getByText("Profile", { exact: true }).click();
  assert.equal((await api(null)).profile.preferences.theme, "Ocean");
  await page.getByText(/Move guest history/).click();
  await page.getByText("Profile", { exact: true }).click();
  assert.equal((await api(null, {}, "library")).games.length, 1);
  assert.equal(await page.getByText(/Move guest history/).count(), 0);
  await page.getByText("Sync & review").click();
  await page.waitForURL(/review\?game=cc-live-124/);
  assert.equal((await api(null, {}, "library")).games.length, 3);
  await page.getByText("Import PGN").click();
  await page
    .locator("textarea")
    .fill("https://www.chess.com/game/123?ref=share");
  await page.getByText("Import & review").click();
  await page.waitForURL(/review\?game=cc-live-123/);
  assert.equal((await api(null, {}, "library")).games.length, 3);
  await api("track", li);
  await page.goto(url + "/history");
  await page.getByRole("button", { name: "Recent games" }).click();
  await page.getByRole("button", { name: /Lichess \/ tester/ }).click();
  await page.locator("dialog[open] .drillList button").first().click();
  await page.waitForURL(/review\?game=li-AbCd1234/);
  const imported = (await api(null, {}, "library")).games.find(
    (g) => g.id === "li-AbCd1234",
  );
  assert.equal(imported.source.verified, true);
  assert.equal(imported.source.white.name, "ActualWhite");
  await api(
    "save",
    {
      ownerKey: "user:" + ids[1],
      games: [{ ...imported, id: "spoof", pgn: "1. e4 *" }],
    },
    "library",
  );
  assert.ok(
    !(await api(null, {}, "library")).games.find((g) => g.id === "spoof")
      .source,
  );
  await page.goto(url + "/puzzles");
  await page.getByText("Start puzzle").click();
  await page.getByText(/4 of 5 new puzzles left/).waitFor();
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
