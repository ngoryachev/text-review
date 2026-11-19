// The per-card chevron that hides the preset chips: default state, toggling,
// and that the state outlives a render() rebuild.
import test from "node:test";
import assert from "node:assert/strict";
import { loadApp, cssDecl, indexHtml } from "./harness.mjs";

const DOC = "# Title\n\nFirst paragraph.\n\nSecond paragraph.";

function reviewing(storage) {
  const h = loadApp({ storage });
  h.app.text = DOC;
  h.app.annotations = [
    { id: 1, start: 9, end: 25, quote: "First paragraph.", type: "feedback", comment: "" },
    { id: 2, start: 27, end: 44, quote: "Second paragraph.", type: "question", comment: "" },
  ];
  return h;
}

const editable = (h) => h.$("cards").children.filter((c) => c.nodeType === 1);
const row = (card) => card.querySelector(".presets");
const chevron = (card) => card.querySelector(".presets-toggle");
const isOpen = (card) => !row(card).classList.contains("collapsed");

function assertClosed(card, where) {
  assert.ok(!isOpen(card), `${where}: the preset row should start hidden`);
  assert.equal(chevron(card).getAttribute("aria-expanded"), "false", where);
  assert.equal(chevron(card).title, "Show presets", where);
  assert.ok(!chevron(card).classList.contains("open"), where);
}

function assertOpen(card, where) {
  assert.ok(isOpen(card), `${where}: the preset row should be visible`);
  assert.equal(chevron(card).getAttribute("aria-expanded"), "true", where);
  assert.equal(chevron(card).title, "Hide presets", where);
  assert.ok(chevron(card).classList.contains("open"), `${where}: the arrow must show the open state`);
}

test("every editable card hides its presets behind a chevron", () => {
  const h = reviewing();
  h.app.renderCards();
  const cards = editable(h);
  assert.equal(cards.length, 3, "summary + two passage cards");
  for (const [i, card] of cards.entries()) {
    assert.ok(chevron(card), `card ${i} has no chevron`);
    assert.equal(chevron(card).textContent, "▾", `card ${i} chevron is not a down arrow`);
    assert.ok(row(card).querySelectorAll(".preset").length > 0, `card ${i} has no chips`);
    assertClosed(card, `card ${i}`);
  }
});

test("the chevron sits in the card head, next to the × button", () => {
  const h = reviewing();
  h.app.renderCards();
  const [, passage] = editable(h);
  const head = passage.querySelector(".card-head");
  assert.ok(head.children.includes(chevron(passage)), "the chevron belongs to the head");
  const names = head.children.map((c) => c.className.split(/\s+/)[0]);
  assert.deepEqual(names, ["badge", "presets-toggle", "del"],
    "type switcher, then the chevron, then the delete button");
});

test("the Summary card gets the same toggle, at the right end of its head", () => {
  const h = reviewing();
  const card = h.app.renderSummaryCard();
  assertClosed(card, "summary");
  const head = card.querySelector(".card-head");
  assert.equal(head.children[head.children.length - 1], chevron(card));
  assert.equal(cssDecl(".card .presets-toggle", "margin-left"), "auto",
    "the chevron is pushed to the right end");
  chevron(card).click();
  assertOpen(card, "summary");
  assert.equal(row(card).querySelectorAll(".preset").length, h.app.PRESETS.summary.length);
});

test("clicking the chevron shows the chips, clicking again hides them", () => {
  const h = reviewing();
  h.app.renderCards();
  const [, passage] = editable(h);
  chevron(passage).click();
  assertOpen(passage, "after one click");
  chevron(passage).click();
  assertClosed(passage, "after a second click");
});

test("one card's chevron leaves the other cards closed", () => {
  const h = reviewing();
  h.app.renderCards();
  const [summary, first, second] = editable(h);
  chevron(first).click();
  assertOpen(first, "the clicked card");
  assertClosed(summary, "summary");
  assertClosed(second, "the other passage card");
});

test("the open state survives the re-render caused by a type change", () => {
  const h = reviewing();
  h.app.render();
  const before = editable(h);
  chevron(before[1]).click();
  chevron(before[0]).click(); // summary too
  const sel = before[1].querySelector("select.badge");
  sel.value = "question";
  sel.dispatch("change"); // the handler calls render(), rebuilding every card

  const after = editable(h);
  assert.notEqual(after[1], before[1], "render() must have rebuilt the cards");
  assert.equal(h.app.annotations[0].type, "question", "the type change still applies");
  assertOpen(after[1], "the re-rendered card");
  assertOpen(after[0], "the re-rendered summary card");
  assertClosed(after[2], "the untouched card");
});

test("the open state survives deleting another annotation, and a new card starts closed", () => {
  const h = reviewing();
  h.app.render();
  chevron(editable(h)[1]).click();
  editable(h)[2].querySelector(".del").click(); // drops annotation 2, re-renders
  let cards = editable(h);
  assert.equal(cards.length, 2);
  assertOpen(cards[1], "the surviving card");

  h.app.annotations = [...h.app.annotations,
    { id: 7, start: 27, end: 44, quote: "Second paragraph.", type: "feedback", comment: "" }];
  h.app.render();
  cards = editable(h);
  assertOpen(cards[1], "the already open card");
  assertClosed(cards[2], "a freshly added card");
});

test("a card of another tab starts closed, and switching back keeps the state", () => {
  // ids restart at 1 in every tab, so the state cannot be keyed on the id alone
  const h = loadApp();
  h.app.startReview(DOC);
  h.app.annotations = [
    { id: 1, start: 9, end: 25, quote: "First paragraph.", type: "feedback", comment: "x" },
  ];
  h.app.render();
  chevron(editable(h)[0]).click(); // summary
  chevron(editable(h)[1]).click(); // the passage card, id 1

  h.$("tab-add").dispatch("click"); // a second tab, its own nextId
  h.app.startReview(DOC);
  h.app.annotations = [
    { id: 1, start: 27, end: 44, quote: "Second paragraph.", type: "feedback", comment: "y" },
  ];
  h.app.render();
  const other = editable(h);
  assertClosed(other[0], "the summary card of the second tab");
  assertClosed(other[1], "the id-1 card of the second tab");

  const tabEls = h.$("tabs").children.filter((c) => c.nodeType === 1);
  assert.equal(tabEls.length, 2);
  tabEls[0].click(); // back to the first tab; activateTab() re-renders
  const back = editable(h);
  assertOpen(back[0], "the summary card of the first tab");
  assertOpen(back[1], "the id-1 card of the first tab");
});

test("a chip click still fills the field and keeps the row open", () => {
  const h = reviewing();
  h.app.startReview(DOC); // a real review, so the chip click can autosave a draft
  h.app.annotations = [
    { id: 1, start: 9, end: 25, quote: "First paragraph.", type: "feedback", comment: "" },
  ];
  h.app.render();
  const [, passage] = editable(h);
  const ta = passage.querySelector("textarea");
  assert.ok(ta.classList.contains("invalid"), "an empty feedback comment starts invalid");
  chevron(passage).click();
  const chip = row(passage).querySelectorAll(".preset")[0];
  chip.click();

  assert.equal(ta.value, chip.textContent, "the chip must replace the field content");
  assert.equal(h.app.annotations[0].comment, chip.textContent, "the annotation is updated");
  assert.ok(!ta.classList.contains("invalid"), "validation must be re-run");
  assert.ok(h.localStorage.getItem(h.app.DRAFT_KEY), "the click must autosave");
  assertOpen(passage, "after a chip click");
});

test("the open state is kept in memory only, never in the draft", () => {
  const h = reviewing();
  h.app.render();
  chevron(editable(h)[1]).click();
  h.app.saveDraft();
  const raw = h.localStorage.getItem(h.app.DRAFT_KEY);
  assert.ok(!/preset|collaps|open/i.test(raw), `the draft leaks the toggle state: ${raw}`);

  // a fresh page load (same stored draft) starts closed again
  const next = loadApp({ storage: Object.fromEntries(h.localStorage._map) });
  next.app.restoreDraft();
  next.app.render();
  for (const [i, card] of editable(next).entries()) assertClosed(card, `reloaded card ${i}`);
});

test("the selection toolbar keeps its chips always visible", () => {
  const h = reviewing();
  const row = h.app.buildPresetRow("feedback", { value: "", focus() {} }, () => {});
  assert.ok(!row.classList.contains("collapsed"),
    "buildPresetRow() must stay neutral: #seltool-presets is never collapsed");
  assert.ok(!row.querySelector(".presets-toggle"), "the toolbar row carries no chevron");
  const html = indexHtml();
  const toolbar = html.match(/<div id="seltool-presets"><\/div>/);
  assert.ok(toolbar, "#seltool-presets is still filled by renderToolbarPresets()");
});

test("collapsing is done in CSS, and the chevron gets a coarse-pointer tap target", () => {
  assert.equal(cssDecl(".presets.collapsed", "display"), "none");
  assert.equal(cssDecl(".presets", "display"), "flex", "the open row is still a flex row");
  const coarse = indexHtml().match(/@media \(pointer: coarse\) \{([\s\S]*?)\n  \}/)[1];
  const del = coarse.match(/^.*\.card \.del.*$/m)[0];
  assert.ok(del.includes(".presets-toggle"),
    `the chevron needs the same enlarged target as ×: ${del}`);
});

/* ---------- the paths the toggle must not disturb ---------- */

test("a read-only history card has neither chips nor a chevron", async () => {
  const h = loadApp();
  h.app.startReview(DOC);
  h.app.annotations = [
    { id: 1, start: 9, end: 25, quote: "First paragraph.", type: "feedback", comment: "no" },
    { id: 2, start: 27, end: 44, quote: "Second paragraph.", type: "question", comment: "why?" },
  ];
  h.app.summary = "overall fine";
  h.app.render();
  chevron(editable(h)[1]).click(); // open one card before leaving for the history
  h.$("compose").dispatch("click");
  h.$("copy-btn").dispatch("click");
  await new Promise((r) => setImmediate(r));

  h.$("history-btn").dispatch("click");
  const items = h.$("history-list").querySelectorAll(".hist-item");
  assert.equal(items.length, 1);
  items[0].click(); // enterViewing(): the cards are rebuilt read-only

  const cards = editable(h);
  assert.equal(cards.length, 3, "summary + two passage cards, read-only");
  for (const [i, card] of cards.entries()) {
    assert.equal(card.querySelector(".presets"), null, `read-only card ${i} shows a chip row`);
    assert.equal(card.querySelector(".presets-toggle"), null, `read-only card ${i} has a chevron`);
    assert.equal(card.querySelector("textarea"), null, `read-only card ${i} is editable`);
    assert.ok(card.querySelector(".comment"), `read-only card ${i} shows no remark`);
  }
});

test("the × keeps its place: only the chevron takes the free space", () => {
  // .card .del carries margin-left:auto; with the chevron ahead of it that auto
  // must move to the chevron, or the two buttons drift apart.
  assert.equal(cssDecl(".card .del", "margin-left"), "auto");
  assert.equal(cssDecl(".card .presets-toggle + .del", "margin-left"), "0",
    "the × must sit right next to the chevron");
  assert.equal(cssDecl(".hist-item .del", "margin-left"), "auto",
    "the history item's × is untouched by the card rule");
});

test("switching the preset language re-renders and keeps the row open, in RU", () => {
  const h = reviewing();
  h.app.render();
  const [, passage] = editable(h);
  chevron(passage).click();
  const enFirst = row(passage).querySelectorAll(".preset")[0].textContent;

  h.$("preset-ru").dispatch("change", { target: { checked: true } }); // calls render()
  const after = editable(h);
  assert.notEqual(after[1], passage, "render() must have rebuilt the cards");
  assertOpen(after[1], "after the language switch");
  const ruFirst = row(after[1]).querySelectorAll(".preset")[0].textContent;
  assert.equal(ruFirst, h.app.PRESETS.feedback[0].ru);
  assert.notEqual(ruFirst, enFirst, "the chips follow the language");
});

test("a card closed again stays closed across a re-render", () => {
  const h = reviewing();
  h.app.render();
  const c = chevron(editable(h)[1]);
  c.click();
  c.click(); // open, then closed again
  h.app.render();
  assertClosed(editable(h)[1], "re-rendered after closing");
});

test("the chevron is an inert button, not a submit", () => {
  const h = reviewing();
  h.app.renderCards();
  for (const [i, card] of editable(h).entries()) {
    const btn = chevron(card);
    assert.equal(btn.tagName, "button", `card ${i}`);
    assert.equal(btn.type, "button", `card ${i}: a default submit would post the form`);
  }
});

test("the composed prompt does not change with the toggle", () => {
  const h = reviewing();
  h.app.annotations[0].comment = "no";
  h.app.annotations[1].comment = "why?";
  h.app.summary = "overall fine";
  h.app.render();
  const closed = h.app.buildPrompt();
  for (const card of editable(h)) chevron(card).click();
  assert.equal(h.app.buildPrompt(), closed);
});
