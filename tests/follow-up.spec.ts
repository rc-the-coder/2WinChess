import { test, expect } from "@playwright/test";
test("preview uses the previous position, steps through candidates and restores the game", async ({
  page,
}) => {
  await page.route("**/engine/*.js", (r) =>
    r.fulfill({
      contentType: "application/javascript",
      body: `
 let black;
 onmessage=({data})=>{
 if(data==='uci')postMessage('uciok');
 if(data==='isready')postMessage('readyok');
 if(data.startsWith('position'))black=data.includes(' b ');
 if(data.startsWith('go ')){
 postMessage('info depth 18 multipv 1 score cp '+(black?'400':'0')+' pv '+(black?'e7e5':'d2d4 d7d5 c2c4'));
 if(!black)postMessage('info depth 18 multipv 2 score cp -5 pv c2c4 e7e5');
 postMessage('bestmove d2d4')
 }
 }
 `,
    }),
  );
  await page.goto("/review?demo=1");
  await page.getByLabel("Next", { exact: true }).click();
  const square = (sq: string) =>
    page.locator('.board [data-square="' + sq + '"] [data-piece="wP"]').first();
  await expect(square("e4")).toBeVisible();
  await page.getByText("Show Best Moves").click();
  await expect(square("e2")).toBeVisible();
  await expect(page.locator(".candidate")).toHaveCount(2);
  await expect(page.locator('.board marker[id$="d2-d4"]')).toHaveCount(1);
  await page.getByLabel("Next preview move").click();
  await expect(square("d4")).toBeVisible();
  await page.getByLabel("Previous preview move").click();
  await page.locator(".candidate").last().click();
  await page.evaluate(() => {
    const start = AudioBufferSourceNode.prototype.start;
    AudioBufferSourceNode.prototype.start = function (at) {
      document.body.dataset.ticks =
        (document.body.dataset.ticks ?? "") + this.buffer?.duration + ",";
      start.call(this, at);
    };
  });
  await page.getByText("Replay line").click();
  await expect(page.getByText("Preview 2 / 2")).toBeVisible();
  await expect(square("c4")).toBeVisible();
  await expect(page.locator("body")).toHaveAttribute(
    "data-ticks",
    "0.08,0.08,",
  );
  await page.getByLabel("Mute sounds", { exact: true }).first().click();
  await page.getByText("Replay line").click();
  await expect(page.getByText("Preview 0 / 2")).toBeVisible();
  await expect(page.getByText("Preview 2 / 2")).toBeVisible();
  await expect(page.locator("body")).toHaveAttribute(
    "data-ticks",
    "0.08,0.08,",
  );
  await page.getByText("Hide Best Moves").click();
  await expect(square("e4")).toBeVisible();
  await expect(page.getByLabel("Review line")).toHaveCount(0);
  await page.getByText("Show Best Moves").click();
  await page.getByLabel("First", { exact: true }).click();
  await expect(page.locator(".candidate")).toHaveCount(0);
});
test("import error opens a focused PGN fallback and accepts a game", async ({
  page,
}) => {
  await page.goto("/review");
  await page.getByText("Import PGN").click();
  const field = page.locator("textarea");
  await field.fill("https://lichess.org.example.com/12345678");
  await page.getByText("Import & review").click();
  await expect(page.getByRole("dialog").getByRole("alert")).toContainText(
    "Unsupported host",
  );
  await page.getByText("Paste PGN instead").click();
  await expect(field).toBeFocused();
  await expect(field).toHaveValue("");
  await field.fill("1. e4 e5 *");
  await page.getByText("Import & review").click();
  await expect(page.locator(".moves button")).toHaveCount(2);
});
test("sound previews and account presets persist per guest", async ({
  page,
}) => {
  await page.addInitScript(() => {
    const start = AudioBufferSourceNode.prototype.start;
    AudioBufferSourceNode.prototype.start = function (at) {
      document.body.dataset.preview = String(this.buffer?.duration);
      start.call(this, at);
    };
  });
  const customize = async () => {
    await page.goto("/review?demo=1");
    await page.locator(".stage").waitFor();
    await page.getByLabel("Account", { exact: true }).click();
    await page.getByText("Customize", { exact: true }).click();
  };
  await customize();
  await page.getByLabel("Board theme").selectOption("Ocean");
  await page.getByLabel("Piece set").selectOption("Arc");
  await page.getByLabel("Sound pack").selectOption("Stone");
  await page.getByLabel("Preview sound").selectOption("stunning");
  await page.getByRole("button", { name: "Preview Stone" }).click();
  await expect(page.locator("body")).toHaveAttribute("data-preview", "0.48");
  await page.getByRole("button", { name: "Mute Stone" }).click();
  await customize();
  await expect(page.getByLabel("Board theme")).toHaveValue("Ocean");
  await expect(page.getByLabel("Piece set")).toHaveValue("Arc");
  await expect(page.getByLabel("Sound pack")).toHaveValue("Stone");
  await expect(
    page.getByRole("button", { name: "Preview Stone" }),
  ).toBeDisabled();
});
