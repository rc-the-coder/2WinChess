import { test, expect } from "@playwright/test";
test("spotlight follows flipped squares, replaces effects and respects Hype FX and motion", async ({
  page,
}) => {
  await page.addInitScript(() => {
    const start = AudioBufferSourceNode.prototype.start;
    AudioBufferSourceNode.prototype.start = function (at) {
      if (Math.abs((this.buffer?.duration ?? 0) - 0.29) < 0.001)
        document.body.dataset.critical = "true";
      start.call(this, at);
    };
    OscillatorNode.prototype.start = () => {
      document.body.dataset.oscillator = "true";
    };
  });
  await page.route("**/engine/*.js", (r) =>
    r.fulfill({
      contentType: "application/javascript",
      body: `
 let black=false;
 onmessage=({data})=>{
 if(data==="uci")postMessage("uciok");
 if(data==="isready")postMessage("readyok");
 if(data.startsWith("position"))black=data.includes(" b ");
 if(data.startsWith("go ")){
 const pv=black?"h2h1q":"a2a4";
 postMessage("info depth 18 multipv 1 score cp 0 pv "+pv);
 if(!black)postMessage("info depth 18 multipv 2 score cp -250 pv a2a3");
 postMessage("bestmove "+pv);
 }
 }
 `,
    }),
  );
  await page.goto("/review?demo=1&game=ending");
  const first = page.locator(".moves button").nth(0),
    second = page.locator(".moves button").nth(1);
  const layer = page.locator(".impact");
  const toggle = page.getByRole("button", { name: "Hype FX" });
  await expect(first.locator(".rating")).toHaveAttribute("title", "Critical");
  await expect(second.locator(".rating")).toHaveAttribute("title", "Best");
  await page.getByText("Flip board").click();
  await first.click();
  await expect(layer.locator(".twinkle")).toHaveCount(3);
  await expect(layer.locator(".spotShade,.playedArrow")).toHaveCount(0);
  await expect(layer.locator(".twinkle").first()).toHaveCSS(
    "fill",
    "rgb(69, 103, 155)",
  );
  await expect(page.locator("body")).toHaveAttribute("data-critical", "true");
  await second.click();
  await expect(layer).toHaveCount(1);
  await expect(layer.locator(".twinkle")).toHaveCount(1);
  await expect(layer.locator(".spotShade,.playedArrow")).toHaveCount(0);
  await expect(layer.locator(".twinkle")).toHaveCSS("fill", "rgb(39, 131, 71)");
  await toggle.click();
  await first.click();
  await expect(layer).toHaveCount(0);
  await expect(page.locator("body")).not.toHaveAttribute(
    "data-oscillator",
    "true",
  );
  await page.reload();
  await expect(toggle).toHaveAttribute("aria-pressed", "false");
  await page.emulateMedia({ reducedMotion: "reduce" });
  await toggle.click();
  await first.click();
  await expect(first).toHaveAttribute("aria-current", "step");
  await expect(layer.locator(".twinkle")).toHaveCount(3);
});

test("flipped Qd1+ can replay a visible slash despite device reduced motion", async ({
  page,
}) => {
  // Stockfish already sees M2 because the queen sacrifice is the solution.
  await page.route("**/engine/*.js", (r) =>
    r.fulfill({
      contentType: "application/javascript",
      body: `
  let fen="";
  onmessage=({data})=>{
    if(data==="uci")postMessage("uciok");
    if(data==="isready")postMessage("readyok");
    if(data.startsWith("position"))fen=data;
    if(!data.startsWith("go "))return;
    const pv=fen.includes("2Bq1B2")?"mate 2 pv d4d1 e3d1 e8e1":fen.includes(" w ")?"mate -1 pv e3d1 e8e1":"mate 1 pv e8e1";
    postMessage("info depth "+data.split(" ")[2]+" multipv 1 score "+pv);
    postMessage("bestmove "+pv.split(" ")[3]);
  }
  `,
    }),
  );
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.addInitScript(() => {
    const start = AudioBufferSourceNode.prototype.start;
    AudioBufferSourceNode.prototype.start = function (at) {
      if (Math.abs((this.buffer?.duration ?? 0) - 0.48) < 0.001)
        document.body.dataset.bass = "true";
      start.call(this, at);
    };
  });
  await page.goto("/review");
  await page.getByText("Import PGN").click();
  await page
    .locator("textarea")
    .fill(
      '[SetUp "1"]\n[FEN "4r1k1/p2p1ppp/1p6/8/2Bq1B2/4N1P1/PPn2P1P/5KNb b - - 0 20"]\n\n20... Qd1+ 21. Nxd1 Re1# 0-1',
    );
  await page.getByText("Import & review").click();
  await expect(
    page.locator(".moves button").first().locator(".rating"),
  ).toHaveAttribute("title", "Stunning", { timeout: 15000 });
  await page.getByText("Flip board").click();
  await page.locator(".moves button").first().click();
  const layer = page.locator(".impact");

  await expect(layer).toHaveCSS("opacity", "1");
  await page.getByText("Replay FX").click();
  await expect(layer.locator(".spotShade")).toHaveCount(1);
  await expect(layer.locator(".playedArrow")).toHaveCSS(
    "stroke",
    "rgb(99, 216, 255)",
  );
  expect(
    await layer
      .locator('mask rect[fill="black"]')
      .evaluateAll((nodes) =>
        nodes.map((n) => [n.getAttribute("x"), n.getAttribute("y")]),
      ),
  ).toEqual([
    ["400", "300"],
    ["400", "0"],
  ]);
  await expect(layer.locator(".impactCut").first()).toHaveCSS(
    "animation-name",
    "impactSlice",
  );
  await expect(layer).toHaveCSS("opacity", "1");
  await expect(page.locator("body")).toHaveAttribute("data-bass", "true");
  const banner = page.locator(".stunningBanner");
  await expect(banner).toHaveText("Stunning!");
  await expect(banner).toHaveCSS("opacity", "1");
  const diamond = await page.locator(".board .rating").boundingBox();
  const label = await banner.boundingBox();
  expect(label!.x).toBeGreaterThan(diamond!.x + diamond!.width - 1);
  expect(label!.y).toBeGreaterThanOrEqual(
    (await page.locator(".stage .board").boundingBox())!.y,
  );
  await expect(page.locator(".board [data-square=d1] .rating")).toHaveAttribute(
    "title",
    "Stunning",
  );
  await page.getByText("Hype FX").click();
  await expect(layer).toHaveCount(0);
});
