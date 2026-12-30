import { test, expect } from "@playwright/test";
import { allowedDepth, engineEntitlement } from "../src/lib/engine-tier";
import { reviewArrows, defaults } from "../src/lib/arrows";
import { cueFor } from "../src/lib/cues";
import { Chess, DEFAULT_POSITION } from "chess.js";
import { labels } from "../src/lib/ratings";
test("free engine cap and move badge contract", () => {
  expect(engineEntitlement("premium").name).toBe("Stockfish 19");
  expect([14, 18, 19, 20, 21, 22].map((n) => allowedDepth(n))).toEqual([
    18, 18, 19, 20, 20, 20,
  ]);
  expect(allowedDepth(22, "premium")).toBe(20);
  expect(labels).toEqual({
    forced: "Forced",
    9: "Stunning",
    8: "Critical",
    7: "Best",
    6: "Excellent",
    5: "Solid",
    4: "Opening",
    3: "Inaccuracy",
    "2b": "Miss",
    2: "Mistake",
    1: "Awful",
  });
});
test("tactical arrows only include legal targets", () => {
  const c = new Chess();
  for (const move of ["e4", "e5", "Qh5", "Nc6", "Bc4", "Nf6"]) c.move(move);
  for (const mode of ["attack", "mate"] as const) {
    const arrows = reviewArrows(c.fen(), {
      ...defaults,
      best: false,
      [mode]: true,
    });
    expect(
      arrows.some((a) => a.startSquare === "h5" && a.endSquare === "f7"),
    ).toBe(true);
  }
  const forks = reviewArrows("r3k3/8/8/3N4/8/8/8/4K3 w - - 0 1", {
    ...defaults,
    fork: true,
  });
  expect(
    forks.some((a) => a.startSquare === "d5" && a.endSquare === "c7"),
  ).toBe(true);
  expect(reviewArrows(DEFAULT_POSITION, defaults, "e5")).toEqual([]);
});
test("home waits for personal history without leaking demo data", async ({
  page,
}) => {
  let release!: () => void;
  const waiting = new Promise<void>((resolve) => (release = resolve));
  await page.route("**/api/account", async (route) => {
    await waiting;
    await route.continue();
  });
  await page.goto("/");
  await expect(page.locator(".skeleton")).toBeVisible();
  await expect(page.locator("main")).not.toContainText("Alex Morgan");
  release();
  await expect(page.getByText("Review your first game")).toBeVisible();
  await page.getByText("Import PGN").click();
  await page.locator("textarea").fill('[White "RealPlayer"]\n\n1. d4 d5 *');
  await page.getByText("Import & review").click();
  await page.waitForURL(/review\?game=/);
  await page.goto("/");
  await expect(page.locator(".hero")).toContainText("RealPlayer");
  await expect(page.locator("main")).not.toContainText("Alex Morgan");
});
test("depth command, arrows and locked preview", async ({ page }) => {
  await page.route("**/engine/*.js", (r) =>
    r.fulfill({
      contentType: "application/javascript",
      body: `
 onmessage=({data})=>{
 if(data==='uci')postMessage('uciok')
 if(data==='isready')postMessage('readyok')
 if(data.startsWith('go depth')){
 const d=data.split(' ').at(-1)
 postMessage('info depth '+d+' multipv 1 score cp '+d+' pv e2e4')
 postMessage('bestmove e2e4')
 }
 }`,
    }),
  );
  await page.goto("/review?demo=1");
  await expect(page.locator(".eval")).toHaveText("+0.18");
  const arrow = page.locator('.board marker[id$="e2-e4"]');
  await expect(arrow).toHaveCount(1);
  await page.getByLabel("Best move arrows").click();
  await expect(arrow).toHaveCount(0);
  await page.getByLabel("Depth 20").click();
  await expect(page.locator(".eval")).toHaveText("+0.20");
  await page.getByText("Premium 21–22").click();
  await expect(
    page.getByText("Stockfish 22 (Planned / Preview)"),
  ).toBeVisible();
  await page.getByText("Continue with Stockfish 19").click();
  await expect(page.getByLabel("Depth 20")).toHaveAttribute(
    "aria-pressed",
    "true",
  );
});
test("guest customization persists and muted moves stay silent", async ({
  page,
}) => {
  await page.addInitScript(() => {
    const start = AudioBufferSourceNode.prototype.start;
    AudioBufferSourceNode.prototype.start = function (at) {
      document.body.dataset.sounds = String(
        Number(document.body.dataset.sounds ?? 0) + 1,
      );
      return start.call(this, at);
    };
  });
  await page.goto("/review?demo=1");
  await page.locator(".review").waitFor();
  await page.getByLabel("Account", { exact: true }).click();
  await page.getByText("Customize", { exact: true }).click();
  await page.getByLabel("Piece set").selectOption("Facet");
  await page.getByLabel("Board theme").selectOption("Slate");
  await page.getByLabel("Sound pack").selectOption("Glass");
  await page.getByLabel("Close account").click();
  await page.getByLabel("Mute sounds", { exact: true }).first().click();
  await page.reload();
  await expect(page.locator(".board [data-square=e4]").first()).toHaveCSS(
    "background-color",
    "rgb(223, 230, 238)",
  );
  await expect(
    page.locator(".board [data-piece=wP] svg").first(),
  ).toHaveAttribute("viewBox", "0 0 48 48");
  await page.getByLabel("Next", { exact: true }).click();
  expect(await page.locator("body").getAttribute("data-sounds")).toBeNull();
  await page.getByLabel("Enable sounds", { exact: true }).click();
  await page.getByLabel("Next", { exact: true }).click();
  await expect(page.locator("body")).toHaveAttribute("data-sounds", "1");
  for (const s of ["e4", "e6"])
    await page
      .locator('[data-square="' + s + '"]')
      .first()
      .click();
  await expect(page.locator("body")).toHaveAttribute("data-sounds", "2");
  expect(
    ["e4", "Qxe5", "Qh5+", "O-O", "a8=Q", "Qh7#"].map((m) =>
      cueFor(m, DEFAULT_POSITION),
    ),
  ).toEqual(["move", "capture", "check", "castle", "promotion", "end"]);
});
