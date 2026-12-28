---
name: text-review
description: Collect structured human feedback on a plan, draft, or any text before proceeding. Opens a local browser UI where the user annotates passages with feedback (verdicts, change requests) or questions (explanation requests, with quick presets) and returns a composed markdown feedback prompt. Use when the user should review or steer a plan/answer you produced. Defaults to reviewing the last assistant message if no text is specified.
---

# Text Review

This skill collects annotated human feedback on a text via a local browser UI.
The bundled `text-review` binary (in this skill's directory) starts a server on
127.0.0.1, opens the browser, blocks until the user finishes annotating, then
prints a markdown feedback prompt to **stdout** and exits.

## How to use

`$SKILL_DIR` is this skill's directory. The binary blocks while the user
annotates — always use the maximum Bash timeout (600000 ms), or
`run_in_background` and collect the output when it finishes.

1. **The user asked for a review and named no text** (a bare `/text-review`):
   review your last answer. Do not type it out again — the binary reads it
   from the session transcript. Run this at once, with no text before it:

   ```bash
   "$SKILL_DIR/text-review" -last
   ```

   `-last` takes your last text message that precedes the user's latest
   prompt. The first line on stderr names what was taken (its length and
   opening words).
2. **Any other text** (a file, a draft the user pointed at, something you are
   about to propose in this same turn), or `-last` exited with code `2` (it
   could not find the answer): write the text to a temporary file and pass
   the file:

   ```bash
   feedback=$("$SKILL_DIR/text-review" /path/to/draft.md)
   ```

   Piping also works: `... | "$SKILL_DIR/text-review"`. Running with no
   argument opens an empty paste field in the UI — use that only as a
   fallback when the conversation has no suitable assistant message yet.
3. Exit codes: `0` — feedback collected (stdout holds the prompt);
   `130` — the user closed the session without submitting (Ctrl+C);
   treat it as "no feedback, do not proceed with assumptions".
   If the stderr line of `-last` shows a text other than the answer the user
   meant, say so and run the review again by the second way.

The web UI at https://ngoryachev.github.io/text-review/ can also open a text
straight from a link: `#z=` (deflate-raw + base64url) or `#text=` (plain
base64url) in the URL fragment. Use it when the user reviews on another device
(e.g. a link sent to a messenger); the user copies the prompt back by hand. See
the README section "Opening a text from a link" for how to build one.

## How to interpret the output

The output is a plain sequence of items separated by blank lines: a passage of
your text quoted with `>`, then the user's remark about it. If the user enabled
the **Original text** option, the prompt begins with an `Original text:` (or
`Исходный текст:`) heading followed by the whole reviewed document verbatim,
before the first quoted passage — that block is context, not a remark; the
items to act on start after it. The user may have
edited the prompt by hand before sending, so read it as a whole, not as a fixed
template. Remarks may be in English or Russian — answer each one in its own
language. Process the items in order and read each remark literally — it is what
the user wants for that passage:

- **Feedback** — a verdict or an instruction:
  - "yes" / "approved" / "agreed" (or "да" / "подтверждаю" / "согласен") — the
    user approves that passage; keep it as it is;
  - "no" / "rejected" / "disagreed" (or "нет" / "отклоняю" / "не согласен") —
    the user rejects or objects to that idea; drop it or rethink it;
  - "delete this passage" (or "удали этот участок") — remove that passage from
    the text;
  - "I'll do this myself" (or "сделаю") — the user takes that item on
    themselves; leave the passage as it is and do not act on it;
  - "already done" (or "уже") — that item is already taken care of; do not do it
    again, treat the passage as describing the current state;
  - "this is unacceptable" (or "это неприемлемо") — a hard rejection: that
    passage must not stay in any form; drop it and propose something else;
  - "this is inappropriate" (or "это неуместно") — the idea may be fine, but not
    here; remove it from this place (or move it where it belongs);
  - "this is not our area of responsibility" (or "это не наша зона
    ответственности") — out of scope for us: take it out of the plan and, if it
    still matters, note it as someone else's to own;
  - "on hold for now" (or "пока пауза") — do not work on that item yet; leave
    the passage and mark it as paused;
  - "the first one" / "the second one" (or "первое" / "второе") — the user picks
    that option from the alternatives offered in that passage; proceed with it
    and drop the others;
  - "needs testing" (or "нужно протестировать") — that passage is not verified
    yet: test it (run it, check it against reality) and report the result; if
    you cannot test it yourself, mark it as untested and say what has to be
    checked;
  - "needs fixing" (or "нужно поправить") — that passage is wrong or not good
    enough as it stands: find what is off and correct it; if it is not obvious
    what to fix, ask;
  - "whatever" (or "пофиг") — the user does not care about that item: do not
    spend effort on it, pick the simplest option yourself and do not ask again;
  - "take the old version" / "take the new version" (or "берем старую версию" /
    "берем новую версию") — the passage compares a previous and a changed
    variant (of code, text, a dependency, a design); the user picks that one:
    proceed with it and drop the other;
  - "compose a Slack message asking for confirmation" (or "сформируй слак
    сообщение на подтверждение") — draft a short Slack message, in the language
    of the reviewed text, that asks the teammates to confirm what that passage
    says; show it for the user to send, do not send anything yourself;
  - 👍 / 🔥 / 👌 — approval of that passage (🔥 enthusiastic, 👌 "fine as is");
    👎 — rejection, same as "no"; 🤔 — doubt rather than a verdict: explain or
    rethink that passage and check back; 🌚 — skeptical / unimpressed, treat it
    as a soft "no" and ask what bothers them if it is not obvious; 🙏 — a request
    rather than a verdict: the user asks for that passage to be done or kept,
    treat it as "yes, please do this";
  - ☑️ — the user selected that item: take it into work, or keep it in force if
    it is already decided; when the overall comment speaks about everything
    marked "☑️", it refers to exactly these items;
  - anything else ("rename this to X", "add a fallback here") — apply it to that
    passage.
- **Question** — a request to explain the passage; follow the requested form
  exactly:
  - "explain in a couple of sentences" — 2–4 sentences;
  - "1. explain and 2. propose a solution" — a short explanation, then a concrete
    proposal;
  - "explain with a metaphor" / "explain it like I'm five" — use that style;
  - "explain this with a mermaid diagram, pack the diagram into a clickable link"
    — write the mermaid source and provide it as a clickable link (for example a
    mermaid.live or mermaid.ink URL with the encoded diagram), so the user can
    open it on any device.
  - "propose three options (A/B/C) to choose from" — three alternatives with a
    one-line rationale each, then wait for the user to pick one;
  - "what are the downsides?" / "how?" / "why?" / "rationale?" (or "какие
    минусы?" / "как?" / "почему?" / "обоснование?") — answer that exact
    question about the passage in 2–4 sentences;
  - "what are the options? (briefly)" (or "какие варианты? (кратко)") — list the
    alternatives for that passage, one short line each, no deep dive;
  - "what for? (briefly)" / "what is this? (briefly)" (or "зачем? (кратко)" /
    "что это? (кратко)") — the purpose of, or what that passage is, in one or
    two sentences; "(briefly)" is a hard constraint — do not expand;
  - "pros / cons?" (or "плюсы / минусы?") — two short lists, pros and cons of
    what that passage proposes;
  - "how hard will this be to implement?" / "how hard will this be to adapt?"
    (or "насколько сложно будет реализовать?" / "насколько сложно будет
    адаптировать?") — estimate the effort for that passage: rough size (small /
    medium / large), what drives it, and the main risk; "adapt" asks about
    fitting it into what already exists rather than building it from scratch;
  - "what are we going to do about this?" (or "что с этим будем делать?") — the
    user has no decision yet: name the possible courses of action for that
    passage in a line each and recommend one, then wait for their pick;
  - "more detail" (or "подробнее") — expand on that passage: what it leaves
    out, the specifics behind it, a concrete example if it helps;
  - "how critical is this? (briefly)" (or "насколько критично (кратко)") — one
    or two sentences: how much it matters (blocker / important / minor) and
    what happens if it is ignored;
  - "quote the original" (or "процитируй оригинал") — quote verbatim the source
    the passage is based on (a document, message, code, docs page), with where
    it comes from; if there is no source to quote, say so plainly instead of
    paraphrasing;
  - "how do you know?" (or "откуда знаешь ?") — name the source of that claim
    (file and line, link, message, command output) or say plainly that it is
    an assumption or inference, and how confident you are.

After addressing every item, produce the revised text (or the answers) and,
if substantial changes were made, offer to run another review round.
