// Edge cases for opening a text from a #z= / #text= link (see link.test.mjs).
import test from "node:test";
import assert from "node:assert/strict";
import { deflateRawSync } from "node:zlib";
import { loadApp } from "./harness.mjs";

const TEXT = "# Ссылка 🔗\n\nТекст с эмодзи 👋🚀";
const zOf = (t) => deflateRawSync(Buffer.from(t, "utf8")).toString("base64url");
const textOf = (t) => Buffer.from(t, "utf8").toString("base64url");
const linkShown = (ctx) => ctx.$("link-status").style.display === "flex";

async function follow(ctx, hash) {
  ctx.location.hash = hash;
  ctx.window.dispatch("hashchange");
  await ctx.app.linkDone;
}

test("the active paste tab with the same text typed (not yet committed) is reused", async () => {
  const ctx = loadApp();
  await ctx.app.linkDone;
  ctx.$("paste-input").value = TEXT; // typed into the active tab, not committed yet
  await follow(ctx, "#z=" + zOf(TEXT));
  assert.equal(ctx.app.tabs.length, 1);
  assert.equal(ctx.app.tab.stage, "review");
  assert.equal(ctx.app.text, TEXT);
});

test("two links fired back to back are applied in order", async () => {
  const ctx = loadApp();
  await ctx.app.linkDone;
  ctx.location.hash = "#z=" + zOf("Первый 1️⃣");
  ctx.window.dispatch("hashchange");
  ctx.location.hash = "#text=" + textOf("Второй 2️⃣");
  ctx.window.dispatch("hashchange");
  await ctx.app.linkDone;
  assert.equal(ctx.app.tabs.length, 2);
  assert.equal(ctx.app.text, "Второй 2️⃣");
  assert.equal(ctx.app.tabs[0].text, "Первый 1️⃣");
  assert.equal(ctx.history.calls.length, 2);
});

test("standard base64 with + and / percent-encoded (%2B, %2F, %3D) decodes", async () => {
  let t = TEXT;
  const std = (x) => Buffer.from(x, "utf8").toString("base64");
  for (let i = 0; !/[+/]/.test(std(t)) || !std(t).endsWith("="); i++) t = TEXT + "?".repeat(i) + "~>";
  const ctx = loadApp({ hash: "#text=" + encodeURIComponent(std(t)) });
  await ctx.app.linkDone;
  assert.equal(ctx.app.text, t);
  assert.ok(!linkShown(ctx));
});

test("a slow server that turns out to be absent still lets the link open", async () => {
  const ctx = loadApp({
    hash: "#z=" + zOf(TEXT),
    fetch: () => new Promise((_, rej) => setTimeout(() => rej(new Error("no server")), 30)),
  });
  await ctx.app.linkDone;
  assert.equal(ctx.app.serverAvailable, false);
  assert.equal(ctx.app.text, TEXT);
  assert.equal(ctx.app.tab.stage, "review");
});

test("a server answering 404 counts as no server", async () => {
  const ctx = loadApp({
    hash: "#text=" + textOf(TEXT),
    fetch: async () => ({ ok: false, status: 404, json: async () => ({}) }),
  });
  await ctx.app.linkDone;
  assert.equal(ctx.app.text, TEXT);
});

test("localStorage that throws never breaks opening a link", async () => {
  const ctx = loadApp({ hash: "#z=" + zOf(TEXT) });
  const boom = () => { throw new Error("SecurityError"); };
  ctx.localStorage.getItem = boom;
  ctx.localStorage.setItem = boom;
  ctx.localStorage.removeItem = boom;
  await ctx.app.linkDone;
  assert.equal(ctx.app.text, TEXT);
  assert.equal(ctx.app.tab.stage, "review");
  await follow(ctx, "#text=" + textOf("Ещё 🙂"));
  assert.equal(ctx.app.text, "Ещё 🙂");
  assert.equal(ctx.app.tabs.length, 2);
});

test("a broken link while a past review is open keeps the read-only view", async () => {
  const ctx = loadApp();
  await ctx.app.linkDone;
  ctx.app.startReview("# Current");
  ctx.app.enterViewing({ id: "h1", created_at: new Date().toISOString(), text: "old", annotations: [], summary: "" });
  await follow(ctx, "#z=!!!");
  assert.ok(ctx.app.viewing);
  assert.ok(linkShown(ctx));
  assert.equal(ctx.app.tabs.length, 1);
});

test("a link matching a tab with annotations switches to it and keeps them", async () => {
  const ctx = loadApp();
  await ctx.app.linkDone;
  ctx.app.startReview(TEXT);
  ctx.app.annotations = [{ id: 1, type: "feedback", start: 0, end: 3, quote: TEXT.slice(0, 3), comment: "x" }];
  const linked = ctx.app.tab;
  ctx.app.activateTab(ctx.app.newTab());
  await follow(ctx, "#z=" + zOf(TEXT));
  assert.equal(ctx.app.tab, linked);
  assert.equal(ctx.app.tabs.length, 2);
  assert.equal(ctx.app.annotations.length, 1);
});

test("the error banner is not shown for an unrelated #text-like fragment", async () => {
  const ctx = loadApp({ hash: "#textual=abc" });
  await ctx.app.linkDone;
  assert.equal(ctx.history.calls.length, 0);
  assert.ok(!linkShown(ctx));
});
