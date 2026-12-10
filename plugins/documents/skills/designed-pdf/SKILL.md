---
name: designed-pdf
description: "Turn a brief, plan, report or call prep into a designed PDF instead of a long block of text: fixed Letter pages from plain HTML, with overflow checks. Use for 'make it a PDF', 'design this doc', 'write me a one-pager', or before writing any document a person will read on paper or on a phone. NOT slides or web pages."
allowed-tools: ["Bash", "Read", "Write", "Edit"]
---

# Designed PDF

Documents written by coding agents tend to come out as long plain text, and nobody reads them. A fixed page with a
masthead, one ask, a few numbers and a table gets read. You write the HTML; the builder prints it and refuses to pass a page
whose text runs over.

Needs Python 3.10+, poppler (`brew install poppler` or `apt install poppler-utils`) and Google Chrome. The default Chrome path is the macOS one; set
`CHROME=/path/to/chrome` anywhere else.

## The run

`SKILL` below is this skill's folder.

1. **Name the job.** Is the reader deciding, doing or learning? Put the ask, or the answer, at the top of page 1.
2. **Write `<doc>.html`** in the user's folder, not in this one. Start from `samples/sample-brief.html`, which shows most
   components. The first line sets the theme, footer label and PDF title:
   ```html
   <!-- theme:teal foot:Northwind Bakery · Brief title:Second oven decision -->
   <section class="page"> ... </section>
   ```
   Write one `<section class="page">` per Letter page. You decide what shares a page; nothing flows on by itself.
3. **Build:** `python3 SKILL/build.py doc.html doc.pdf`. It exits 1 if a page overflows.
4. **Check the footer gap:** `python3 SKILL/strict-check.py doc.html`. A `BAD` line means text sits on or under the footer
   rule. Cut words or move a block, then rebuild.
5. **Look at every page** in `build/png/` beside the document. A passing script is not a passing page.
6. Check every number and name against its source before you hand it over.

## Components

Themes are body classes in `pack.css`: `amber`, `violet`, `teal`, `rust`, `plum`. Add one by copying a `body.<name>{...}`
line and changing its colors.

| Class | What it is |
|---|---|
| `.mast` | Dark band for page 1, with `.kick`, `h1`, `.sub`, `.meta` |
| `.call.ask` | The dark "one ask" box; `.call.ok`, `.call.warn` and `.call.bad` are tinted notes |
| `.stat` | Number tile; `.stat.hero` for the one that matters |
| `table.boxed` | Hairline table in a rounded panel; `.chip` for status |
| `.pk` | Three package columns, `.pick` on the recommended one |
| `.flow` | Steps with arrows |
| `.rows` / `.row` | Numbered rows |
| `.kv` | Key and value rows |
| `.q` | Pull quote |

## Rules that make the pages work

- One ask, on page 1, before any explanation.
- Headings state the conclusion, so the headings alone read as a summary.
- Cut a first draft by a third or more. Long paragraphs are the thing this skill exists to remove.
- Use a table only to compare things on the same points.
- Put a risk or a bad number in a heading or the ask, never low on the page.
- Skip any chart that only decorates.

## Fonts

Fraunces, Instrument Sans and Bricolage Grotesque are bundled under the SIL Open Font License; the license texts sit beside
them in `fonts/`. The files cover Latin characters only.

Everything in `samples/` is invented: the bakery, the people and every number.
