// Opening a text from a link: https://…/#z=<deflate-raw, base64url> or #text=<base64url>.
import test from "node:test";
import assert from "node:assert/strict";
import { deflateRawSync } from "node:zlib";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";
import { loadApp } from "./harness.mjs";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const read = (p) => readFileSync(join(ROOT, p), "utf8");

const TEXT = "# Проверка ссылки 🔗\n\nПривет, мир! 👋 Emoji: 🚀✅\nSecond line.";
const zOf = (t) => deflateRawSync(Buffer.from(t, "utf8")).toString("base64url");
const textOf = (t) => Buffer.from(t, "utf8").toString("base64url");
const toStd = (b64url) => {
  const s = b64url.replace(/-/g, "+").replace(/_/g, "/");
  return s + "=".repeat((4 - (s.length % 4)) % 4);
};

async function open(opts) {
  const ctx = loadApp(opts);
  await ctx.app.linkDone;
  return ctx;
}

async function follow(ctx, hash) {
  ctx.location.hash = hash;
  ctx.window.dispatch("hashchange");
  await ctx.app.linkDone;
}

const linkShown = (ctx) => ctx.$("link-status").style.display === "flex";

test("#z= opens the text straight in the review stage", async () => {
  const ctx = await open({ hash: "#z=" + zOf(TEXT) });
  const { app } = ctx;
  assert.equal(app.text, TEXT);
  assert.equal(app.tab.stage, "review");
  assert.equal(app.tabs.length, 1, "the untouched empty tab of a fresh page is reused");
  assert.ok(ctx.$("tabs").textContent.includes("Проверка ссылки 🔗"), "auto name is the first line");
  assert.ok(!linkShown(ctx));
});

test("#text= opens the text, with \\r\\n normalised", async () => {
  const ctx = await open({ hash: "#text=" + textOf(TEXT.replace(/\n/g, "\r\n")) });
  assert.equal(ctx.app.text, TEXT);
  assert.equal(ctx.app.tab.stage, "review");
});

test("a long text (tens of KB) survives both formats", async () => {
  const long = Array.from({ length: 1500 }, (_, i) => `Строка ${i} — line ${i} 🚀`).join("\n");
  assert.ok(Buffer.byteLength(long) > 40000);
  for (const hash of ["#z=" + zOf(long), "#text=" + textOf(long)]) {
    const ctx = await open({ hash });
    assert.equal(ctx.app.text, long);
  }
});

test("base64url and standard base64, padded and unpadded", async () => {
  // pick a text whose encodings contain - and _ (base64url) / + and / (standard)
  let t = TEXT;
  for (let i = 0; !/[-_]/.test(textOf(t)) || textOf(t).length % 4 === 0; i++) t = TEXT + "?".repeat(i) + "~>";
  const url = textOf(t);
  const std = toStd(url);
  assert.ok(/[+/]/.test(std) && std.endsWith("="));
  for (const p of [url, url + "=".repeat((4 - (url.length % 4)) % 4), std, std.replace(/=+$/, "")]) {
    const ctx = await open({ hash: "#text=" + p });
    assert.equal(ctx.app.text, t, p);
  }
  const z = zOf(TEXT);
  for (const p of [z, toStd(z), toStd(z).replace(/=+$/, "")]) {
    const ctx = await open({ hash: "#z=" + p });
    assert.equal(ctx.app.text, TEXT, p);
  }
});

test("a space in the payload is read as '+', line breaks and tabs are dropped", async () => {
  let t = TEXT;
  for (let i = 0; !toStd(textOf(t)).includes("+"); i++) t = TEXT + "!".repeat(i) + "~>";
  const std = toStd(textOf(t));
  const mangled = std.replace(/\+/g, " ");
  const wrapped = mangled.slice(0, 10) + "\n\t" + mangled.slice(10, 20) + "\r\n" + mangled.slice(20);
  const ctx = await open({ hash: "#text=" + wrapped });
  assert.equal(ctx.app.text, t);
  const enc = await open({ hash: "#text=" + encodeURIComponent(mangled) });
  assert.equal(enc.app.text, t, "a percent-encoded payload is decoded too");
});

test("the fragment is stripped, the path and query kept", async () => {
  const ctx = await open({ hash: "#z=" + zOf(TEXT), pathname: "/text-review/", search: "?tap=1" });
  assert.equal(ctx.history.calls.length, 1);
  assert.equal(ctx.history.calls[0][2], "/text-review/?tap=1");
  assert.equal(ctx.location.hash, "");
  assert.equal(ctx.location.pathname, "/text-review/");
  assert.equal(ctx.location.search, "?tap=1");
});

test("an unrelated fragment is left alone", async () => {
  const ctx = await open({ hash: "#foo" });
  assert.equal(ctx.history.calls.length, 0);
  assert.equal(ctx.location.hash, "#foo");
  assert.equal(ctx.app.tab.stage, "paste");
  await follow(ctx, "#section-2");
  assert.equal(ctx.history.calls.length, 0);
  assert.ok(!linkShown(ctx));
});

test("reopening the same link switches to its tab instead of adding one", async () => {
  // a draft already holds this text in a background tab
  const first = await open({ hash: "#z=" + zOf(TEXT) });
  first.app.activateTab(first.app.newTab());
  first.$("paste-input").value = "other text";
  first.app.saveDraft();
  const seed = Object.fromEntries(first.localStorage._map);

  const ctx = await open({ storage: seed, hash: "#text=" + textOf(TEXT) });
  const { app } = ctx;
  assert.equal(app.tabs.length, 2, "initial load adds no tab");
  assert.equal(app.text, TEXT);
  const linked = app.tab;

  app.activateTab(app.tabs.find((x) => x !== linked));
  await follow(ctx, "#z=" + zOf(TEXT));
  assert.equal(app.tabs.length, 2, "hashchange adds no tab");
  assert.equal(app.tab, linked);
  assert.equal(ctx.history.calls.length, 2);
});

test("a new link opens in a new tab next to a busy one", async () => {
  const ctx = await open({ hash: "#z=" + zOf(TEXT) });
  await follow(ctx, "#z=" + zOf("Другой текст 🙂"));
  assert.equal(ctx.app.tabs.length, 2);
  assert.equal(ctx.app.text, "Другой текст 🙂");
  assert.equal(ctx.app.tab.stage, "review");
});

test("a matching tab still in the paste stage goes straight to review", async () => {
  const ctx = await open();
  ctx.$("paste-input").value = TEXT;
  ctx.app.activateTab(ctx.app.newTab());
  assert.equal(ctx.app.tabs.length, 2);
  await follow(ctx, "#text=" + textOf(TEXT));
  assert.equal(ctx.app.tabs.length, 2);
  assert.equal(ctx.app.tab, ctx.app.tabs[0]);
  assert.equal(ctx.app.tab.stage, "review");
  assert.equal(ctx.app.text, TEXT);
});

test("broken data leaves the tabs alone and shows a dismissible message", async () => {
  const ctx = await open();
  ctx.app.startReview("# Mine\n\nkeep me");
  ctx.app.saveDraft();
  const draft = ctx.localStorage.getItem("reviewDraft");
  const broken = [
    "#z=",
    "#z=@@not base64@@",
    "#z=" + textOf("plain, not deflated"),
    "#text=" + Buffer.from([0xff, 0xfe, 0xc3]).toString("base64url"),
    "#text=" + textOf("  \n\t "),
    "#z=" + zOf(" \n "),
    "#text=A",
  ];
  for (const hash of broken) {
    ctx.$("link-status").style.display = "none";
    await follow(ctx, hash);
    assert.equal(ctx.app.tabs.length, 1, hash);
    assert.equal(ctx.app.text, "# Mine\n\nkeep me", hash);
    assert.equal(ctx.localStorage.getItem("reviewDraft"), draft, hash);
    assert.ok(linkShown(ctx), hash);
    assert.ok(/could not be read/.test(ctx.$("link-status-text").textContent));
    assert.equal(ctx.location.hash, "", "the fragment is stripped even when broken");
  }
  ctx.$("link-status-close").click();
  assert.ok(!linkShown(ctx));
});

test("broken data on a fresh page keeps the empty tab and the message", async () => {
  const ctx = await open({ hash: "#z=" + textOf("nope") });
  assert.equal(ctx.app.tabs.length, 1);
  assert.equal(ctx.app.tab.stage, "paste");
  assert.ok(linkShown(ctx));
  // a later good link hides the message
  await follow(ctx, "#z=" + zOf(TEXT));
  assert.ok(!linkShown(ctx));
  assert.equal(ctx.app.text, TEXT);
});

test("a link opened over a past review leaves the read-only view", async () => {
  const ctx = await open();
  ctx.app.startReview("# Current\n\nbody");
  ctx.app.enterViewing({ id: "h1", created_at: new Date().toISOString(), text: "old", annotations: [], summary: "" });
  assert.ok(ctx.app.viewing);
  await follow(ctx, "#z=" + zOf(TEXT));
  assert.equal(ctx.app.viewing, null);
  assert.equal(ctx.$("view-banner").style.display, "none");
  assert.equal(ctx.app.text, TEXT);
  assert.equal(ctx.app.tabs.length, 2);
  assert.equal(ctx.app.tabs[0].text, "# Current\n\nbody");
});

const server = (t, delay = 0) => () =>
  new Promise((res) => setTimeout(res, delay)).then(() => ({
    ok: true,
    json: async () => ({ text: t }),
  }));

test("server mode: non-empty CLI text wins, the fragment is only stripped", async () => {
  for (const delay of [0, 30]) {
    const ctx = await open({ hash: "#z=" + zOf(TEXT), fetch: server("CLI text", delay) });
    assert.equal(ctx.app.serverAvailable, true);
    assert.equal(ctx.app.text, "CLI text");
    assert.equal(ctx.app.tabs.length, 1);
    assert.equal(ctx.history.calls.length, 1);
    assert.equal(ctx.location.hash, "");
    assert.ok(!linkShown(ctx));
  }
  const broken = await open({ hash: "#z=@@", fetch: server("CLI text", 10) });
  assert.equal(broken.app.text, "CLI text");
  assert.ok(!linkShown(broken), "no banner when the CLI text wins");
});

test("server mode with empty CLI text opens the link", async () => {
  const ctx = await open({ hash: "#text=" + textOf(TEXT), fetch: server("", 20) });
  assert.equal(ctx.app.serverAvailable, true);
  assert.equal(ctx.app.text, TEXT);
  assert.equal(ctx.app.tab.stage, "review");
  assert.equal(ctx.localStorage.getItem("reviewDraft"), null, "no draft under the CLI");
});

test("decodeLinkText rejects when DecompressionStream is missing", async () => {
  const { app } = loadApp();
  const saved = globalThis.DecompressionStream;
  try {
    delete globalThis.DecompressionStream;
    await assert.rejects(app.decodeLinkText("z", zOf(TEXT)));
    assert.equal(await app.decodeLinkText("text", textOf(TEXT)), TEXT);
  } finally {
    globalThis.DecompressionStream = saved;
  }
});

test("README and SKILL.md describe the links", () => {
  const readme = read("README.md");
  assert.ok(readme.includes("deflateRawSync"));
  assert.ok(readme.includes("base64url"));
  assert.ok(readme.includes("#text="));
  assert.ok(read("skill/SKILL.md").includes("#z="));
});
