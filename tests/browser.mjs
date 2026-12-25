// Fireside in a real browser, against a session address, with made-up people:
//   BASE=https://fireside---<id>.revision.site node tests/browser.mjs [folder for screenshots]
// Run it on a machine with room for a browser, not a small laptop. It needs Playwright (PLAYWRIGHT names its index.mjs) and Chromium
// (CHROMIUM names its executable), and a fake microphone, which the flags below give it.
//
// A session takes `x-revision-as` for who's calling, but `/_revision/user` doesn't, so the page is told
// the same person there. Everyone's name is new each run, so the session's boards start empty.
import assert from "node:assert/strict";

const { chromium } = await import(process.env.PLAYWRIGHT ?? "playwright");
const base = process.env.BASE;
if (!base) throw new Error("Set BASE to the session's address.");
const shots = process.argv[2];
const run = Math.random().toString(36).slice(2, 8);
const name = `ann-${run}`;

const browser = await chromium.launch({
  executablePath: process.env.CHROMIUM,
  args: ["--use-fake-ui-for-media-stream", "--use-fake-device-for-media-stream", "--autoplay-policy=no-user-gesture-required"],
});
const errors = [];

/** A device of the account's: "full" or "guest". */
async function device(kind) {
  const context = await browser.newContext({
    viewport: { width: 390, height: 844 },
    deviceScaleFactor: 2,
    permissions: ["microphone"],
    extraHTTPHeaders: { "x-revision-as": name, ...(kind === "guest" ? { "x-revision-device": "guest" } : {}) },
  });
  await context.route("**/_revision/user", (route) =>
    route.fulfill({
      json: { user: { id: `test:${name}`, name, device: { id: `test:${kind}`, name: `A ${kind} device`, kind } } },
    }),
  );
  const page = await context.newPage();
  page.on("pageerror", (error) => errors.push(`${kind}: ${error.message}`));
  page.on("console", (m) => m.type() === "error" && !/Failed to load resource/.test(m.text()) && errors.push(`${kind}: ${m.text()}`));
  page.on("dialog", (dialog) => dialog.accept());
  page.setDefaultTimeout(10_000);
  return page;
}

async function shot(page, label) {
  const wide = await page.evaluate(() => document.documentElement.scrollWidth - innerWidth);
  assert.ok(wide <= 0, `${label} is ${wide}px too wide`);
  const text = await page.evaluate(() => document.body.innerText);
  assert.doesNotMatch(text, /\b(undefined|NaN|null|\[object \w+\])\b/, `${label} shows a stray value`);
  if (shots) await page.screenshot({ path: `${shots}/${label}.png`, fullPage: true });
}

const button = (page, text) => page.getByRole("button", { name: text, exact: true });
const step = (text) => console.log(`ok - ${text}`);

try {
  // The landing page says what Fireside is, links the app and the privacy page, and installs.
  const visitor = await (await browser.newContext({ viewport: { width: 390, height: 844 } })).newPage();
  await visitor.goto(base);
  await visitor.getByRole("heading", { name: "Fireside", exact: true }).waitFor();
  assert.equal(await visitor.getByRole("link", { name: "Open Fireside" }).getAttribute("href"), "/app/");
  const manifest = await visitor.evaluate(async () => (await fetch("/manifest.webmanifest")).json());
  assert.deepEqual(
    manifest.icons.map((icon) => icon.sizes),
    ["192x192", "512x512", "512x512"],
  );
  for (const icon of manifest.icons) assert.equal((await visitor.request.get(base + icon.src)).status(), 200, icon.src);
  assert.equal(await visitor.evaluate(async () => Boolean(await navigator.serviceWorker.ready)), true);
  await shot(visitor, "0-landing");
  await visitor.getByRole("link", { name: "Privacy" }).click();
  await visitor.getByRole("heading", { name: "Fireside's privacy" }).waitFor();
  await visitor.getByText("nothing is recorded").waitFor();
  step("the landing page, the privacy page, the manifest and the service worker");

  // Signed out, the app offers both ways in; "Use a phone" goes to revision's own page for a code.
  await visitor.goto(`${base}/app/`);
  await visitor.getByRole("heading", { name: "Sign in to Fireside" }).waitFor();
  await shot(visitor, "1-signed-out");
  await button(visitor, "Use a phone").click();
  await visitor.waitForURL(/app\.revision\.studio/);
  await visitor.getByText("Use a phone to sign in here").waitFor();
  step("signed out: sign in, or use a phone, on revision's page");

  // Ann's phone (full) and her TV (a guest) open Fireside.
  const phone = await device("full");
  const tv = await device("guest");
  await phone.goto(`${base}/app/`);
  await phone.getByRole("heading", { name: "Boards" }).waitFor();
  await phone.getByText("full device").waitFor();
  for (const [label, path] of [["Your devices", "/devices"], ["Add a device", "/devices/approve"], ["Friends", "/friends"]]) {
    assert.equal(await phone.getByRole("link", { name: label }).getAttribute("href"), `https://app.revision.studio${path}`);
  }
  await shot(phone, "2-home-full");
  await tv.goto(`${base}/app/`);
  await tv.getByText("guest device", { exact: true }).waitFor();
  await tv.getByText("This is a guest device").waitFor();
  assert.equal(await tv.getByRole("link", { name: "Your devices" }).count(), 0);
  assert.equal(await tv.getByRole("link", { name: "This device's accounts" }).getAttribute("href"), "https://app.revision.studio/device");
  await shot(tv, "3-home-guest");
  step("a full device links to revision's devices and friends; a guest doesn't");

  // They talk on the family board, and each sees the other's post without reloading.
  await phone.getByRole("link", { name: /Family/ }).click();
  await tv.getByRole("link", { name: /Family/ }).click();
  await phone.getByLabel("Your post").fill("Dinner at six");
  await button(phone, "Send").click();
  await tv.getByText("Dinner at six").waitFor();
  const sneaky = "<img src=x onerror=\"window.hacked=1\"> <b>bold</b>";
  await tv.getByLabel("Your post").fill(sneaky);
  await button(tv, "Send").click();
  await phone.getByText(sneaky).waitFor();
  assert.equal(await phone.locator(".post img, .post b b").count(), 0);
  assert.equal(await phone.evaluate(() => window.hacked), undefined);
  assert.equal(await phone.locator(".post", { hasText: sneaky }).locator(".tag.guest").count(), 1);
  step("posts arrive live on the other device, as text");

  // The TV deletes only its own; the phone, a full device, may remove the TV's too.
  const tvPost = tv.locator(".post", { hasText: sneaky });
  const phonePostOnTv = tv.locator(".post", { hasText: "Dinner at six" });
  await tvPost.getByRole("button", { name: "Delete" }).waitFor();
  assert.equal(await phonePostOnTv.getByRole("button").count(), 0);
  await shot(tv, "4-board-guest");
  await phone.locator(".post", { hasText: sneaky }).getByRole("button", { name: "Remove" }).click();
  await tv.getByText(sneaky).waitFor({ state: "detached" });
  assert.equal(await tv.getByRole("button", { name: "Show older posts" }).isVisible(), false);
  step("a guest deletes its own posts; a full device removes the account's");

  // Voice: the phone joins, the TV sees it and joins, and they connect.
  await button(phone, "Join voice").click();
  await phone.locator("#voicebar").getByText("Voice: Family").waitFor();
  await tv.getByText(`In voice: ${name}`).waitFor();
  await button(tv, "Join voice").click();
  for (const page of [phone, tv]) {
    await page.locator("#voicebar .talker").nth(1).waitFor({ timeout: 20_000 });
    await page.locator("#voicebar").getByText("connecting").waitFor({ state: "detached", timeout: 25_000 });
    assert.equal(await page.locator("#voicebar").getByText("can't reach").count(), 0);
  }
  // The fake microphone beeps, so someone's ring lights up.
  await phone.locator("#voicebar .talker.speaking").first().waitFor({ timeout: 15_000 });
  await shot(phone, "5-voice");
  await button(phone, "Mute").click();
  await button(phone, "Unmute").waitFor();
  step("voice connects both ways, with a speaking ring and mute");

  // The TV leaves; the phone's call shows only itself soon after.
  await button(tv, "Leave").click();
  assert.equal(await tv.locator("#voicebar").isHidden(), true);
  await phone.waitForFunction(() => document.querySelectorAll("#voicebar .talker").length === 1, null, { timeout: 10_000 });
  // Another screen keeps the call.
  await phone.getByRole("link", { name: "Boards", exact: true }).click();
  await phone.locator("#voicebar").getByText("Voice: Family").waitFor();
  await phone.getByText("1 in voice").waitFor({ timeout: 20_000 });
  await button(phone, "Leave").click();
  assert.equal(await phone.locator("#voicebar").isHidden(), true);
  step("leaving the call, and a call that follows you round the app");

  // Feedback is picked, never typed.
  await button(phone, "Send feedback").click();
  assert.equal(await phone.locator("dialog textarea, dialog input").count(), 0);
  await button(phone, "Close").click();

  assert.deepEqual(errors, []);
  console.log("all passed");
} finally {
  await browser.close();
}
