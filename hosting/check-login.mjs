import assert from "node:assert/strict";

export function isLocal(url) {
  const { hostname, protocol } = new URL(url);
  return protocol === "http:" && ["127.0.0.1", "localhost", "[::1]"].includes(hostname);
}

export async function expectSignIn(page, next = "/play/") {
  await page.locator("#address").waitFor();
  const state = JSON.parse(await page.locator("#account-state").textContent());
  assert.equal(state.next, next);
  assert.equal(state.player, null);
  assert(state.email);
  assert.equal(await page.locator("#google").isVisible(), !isLocal(page.url()) || state.google);
  assert.equal(await page.locator("#signin button[type=submit]").isVisible(), true);
  assert.equal(await page.locator("#signup, #solo-mode, #online-mode, #drive:visible, #join:visible, #guest-signin:visible").count(), 0);
}

async function expectModes(page, next) {
  const target = new URL(next, page.url());
  for (const [id, online] of [["#drive", "0"], ["#join", "1"]]) {
    const link = page.locator(id);
    if (online === "1" && next.startsWith("/worlds/")) {
      assert.equal(await link.isVisible(), false);
      continue;
    }
    await link.waitFor();
    const url = new URL(await link.getAttribute("href"), page.url());
    assert.equal(url.origin, target.origin);
    assert.equal(url.pathname, target.pathname);
    assert.equal(url.searchParams.get("start"), target.searchParams.get("start"));
    assert.equal(url.searchParams.get("online"), online);
  }
  assert.equal(await page.locator("#address:visible, #google:visible").count(), 0);
}

export async function expectChoices(page, next = "/play/") {
  await page.locator("#signout").waitFor();
  assert.equal(await page.locator("#guest-signin").isVisible(), false);
  await expectModes(page, next);
}

export async function expectGuestChoices(page, next = "/play/") {
  const save = page.locator("#guest-signin");
  await save.waitFor();
  const state = JSON.parse(await page.locator("#account-state").textContent());
  assert.equal(state.guest, true);
  assert.equal(state.player, null);
  assert.equal(state.next, next);
  assert.equal(await page.locator("#signout:visible, #notify:visible").count(), 0);
  const url = new URL(await save.getAttribute("href"), page.url());
  assert.equal(url.origin, new URL(page.url()).origin);
  assert.equal(url.pathname, "/account/");
  assert.equal(url.searchParams.get("next"), next);
  assert.equal(url.searchParams.get("signin"), "1");
  await expectModes(page, next);
}

export async function expectGuestGame(page) {
  await page.locator('meta[name="six-guest"][content="1"]').waitFor({ state: "attached" });
  assert.equal(await page.locator('meta[name="six-driver-number"], script[src="/world-ready.js"]').count(), 0);
  assert.equal(new URL(page.url()).searchParams.get("online"), "0");
  assert(!(await page.context().cookies(page.url())).some(c => c.name.includes("six-player.session_token")));
  await page.locator(".road-view .events").waitFor({ state: "attached", timeout: 60000 });
  await page.locator(".loading").waitFor({ state: "hidden", timeout: 90000 });
}

// run serially on an isolated wrangler dev --local instance. its simulated
// mailbox stores the plain text of each message without recipient headers.
const mail = () => new Set(new Bun.Glob(".wrangler/tmp/email/**/email-text/*.txt")
  .scanSync({ cwd: import.meta.dir, absolute: true }));

export async function signInLocally(page, { next = "/play/", checkWrongCode = false, popup = false } = {}) {
  await expectSignIn(page, next);
  assert(isLocal(page.url()), "simulated sign-in requires a local worker");
  const before = mail();
  await page.fill("#address", "test-" + crypto.randomUUID() + "@example.invalid");
  await page.locator("#signin button[type=submit]").click();
  await page.locator("#otp").waitFor();
  let code;
  for (let i = 0; i < 50 && !code; i++) {
    for (const file of mail()) {
      if (!before.has(file)) code = (await Bun.file(file).text()).match(/Your code is (\d{6})/)?.[1];
    }
    if (!code) await Bun.sleep(100);
  }
  assert(code, "no simulated message from wrangler");
  const verify = page.locator("#verify button[type=submit]");
  if (checkWrongCode) {
    await page.fill("#otp", code === "000000" ? "000001" : "000000");
    await verify.click();
    await page.locator('#otp[aria-invalid="true"]').waitFor();
  }
  await page.fill("#otp", code);
  await verify.click();
  if (popup) return;
  if (next.startsWith("/worlds/")) {
    await page.waitForURL(url => url.pathname === next, { waitUntil: "commit" });
  } else {
    await expectChoices(page, next);
  }
  assert(!new URL(page.url()).searchParams.has("online"));
  assert((await page.context().cookies()).some(c => c.name.includes("six-player.session_token") && c.httpOnly));
}
