Stage 1 preview checks
======================

This directory's Stage 1 tools run against offline fixtures only. They never
import or start agent.mjs, load its environment/store or create a wallet. The
page adapter extracts bounded public renderer definitions and passes explicit
fixture data. It is not a substitute for testing the authorized served release.

Files:

- stage1-fixtures.mjs derives named synthetic cases from the existing public
  fixtures. inputs.mjs keeps the original SCENARIOS mapping unchanged.
- fixture-pages.mjs applies the actual shared shell and Timeline renderer to
  fixture records. /docs and /reference bodies are explicitly labeled stubs;
  only their shell/navigation is covered here.
- stage1-fixtures.test.mjs checks the fixture setup and pure renderer behavior
  without a browser or local socket.
- stage1-check.mjs is the new browser acceptance suite. It is separate from
  check.mjs and from the repository's root test command.

- graphs-check.mjs checks the homepage's graphs, orbit and tables in a browser.
- reading-check.mjs checks the homepage and /reading together: what each holds,
  the links between them, every word shown with all sections open, and what they
  draw when a listed validator stops answering, returns or lags. A sentence that
  uses a reserved word to say what DNO does not know is allowed only word for
  word, in wording-exemptions.json.
- readability-check.mjs counts the homepage's words on both networks, with zero,
  one and three open condition records, with and without validators in a seed's
  place, with a normal and a long summary, on a desktop and on a phone. It first
  checks which network the page is and that every graph is drawn.
- word-budget.mjs is the count itself, shared with stage1-check.mjs. The rule is
  the operator's (30 Dec 2026): "Keep ordinary homepage copy within its budget,
  count mandatory active-condition narratives separately, and keep those
  narratives fully visible." The budget is 2,123 words, and it is not raised.
  Only a card that holds the required narrative of one open record, word for
  word, is counted apart. Everything else in <main> is ordinary copy: the
  section's introduction, closed records, the labels on the graphs' axes and
  text only a screen reader gets. /reading keeps its 1,200 words in all.

/reading is built from homepage.html by src/reading-page.mjs, with reading.html
as its <main>. The suites here run on both pages where both hold the element.

The four node cases (NO-ANSWER-REJECT, DIAL-OUTCOME-SPLIT, REJOIN-NO-STALE-DOT,
SEED-HEIGHT-LAG) take their rounds from src/node-cases.fixture.mjs. Provenance:
synthetic. A round is only the on_chain_validators and validator_watch parts of
GET /health and its time, so recorded answers can replace them. Recorded answers
carry public fields only: no host names, no addresses, nobody's node named.

Commands from the repository root:

    node tools/homepage-preview/stage1-fixtures.test.mjs
    node tools/homepage-preview/freshness-unit.mjs
    node tools/homepage-preview/stage1-renderer-unit.mjs
    node tools/homepage-preview/stage1-check.mjs
    node tools/homepage-preview/graphs-check.mjs
    node tools/homepage-preview/reading-check.mjs
    node tools/homepage-preview/readability-check.mjs
    node tools/homepage-preview/serve.mjs --fixture=conditions_one

The browser suite requires the declared Playwright dependency and Chromium.
CHROME can name an existing Chromium/Chrome executable. It blocks attempted
external HTTP requests and records them as failures. Fixture browser clocks are
set from observed_at plus the fixture's initial age. Explicit skew regressions
move the visitor clock by -60, -14, 0 and +300 seconds without changing the
server-published age; labels and disclosure must remain the same.

The long_summary case is a wrapping stress case, not an asserted maximum of the
API: the checked schema does not define a finite summary maxLength. Missing,
invalid and stale times, visitor-clock skew, failed reads, adjacent /health responses, unavailable
condition details and mismatched condition counts are separate cases.
Condition-detail assertions wait for the separately fetched /incidents response
to finish and for the first rendering cycle to finish. An HTTP status of 400 or
higher completes a failed read without waiting on the unused response body.
A placeholder is not a completed read. Resume also waits for its first cycle.
The suite delays a paired /health response by four seconds and pauses after the
new /organism arrives, checking that the complete previous observation remains
visible. Condition-link checks retain keyboard focus through timer and full
refresh, then make a real primary click across a timer tick. The browser report
separates failed assertions from incomplete execution, such as a missing
dependency or denied listener.

R3 adds a one-hour sleep simulation by advancing the wall clock while leaving
the performance clock stopped. Constant clock offsets still cancel at receipt;
forward clock corrections conservatively age the snapshot. A per-receipt floor
and same-observation commit clamp prevent a later correction from making the
same observation young again. This simulation does not establish real-device
sleep behavior. The exact-source unit suite covers those transitions offline.

The first-read check preserves the served header text and accessible name while
health is delayed and Pause cancels the cohort. Partial-read checks wait for the
panel's aria-busy=false boundary rather than an arbitrary post-response sleep.
Clock layout cases at 320, 375 and 390 pixels cover time+UTC and age-unit groups,
with and without JavaScript. Fallback modes must link to the public witness rule.

Execution limit in this environment:

The parent task's loopback listener was denied with EPERM. The new browser suite
was not launched, no alternate interface was tried, and no sandbox permission or
live-site substitution was attempted. Syntax checks and pure fixture/renderer
checks can run here. Layout, clock-in-browser and navigation destination checks
remain UNEXECUTED until a permitted local browser run. /docs and /reference
runtime-body validation remains INCOMPLETE even after this fixture suite passes.
