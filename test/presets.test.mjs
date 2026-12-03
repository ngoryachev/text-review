// The preset chips feeding both the floating selection toolbar and the cards.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { loadApp } from "./harness.mjs";

const { app } = loadApp();
const { PRESETS } = app;

const OLD_FEEDBACK_EN = [
  "Yes", "No", "Approved", "Rejected", "Agreed", "Disagreed",
  "Delete this passage", "I'll do this myself", "Ignore",
  "Pending confirmation later", "👎", "👍", "🔥",
];

const NEW_FEEDBACK = [
  { en: "👌", ru: "👌" },
  { en: "🌚", ru: "🌚" },
  { en: "🤔", ru: "🤔" },
  { en: "☑️", ru: "☑️" },
  { en: "This is unacceptable", ru: "это неприемлемо" },
  { en: "This is inappropriate", ru: "это неуместно" },
  { en: "This is not our area of responsibility", ru: "это не наша зона ответственности" },
  { en: "On hold for now", ru: "пока пауза" },
  { en: "The first one", ru: "первое" },
  { en: "The second one", ru: "второе" },
  { en: "Compose a Slack message asking for confirmation",
    ru: "Сформируй слак сообщение на подтверждение" },
  { en: "🙏", ru: "🙏" },
  { en: "Already done", ru: "Уже" },
  { en: "Needs testing", ru: "нужно протестировать" },
  { en: "Needs fixing", ru: "нужно поправить" },
  { en: "Whatever", ru: "пофиг" },
  { en: "Take the old version", ru: "берем старую версию" },
  { en: "Take the new version", ru: "берем новую версию" },
];

const NEW_QUESTION = [
  { en: "What are the options? (briefly)", ru: "Какие варианты? (кратко)" },
  { en: "What for? (briefly)", ru: "Зачем? (кратко)" },
  { en: "What is this? (briefly)", ru: "Что это? (кратко)" },
  { en: "Pros / cons?", ru: "плюсы / минусы?" },
  { en: "How hard will this be to implement?",
    ru: "Насколько сложно будет реализовать?" },
  { en: "How hard will this be to adapt?",
    ru: "Насколько сложно будет адаптировать?" },
  { en: "What are we going to do about this?",
    ru: "Что с этим будем делать?" },
  { en: "More detail", ru: "Подробнее" },
  { en: "How critical is this? (briefly)", ru: "Насколько критично (кратко)" },
  { en: "Quote the original", ru: "Процитируй оригинал" },
  { en: "How do you know?", ru: "Откуда знаешь ?" },
];

test("every preset has non-empty en and ru text", () => {
  for (const [group, list] of Object.entries(PRESETS)) {
    for (const [i, p] of list.entries()) {
      assert.equal(typeof p.en, "string", `${group}[${i}].en`);
      assert.equal(typeof p.ru, "string", `${group}[${i}].ru`);
      assert.ok(p.en.trim(), `${group}[${i}].en is empty`);
      assert.ok(p.ru.trim(), `${group}[${i}].ru is empty`);
    }
  }
});

test("existing feedback presets keep their order and are not replaced", () => {
  assert.deepEqual(
    PRESETS.feedback.slice(0, OLD_FEEDBACK_EN.length).map((p) => p.en),
    OLD_FEEDBACK_EN,
  );
});

test("the new feedback presets are appended in the requested order", () => {
  assert.deepEqual(PRESETS.feedback.slice(OLD_FEEDBACK_EN.length), NEW_FEEDBACK);
});

test("the five new chips are emoji, same string in both languages", () => {
  for (const e of ["👌", "🌚", "🤔", "☑️", "🙏"]) {
    const p = PRESETS.feedback.find((x) => x.en === e);
    assert.ok(p, `${e} chip missing`);
    assert.equal(p.ru, p.en, `${e} should use the same string in RU, like 👍 👎 🔥`);
  }
});

test("an empty question still falls back to the first question preset", () => {
  // buildPrompt() uses PRESETS.question[0]; nothing may be inserted before it.
  assert.deepEqual(PRESETS.question[0], {
    en: "Explain in a couple of sentences",
    ru: "В паре предложений объясни",
  });
});

test("the new question presets are appended at the end, in order", () => {
  assert.deepEqual(PRESETS.question.slice(-NEW_QUESTION.length), NEW_QUESTION);
});

test("no duplicate chip labels inside a group (en and ru)", () => {
  for (const [group, list] of Object.entries(PRESETS)) {
    for (const lang of ["en", "ru"]) {
      const seen = list.map((p) => p[lang]);
      assert.equal(new Set(seen).size, seen.length,
        `${group}/${lang} has duplicate chips: ${seen.filter((v, i) => seen.indexOf(v) !== i)}`);
    }
  }
});

test("presetText follows the current language", () => {
  const p = PRESETS.feedback.find((x) => x.en === "On hold for now");
  app.presetLang = "en";
  assert.equal(app.presetText(p), "On hold for now");
  app.presetLang = "ru";
  assert.equal(app.presetText(p), "пока пауза");
  app.presetLang = "en";
});

/* ---------- the chips added in this round, end to end ---------- */

const SLACK = PRESETS.feedback.find(
  (p) => p.en === "Compose a Slack message asking for confirmation");
const PLEASE = PRESETS.feedback.find((p) => p.en === "🙏");
const EFFORT = PRESETS.question.find(
  (p) => p.en === "What are we going to do about this?");
const DONE = PRESETS.feedback.find((p) => p.en === "Already done");

const DOC = "# Title\n\nFirst paragraph.\n\nSecond paragraph.";

// A review with one feedback and one question card, ready for buildPrompt().
function reviewing(storage) {
  const h = loadApp({ storage });
  h.app.text = DOC;
  h.app.annotations = [
    { id: 1, start: 9, end: 25, quote: "First paragraph.", type: "feedback", comment: "" },
    { id: 2, start: 27, end: 44, quote: "Second paragraph.", type: "question", comment: "" },
  ];
  return h;
}

test("chip labels carry no stray whitespace or line breaks", () => {
  // The long new chips are written over two source lines; a continued string
  // literal or a trailing space would silently end up in the comment field.
  for (const [group, list] of Object.entries(PRESETS)) {
    for (const [i, p] of list.entries()) {
      for (const lang of ["en", "ru"]) {
        const v = p[lang];
        assert.equal(v, v.trim(), `${group}[${i}].${lang} has outer whitespace`);
        assert.ok(!/[\n\r\t]/.test(v), `${group}[${i}].${lang} contains a line break or tab`);
        assert.ok(!/ {2}/.test(v), `${group}[${i}].${lang} contains a double space`);
      }
    }
  }
});

test("a remark set from the Slack chip reaches the prompt verbatim", () => {
  for (const lang of ["en", "ru"]) {
    const { app: a } = reviewing(lang === "ru" ? { presetLang: "ru" } : {});
    a.annotations[0].comment = SLACK[lang];
    a.annotations[1].comment = EFFORT[lang];
    const out = a.buildPrompt();
    assert.ok(out.includes("> First paragraph.\n\n" + SLACK[lang]),
      `${lang}: the Slack remark is not in the prompt as typed:\n${out}`);
    assert.ok(out.includes("> Second paragraph.\n\n" + EFFORT[lang]), out);
    assert.ok(!out.includes("[...]"), "a 46-char remark must not be elided");
  }
});

test('a remark set from the "Already done" chip reaches the prompt verbatim', () => {
  // RU "Уже" is two characters long; nothing may treat a short remark as empty.
  for (const lang of ["en", "ru"]) {
    const { app: a } = reviewing(lang === "ru" ? { presetLang: "ru" } : {});
    a.annotations[0].comment = DONE[lang];
    a.annotations[1].type = "feedback";
    a.annotations[1].comment = DONE[lang];
    assert.equal(a.allValid(), true, `${lang}: "${DONE[lang]}" is a comment`);
    const out = a.buildPrompt();
    assert.ok(out.includes("> First paragraph.\n\n" + DONE[lang]), out);
    assert.ok(out.includes("> Second paragraph.\n\n" + DONE[lang]), out);
  }
});

test("a new question chip replaces the empty-question fallback", () => {
  const { app: a } = reviewing();
  assert.ok(a.buildPrompt().endsWith(PRESETS.question[0].en), "fallback expected first");
  a.annotations[1].comment = EFFORT.en;
  const out = a.buildPrompt();
  assert.ok(out.endsWith(EFFORT.en), out);
  assert.ok(!out.includes(PRESETS.question[0].en), "the fallback must not be appended too");
});

test("🙏 alone satisfies the required feedback comment", () => {
  const { app: a } = reviewing();
  a.annotations[1].type = "feedback"; // both cards now require a comment
  assert.equal(a.allValid(), false, "an empty feedback comment is still invalid");
  a.annotations[0].comment = PLEASE.en;
  a.annotations[1].comment = SLACK.en;
  assert.equal(a.allValid(), true, "🙏 is a comment, like 👍 👎 🔥");
  assert.ok(a.buildPrompt().includes("> First paragraph.\n\n🙏"));

  a.annotations[0].comment = " \n\t ";
  assert.equal(a.allValid(), false, "whitespace must still not count as a comment");
});

test("a remark set from a new chip survives the draft round-trip", () => {
  const first = loadApp();
  first.app.startReview(DOC);
  first.app.annotations = [
    { id: 1, start: 9, end: 25, quote: "First paragraph.", type: "feedback", comment: PLEASE.ru },
    { id: 2, start: 27, end: 44, quote: "Second paragraph.", type: "question", comment: EFFORT.ru },
  ];
  first.app.summary = SLACK.ru;
  first.app.saveDraft();

  const second = loadApp({ storage: Object.fromEntries(first.localStorage._map) });
  assert.equal(second.app.annotations[0].comment, PLEASE.ru);
  assert.equal(second.app.annotations[1].comment, EFFORT.ru);
  assert.equal(second.app.summary, SLACK.ru);
});

test("README and SKILL.md list the chips added in this round", () => {
  const added = [SLACK, PLEASE, DONE, EFFORT,
    PRESETS.question.find((p) => p.en === "How hard will this be to implement?"),
    PRESETS.question.find((p) => p.en === "How hard will this be to adapt?")];
  const root = new URL("..", import.meta.url);
  // both docs are hard-wrapped, so compare on whitespace-collapsed text
  const readme = readFileSync(new URL("README.md", root), "utf8")
    .toLowerCase().replace(/\s+/g, " ");
  const skill = readFileSync(new URL("skill/SKILL.md", root), "utf8")
    .toLowerCase().replace(/\s+/g, " ");
  for (const p of added) {
    assert.ok(p, "chip missing from PRESETS");
    assert.ok(readme.includes(p.en.toLowerCase()), `README omits "${p.en}"`);
    for (const lang of ["en", "ru"]) {
      assert.ok(skill.includes(p[lang].toLowerCase()), `SKILL.md omits ${lang} "${p[lang]}"`);
    }
  }
});
