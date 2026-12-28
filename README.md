# text-review

A minimal "code review for text" tool: paste or pipe in a text (an AI-generated
plan, an answer), annotate passages in a local browser UI, and get back a
composed markdown feedback prompt readable by both humans and AI. Designed to
speed up the feedback loop in AI systems.

Annotation types:

- **Feedback** — your verdict on a passage or what to change (comment required)
- **Question** — ask to explain a passage (optional; an empty question defaults to
  "Explain in a couple of sentences")

Both types come with one-click presets under the comment field (Feedback: yes /
no / approved / rejected / agreed / disagreed / delete this passage / I'll do
this myself / ignore / pending confirmation later / 👎 👍 🔥 👌 🌚 🤔 ☑️ / this is
unacceptable / this is inappropriate / this is not our area of responsibility /
on hold for now / the first one / the second one / compose a Slack message
asking for confirmation / 🙏 / already done / needs testing / needs fixing /
whatever / take the old version / take the new version; Question: brief explanation,
explanation + solution, metaphor, "like I'm five", mermaid diagram packed into a
clickable link, three options A/B/C to choose from, downsides, how, why,
rationale, explain in detail, what are the options?, what for?, what is
this?, pros / cons?, how hard will this be to implement?, how hard will this be
to adapt?, what are we going to do about this?, more detail, how critical is
this?, quote the original, how do you know?). A preset replaces the field
content and can be edited further. On a card the chip row is hidden: click the
**▾** button in the card head (next to **×**) to show it, click it again to
hide it — the chips of the floating toolbar that creates an annotation are
always visible. The **RU presets** checkbox in the header switches the presets to
Russian (English by default; the choice is remembered in the browser). The type
of an existing annotation can be changed from its card without re-selecting the
passage, and the composed prompt can be edited directly before copying or
sending.

On touch devices (phones, tablets without a trackpad) passages are picked by
tapping instead of native text selection, so no selection handles, system menu
or keyboard get in the way: tap a word to select it, tap **→** to add the next
word or tap another word to stretch the selection up to it, tap the selection
again or **×** to drop it, and tap **✎** to open the Feedback / Question sheet
at the bottom of the screen. Desktops with a mouse or trackpad keep normal
selection; append `?tap=1` to the URL to try the touch mode there.

Besides the per-passage cards there is one synthetic **Summary** card for a
remark about the document as a whole; its field is a few lines tall and can be
dragged taller.

The **Original text** checkbox next to **RU presets** prepends the whole
reviewed document to the composed prompt under an "Original text:" heading
(`Исходный текст:` with RU presets) — untruncated, unlike the quoted passages.
It is off by default and the choice is remembered in the browser. Use it when
the receiving AI no longer has the reviewed text in its context.

The CLI blocks until you click **Send to CLI & finish** in the browser, then
prints the prompt to stdout — so `feedback=$(...)` works; all logs go to stderr.

## Layout

| Path | What it is |
|---|---|
| `review.py` + `index.html` | Python variant (stdlib only); `review.py` serves `index.html` from its own directory |
| `golang/` | Go variant: `go:embed`s its own copy of `index.html` into a single static binary |
| `skill/` | Claude Code skill (`SKILL.md` + the Go binary) |
| `sample.md` | Sample text to play with |

`index.html` also works fully standalone: open it directly in a browser
(file://), paste a text, annotate, and copy the prompt from the Compose dialog
(the "Send to CLI" button is hidden when there is no server).

## Usage

```bash
./review.py plan.md                  # or: golang/text-review plan.md
cat plan.md | ./review.py            # stdin
./review.py                          # empty paste field in the UI
./review.py plan.md --port 8377 --no-open
golang/text-review --port 8377 --no-open plan.md   # Go: flags go before the file
golang/text-review -last             # Go, inside Claude Code: the assistant's last answer, read from the session transcript
```

Exit codes: `0` — prompt printed to stdout; `1` — input error; `130` — cancelled (Ctrl+C).

## History

Every review you **Copy** or **Send to CLI** is saved in the browser's
localStorage (the text, the annotations and the composed prompt), newest first.
The **History** button in the header lists them; click one to open it read-only
(highlights, cards with comments, **Copy prompt**), **Back** returns to the
review in progress, and **×** deletes an entry. Copying or sending the same
review again updates its entry instead of adding a duplicate.

Up to 100 entries are kept; when the browser's storage quota is hit, the oldest
entries are dropped until the new one fits. History is per browser origin, so
it accumulates on the GitHub Pages site (and on a fixed `--port`), while each
run of the CLI on a random port starts with an empty list.

## Opening a text from a link

The web UI (https://ngoryachev.github.io/text-review/, or `index.html` opened
from disk) can open a text carried in the URL **fragment** — the part after `#`,
which is never sent to the server. Two formats:

- `#z=<payload>` — the UTF-8 text compressed with deflate-raw, then base64url.
  This is the one to use: links stay short.
- `#text=<payload>` — the UTF-8 text as plain base64url, uncompressed.

Standard base64 (`+`, `/`, `=`) is accepted as well, padding is optional, and a
space in the payload is read as a `+` that got mangled on the way.

Building a link in Node:

```js
const zlib = require("node:zlib");
const text = "# Plan\n\nПривет! 👋";
const base = "https://ngoryachev.github.io/text-review/";
const z = base + "#z=" + zlib.deflateRawSync(Buffer.from(text, "utf8")).toString("base64url");
const plain = base + "#text=" + Buffer.from(text, "utf8").toString("base64url");
```

Opening such a link starts the review right away, in a new tab named after the
first line (a fresh page's empty tab is reused). If a tab already holds exactly
this text, the UI switches to it instead of opening a duplicate. The fragment is
removed from the address bar afterwards, so a reload does not reopen it. A link
whose text cannot be read (broken or cut-off payload) shows a dismissible
message and leaves the open tabs untouched. Under the CLI (`review.py` or the Go
binary), a non-empty text passed on the command line wins over the link.

## Building the Go binary

```bash
cd golang
cp ../index.html index.html          # sync the embedded UI copy
CGO_ENABLED=0 go build -ldflags "-s -w" -o text-review .
```

## Installing the skill

```bash
cp -r skill ~/.claude/skills/text-review
```

The skill runs the bundled binary with a long timeout and interprets the
returned feedback prompt (see `skill/SKILL.md`).
