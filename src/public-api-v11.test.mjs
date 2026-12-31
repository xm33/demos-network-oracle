// public-api-v11.test.mjs — PUBLIC_API_V11 guard: the 1.1 additions (catalog, exact lookup, condition records,
// height movement, conditional GET), the 1.2 additions (witnesses, the standstill limit) and the homepage that renders them.
// Static part: homepage.html against agent.mjs (server-side fill markers, mark asset, ban list).
// Served part: every public representation of the new data, against a running agent.
// Run:  bun src/public-api-v11.test.mjs [baseUrl]   (executable harness, not `bun test`)
//       bun src/public-api-v11.test.mjs --static    the static part only: needs no running agent (before a restart)

import { readFileSync } from "node:fs";
import { createHash } from "node:crypto";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";
import * as HC from "./home-cycle.mjs";
import { escHtml } from "./public-safety.mjs";
import { PUBLIC_ORIGIN, SITE_META, SITE_ROUTES, pageMeta } from "./site-meta.mjs";
const { tileOnChain } = HC;
// The reading and validator figures as the agent fills them for readers without JavaScript, checked on the served page
// (S25b) and on the two operator captures (H52): the reading's two tiles and the separate validator figures are filled;
// the on-chain count
// only with its unit and the list read's own clock; the answered count only with the check's own clock (the words of
// home-cycle.mjs since FS R2: "list read HH:MM:SS UTC", "checked HH:MM:SS UTC"); then what status is made of; never
// "nodes aligned". S25b alone runs only against a live agent; it kept an older wording
// ("list HH:MM:SS") and failed against a live agent that served a correct page (2026-10-28), so the same predicate now runs statically too.
// The locked layout splits the reading panel in two: the first-screen card, and the field-by-field panel further down.
const panelOf = (html) => { const a = html.indexOf('id="panel"'), b = html.indexOf('<aside class="k-hero-context-strip"', a), c = html.indexOf('panel--detail"', b), d = html.indexOf('<p class="bound">', c); return a < 0 || b < 0 || c < 0 || d < 0 ? "" : html.slice(a, b) + html.slice(c, d); };
const validatorFiguresOf = (html) => {
  const start = html.indexOf('<div class="validator-figures">'), end = html.indexOf('<ol class="ladder"', start);
  return start >= 0 && end > start ? html.slice(start, end) : "";
};
const TILE_RE = (k) => new RegExp('<p class="tv( none)?" id="tile-' + k + '-v">([^<]*)(?: <span class="tu">([^<]*)</span>)?</p><p class="ts" id="tile-' + k + '-s" data-src="api">([^<]*)</p>');
const bandTiles = (card) => ["median", "seeds", "onchain", "answered"].map((k) => card.match(TILE_RE(k)) || []);
// The page and /organism may be a round apart, so any ending the given witnesses' modes allow is accepted.
const statusEnding = (w) => (w.mode === "seed_and_validators" ? "Status is that seed and (that validator|those validators)" : w.mode === "validators_only" ? "Status is those validators alone"
  : w.mode === "insufficient" ? "Status is unknown" : "Status is those seeds");   // insufficient is never compared: unknown, whether or not validators were read
const seedsLineOk = (card, ws) => ws.some((w) => new RegExp('<p class="seeds" id="seeds-line" aria-live="polite"( hidden)?>[^<]+ ' + statusEnding(w) + (statusEnding(w) === "Status is unknown" ? "" : "(, not the [\\d,]+)?") + '\\.</p>').test(card));
function panelNoJsOk(html, health, ws) {
  const card = panelOf(html), validators = validatorFiguresOf(html);
  const band = bandTiles(html), oc = (health && health.on_chain_validators) || {};
  return band.every((m) => m.length > 0 && m[2] !== "reading")
    && ["median", "seeds"].every((k) => TILE_RE(k).test(card))
    && ["onchain", "answered"].every((k) => !TILE_RE(k).test(card) && TILE_RE(k).test(validators))
    && (band[2][3] === undefined || (band[2][3] === "ACTIVE" && /^[\d,]+$/.test(band[2][2]) && /^list read \d\d:\d\d:\d\d UTC$/.test(band[2][4])))
    && (oc.state !== "agreed" || band[2][2] === tileOnChain(health).value)
    && (!/^[\d,]+$/.test(band[3][2] || "") || /^checked \d\d:\d\d:\d\d UTC$/.test(band[3][4]))
    && seedsLineOk(card, ws)
    && !/nodes aligned/.test(card);
}
import { BANNED_PUBLIC_LANGUAGE, CHARACTERIZATION, publicLanguageHit } from "./banned-public-language.mjs";
import { RULE, MODES } from "./status-rule.mjs";
import { homeNoJs } from "./home-nojs.mjs";
import { standInLine } from "./home-lock.mjs";
import { readingPage } from "./reading-page.mjs";
import { MAINNET, networkContext } from "./networks.mjs";

const __dir = dirname(fileURLToPath(import.meta.url));
const ROOT = join(__dir, "..");
const SRC = readFileSync(join(__dir, "agent.mjs"), "utf8");
const HOME = readFileSync(join(ROOT, "homepage.html"), "utf8");
// /reading (30 Dec 2026): the full reading left the homepage for its own page. A check of that content reads READING; a check that
// something is absent reads BOTH, so that neither page can bring it back.
const READING = readingPage(HOME, readFileSync(join(ROOT, "reading.html"), "utf8")), BOTH = HOME + "\n" + READING;
const AGENTSRC = readFileSync(join(ROOT, "src", "agent.mjs"), "utf8");
const STATIC_ONLY = process.argv.includes("--static");
const BASE = process.argv.slice(2).find((a) => !a.startsWith("--")) || "http://localhost:55225";
const TAG = "PUBLIC_API_V11";
let passed = 0, failed = 0;
function check(name, cond, detail) {
  if (cond) { passed++; console.log("  ok   " + name); }
  else { failed++; console.log("  FAIL " + name + (detail ? "  — " + detail : "")); }
}
// Test-only reader of getValidatorGrowth's contract: youth affects larger windows,
// but a gap crosses each window's start independently. A null is never unexplained.
const FIRST_COUNTED_WINDOWS = [["today", 86400000, "24 h"], ["week", 7 * 86400000, "7 days"], ["month", 30 * 86400000, "30 days"]];
const NO_COUNT_REASONS = ["no identity has been counted on two public peerlists yet", "no store is configured on this server", "the store could not be read"];
function firstCountedWindowsOk(fc, at, skewMs = 0) {
  if (!fc || !Number.isFinite(at) || !Number.isFinite(skewMs) || skewMs < 0) return false;
  const missing = FIRST_COUNTED_WINDOWS.filter(([w]) => fc[w] === null);
  if (fc.since === null) return missing.length === 3 && NO_COUNT_REASONS.includes(fc.reason);
  const since = Date.parse(fc.since);
  if (!Number.isFinite(since) || (missing.length === 0) !== (fc.reason === null)) return false;
  const clauses = typeof fc.reason === "string" ? fc.reason.split("; ") : [];
  if (FIRST_COUNTED_WINDOWS.some(([w, , label]) => fc[w] !== null && clauses.includes("a gap in the count crosses the start of the last " + label))) return false;
  return FIRST_COUNTED_WINDOWS.every(([w, ms, label]) => {
    const start = at - ms;
    if (fc[w] !== null) return since <= start + skewMs;
    const youth = (clauses.includes("the starting set is still being counted") && since > at - skewMs)
      || FIRST_COUNTED_WINDOWS.some(([, youngMs, youngLabel]) => youngMs <= ms && since > at - youngMs - skewMs
        && clauses.includes("the count of new identities started less than " + youngLabel + " ago"));
    return (since > start - skewMs && youth) || clauses.includes("a gap in the count crosses the start of the last " + label);
  });
}
const count = (hay, needle) => hay.split(needle).length - 1;
const FULL_ID = /0x[0-9a-fA-F]{64}/;
const IPV4 = /\b\d{1,3}\.\d{1,3}\.\d{1,3}\.\d{1,3}\b/;
const HOSTPORT = /[a-z0-9.-]+:\d{4,5}\b/i;
const BANNED = BANNED_PUBLIC_LANGUAGE;
const ALLOWED = ["Neither is a score or a go/no-go.", "DNO informs context; it does not advise, predict, score, certify, or decide action.", "This is not a decentralization score."];
function withoutAllowed(s) { for (const a of ALLOWED) s = s.split(a).join(""); return s; }
function keysDeep(v, out = []) {
  if (Array.isArray(v)) v.forEach((x) => keysDeep(x, out));
  else if (v && typeof v === "object") for (const k of Object.keys(v)) { out.push(k); keysDeep(v[k], out); }
  return out;
}
function stringsDeep(v, out = []) {
  if (typeof v === "string") out.push(v);
  else if (Array.isArray(v)) v.forEach((x) => stringsDeep(x, out));
  else if (v && typeof v === "object") for (const k of Object.keys(v)) { out.push(k); stringsDeep(v[k], out); }
  return out;
}

console.log("\n[" + TAG + "] static: homepage.html, reading.html and agent.mjs agree");
// The agent fills these markers for readers without JavaScript; a marker that drifts is silently not filled.
const card = (key, label) => '<div data-card="' + key + '"><p class="k">' + label + '</p><p class="v"><span class="ind" data-tone="pending"></span><span class="val">reading</span></p><p class="s" data-src="api"></p>';
const MARKERS = [
  '<div class="k-first-screen-card" id="panel" data-state="pending">',
  '<span class="ind" id="status-ind" data-tone="pending"></span><span id="status-value">READING</span>',
  '<span class="ind" id="band-ind" data-tone="pending"></span><span id="band-status">reading</span>',
  '<p class="seeds" id="seeds-line" aria-live="polite">The first request to /organism is in flight.</p>',
  '<p class="fallback-disclosure" id="fallback-disclosure" hidden></p>',
  '<span class="ind" id="ag-ind" data-tone="pending"></span><span id="ag-state">reading</span>',
  '<span id="live-text">connecting</span>',
  card("trend", "trend"), card("risk", "risk"), card("confidence", "confidence"), card("data_quality", "data quality"),
  // V7 first screen (PR-3 ④): the reading's sentence, its clock and version, and its own agreement card.
  '<p class="summary" id="summary" data-src="api">reading</p>', '<span id="obs-at">not read yet</span>', '<span id="api-v">reading</span>', card("reading_agreement", "agreement")
];
// The locked homepage's own filler (src/home-nojs.mjs), on the same bodies the rest of the page is filled from.
const lockNoJs = (o, h) => (html, c, hv) => homeNoJs(html, { organism: o, health: { ...h, ...hv }, hosts: {}, orgs: false, mainnet: false, day: null, week: null });
const VW_MARKER = '<p class="note" id="vw-line">Validator counts are published on <a href="/health">/health</a> as on_chain_validators and validator_watch.</p>';
MARKERS.forEach((m, i) => check("H" + (i + 1) + " fill marker present once: " + m.slice(0, 48), count(READING, m) === 1, "count " + count(READING, m)));
// The first screen's own markers are on both pages, and the agent fills both with one function.
check("H5d the first screen's fill markers (panel, word, reason, clock, fallback line, live pill) are on the homepage too, once each",
  [0, 2, 4, 6, 11, 12].every((i) => count(HOME, MARKERS[i]) === 1), [0, 2, 4, 6, 11, 12].map((i) => count(HOME, MARKERS[i])).join(","));
check("H5b the opening condition marker is present once and has the same server fill marker",
  count(HOME, '<p class="opening-conditions" id="opening-conditions" hidden></p>') === 1
  && SRC.includes("openingConditions: '<p class=\"opening-conditions\" id=\"opening-conditions\" hidden></p>'"));
const WITNESS_RULE_MARKER = '<p class="seeds-cap" id="ctx-witness-rule" hidden><a href="/methodology#witnesses">How validators stand in</a></p>';
check("H5c the witness-rule link is static markup with one shared no-JS fill marker and a real Methodology destination",
  count(READING, WITNESS_RULE_MARKER) === 1 && SRC.includes("witnessRule: '" + WITNESS_RULE_MARKER + "'")
  && readFileSync(join(ROOT, "methodology.html"), "utf8").includes('<section id="witnesses">'));
check("H25 validators line: marker present once, and the agent fills it from the same text", count(READING, VW_MARKER) === 1 && SRC.includes("validators: '" + VW_MARKER + "'"), "count " + count(READING, VW_MARKER));
// Stage 1 keeps the two reading-input tiles in the band and moves the two separately timed validator figures below.
// All four remain filled from the same functions, once each; their placement is checked by H42/H43/H44/H52.
const TILE_MARKER = (k) => '<p class="tv" id="tile-' + k + '-v">reading</p><p class="ts" id="tile-' + k + '-s" data-src="api"></p>';
const BETWEEN_MARKER = '<span id="tile-between">Neither validator figure shows how many validators are online.</span> <a href="/methodology#validators" id="tile-between-a">How these figures are read</a>';
check("H26 the reading and validator figures: each marker and the validator qualification present once, filled from the same strings",
  ["median", "seeds", "onchain", "answered"].every((k) => count(READING, TILE_MARKER(k)) === 1 && SRC.includes("homeTileMarker(\"" + k + "\")")) && count(READING, BETWEEN_MARKER) === 1
  && SRC.includes("between: '" + BETWEEN_MARKER + "'") && SRC.includes("return '<p class=\"tv\" id=\"tile-' + key + '-v\">reading</p><p class=\"ts\" id=\"tile-' + key + '-s\" data-src=\"api\"></p>';")
  && !BOTH.includes('id="door-n"') && !BOTH.includes('id="cycle-lead"'), ["median", "seeds", "onchain", "answered"].map((k) => count(READING, TILE_MARKER(k))).join(","));
// Every element the page's script asks for by id is in the page: a removed element whose handler stays stops the whole
// script before the first render (FS: the door's click handler outlived the door).
{
  // One script runs on both pages: an id it asks for is on at least one of them. That each page asks only for its own is run in a
  // browser on both (tools/homepage-preview/reading-check.mjs: no script error, every block filled).
  const asked = [...new Set([...HOME.matchAll(/\$\('([a-z0-9-]+)'\)/g)].map((m) => m[1]))], lacking = asked.filter((id) => !BOTH.includes('id="' + id + '"'));
  check("H41 every id the pages' script asks for with $('…') is on the homepage or on /reading", asked.length > 50 && lacking.length === 0, lacking.join(", "));
}
// The agent's fill for readers without JavaScript, run as shipped (its source, sliced from agent.mjs) on homepage.html,
// with the two operator captures as the agent's state: the band is filled from the same functions, nothing in it is
// left "reading", a count stands only with its clock, and a list not agreed carries no count.
{
  const i = SRC.indexOf("var HOME_TONE = {"), j = SRC.indexOf("// The locked DNO mark");
  const FX = join(ROOT, "tools", "homepage-preview", "fixtures"), fx = (n) => JSON.parse(readFileSync(join(FX, n), "utf8"));
  const fill = (o, h) => new Function("escHtml", "computeCanonicalState", "publicOnChainValidators", "publicValidatorWatch", "latestValidatorRound", "validatorPublishConfig", "latestPublicNodes", "validatorsNoJsLine", "homeLockNoJs", "standInLine", "NETWORK", "HC",
    "var { " + Object.keys(HC).join(", ") + " } = HC;\n" + SRC.slice(i, j) + "\nreturn renderHomepageNoJs;")(
    escHtml, () => Object.assign({}, o, { agreement: Object.assign({ state: o.agreement }, o.agreement_detail) }), () => h.on_chain_validators, () => h.validator_watch, null, () => ({}), h.publicNodes, () => null, lockNoJs(o, h), standInLine, { open: false }, HC)(READING);
  const bandOf = (html) => html.slice(html.indexOf('id="band"'), html.indexOf('<div class="strip cards" id="cards">'));
  const explainOf = (html) => html.slice(html.indexOf('<details class="explain" id="explain">'), html.indexOf('</details>', html.indexOf('<details class="explain" id="explain">')));
  const A = fill(fx("organism-capture-20261021T072727Z.json"), fx("health-capture-20261021T072727Z.json")), B = fill(fx("organism-capture-20261023T122827Z.json"), fx("health-capture-20261023T122827Z.json"));
  const a = bandOf(A), b = bandOf(B), xa = explainOf(A), xb = explainOf(B), pa = panelOf(A), pb = panelOf(B), va = validatorFiguresOf(A), vb = validatorFiguresOf(B);
  check("H42 no-JS fill, 21 Oct capture: the reading has median/seeds only; separate validator figures retain 35 ACTIVE, 6 answered, both clocks and their qualification",
    i > 0 && j > i && pa.includes('<span id="band-status">stable</span>') && a.includes('id="tile-median-v">6,675</p>') && a.includes('id="tile-seeds-v">2 <span class="tu">of 3</span></p><p class="ts" id="tile-seeds-s" data-src="api">gave their own height; 1 did not</p>')
    && !pa.includes('id="tile-onchain-v"') && !pa.includes('id="tile-answered-v"')
    && va.includes('id="tile-onchain-v">35 <span class="tu">ACTIVE</span></p><p class="ts" id="tile-onchain-s" data-src="api">list read 07:27:23 UTC</p>')
    && va.includes('id="tile-answered-v">6</p><p class="ts" id="tile-answered-s" data-src="api">checked 07:27:23 UTC</p>')
    && va.includes(">35 and 6 are two observations on their own clocks. Neither shows how many validators are online.</span>")
    && va.includes('<a href="/methodology#validators" id="tile-between-a">How these figures are read</a>') && !/>reading</.test(a + va), (a + va).slice(0, 900));
  check("H43 no-JS fill, 23 Oct capture: unknown validator figures remain outside the reading; no historical count is retained",
    vb.includes('class="tv none" id="tile-onchain-v">unknown</p>') && vb.includes('class="tv none" id="tile-answered-v">unknown</p>') && b.includes('id="tile-seeds-v">1 <span class="tu">of 3</span></p>')
    && !pb.includes('id="tile-onchain-v"') && !pb.includes('id="tile-answered-v"')
    && vb.includes(">Neither validator figure shows how many validators are online.</span>") && !/>reading</.test(b + vb) && !/\b35\b/.test(vb), (b + vb).slice(0, 900));
  // The seeds line under the band: left out when calm (21 Oct: two seeds, aligned), kept when validators stand in (23 Oct).
  check("H46 no-JS fill: the seeds line is hidden when it says nothing the band does not, shown when it does, and Explain carries it in full either way",
    pa.includes('<p class="seeds" id="seeds-line" aria-live="polite" hidden>2 of 3 configured seeds answered.') && pb.includes('<p class="seeds" id="seeds-line" aria-live="polite">1 of 3 configured seeds answered.')
    && xa.includes('<p id="x-seeds">2 of 3 configured seeds answered.') && xb.includes('<p id="x-seeds">1 of 3 configured seeds answered. 4 validators'), a.slice(Math.max(0, a.indexOf("seeds-line") - 20), a.indexOf("seeds-line") + 160));
  // Explain this reading, without JavaScript: the summary verbatim, each figure's clock, each field's value and reason.
  const o21 = fx("organism-capture-20261021T072727Z.json"), o23 = fx("organism-capture-20261023T122827Z.json");
  check("H47 no-JS fill: the published summary is visible before Explain, which links to it and keeps all source clocks and field reasons",
    A.includes('<p class="summary" id="summary" data-src="api">' + escHtml(o21.summary) + '</p>')
    && B.includes('<p class="summary" id="summary" data-src="api">' + escHtml(o23.summary) + '</p>')
    && A.indexOf('id="summary"') < A.indexOf('<details class="explain"') && B.indexOf('id="summary"') < B.indexOf('<details class="explain"')
    && !xa.includes('id="summary"') && !xb.includes('id="summary"') && xa.includes('href="#summary"') && xb.includes('href="#summary"') && xa.includes('<span id="x-status">stable</span>')
    && xa.includes('<span id="x-at-reading">read 07:27:13 UTC</span>') && xa.includes('<span id="x-at-list">read 07:27:23 UTC</span>') && xa.includes('<span id="x-at-check">round 07:27:23 UTC</span>')
    && xa.includes('<span class="xw" data-why="risk">' + escHtml(o21.risk_factors.join(" · ")) + '</span>') && xa.includes('<span class="xw" data-why="confidence">' + escHtml(o21.confidence_reason) + '</span>')
    && xa.includes('<span class="xw" data-why="data_quality">No reason is published for this value in this reading.</span>') && xa.includes('<span data-whyv="reading_agreement">strong</span>')
    && xb.includes('<span class="xw" data-why="risk">' + escHtml(o23.risk_factors.join(" · ")) + '</span>') && !/>reading</.test(xa) && !/>reading</.test(xb) && !/>not read yet</.test(xa)
    && xa.includes('<p class="xnote" id="x-insufficient" hidden>') && xa.includes("LIVE is the age of DNO's last completed observation, not the network's state."), xa.slice(0, 900));
  // F-FS-02: the on-chain source line, without JavaScript, on an agreed list (21 Oct), a list not agreed with validators
  // standing in (23 Oct), and the insufficient reading (0 of 3 seeds).
  const xc = explainOf(fill(fx("organism-insufficient.json"), fx("health-insufficient.json")));
  const SRC_SPAN = (s) => '<span id="x-src-list">' + s + '</span>';
  check("H51 no-JS fill: the on-chain source line claims agreement only for an agreed list, and gives the list's own reason otherwise",
    xa.includes(SRC_SPAN("2 of 3 public seeds returned the same validator list")) && xb.includes(SRC_SPAN("no agreed validator list: fewer than two public seeds returned a validator list"))
    && xc.includes(SRC_SPAN("no agreed validator list: fewer than two public seeds returned a validator list")) && ![xb, xc].some((x) => /returned the same validator list|alike/.test(x)), [xa, xb, xc].map((x) => (x.match(/<span id="x-src-list">[^<]*<\/span>/) || ["(none)"])[0]).join(" | "));
  const health = fx("health-capture-20261023T122827Z.json");
  const withMode = (mode, age = 12, extra = {}) => ({ ...o23, staleness_seconds: age, witnesses: { ...o23.witnesses, mode }, ...extra });
  const disclosure = '<p class="fallback-disclosure" id="fallback-disclosure">4 public validators stood in for a missing seed in this reading. DNO does not check who runs them. XM33, who builds DNO, runs a validator that can be one of them.</p>';
  const hiddenDisclosure = '<p class="fallback-disclosure" id="fallback-disclosure" hidden></p>';
  const disclosed = [withMode("seed_and_validators"), withMode("validators_only", 300), withMode("seed_and_validators", 301),
    withMode("validators_only", 12, { data_quality_reason: "stale" }), withMode("seed_and_validators", 12, { observed_at: "invalid" }),
    withMode("seed_and_validators", NaN), withMode("seed_and_validators", 12, { observed_at: "2100-01-01T00:00:00.000Z" })]
    .map((o) => fill(o, health));
  const undisclosed = [withMode("seeds_only"), withMode("insufficient"), withMode("validators_only", 12, { observed_at: null }),
    withMode("validators_only", 12, { observed_at: undefined }), withMode("validators_only", 12, { observed_at: "" }),
    withMode("validators_only", 12, { data_quality_reason: "no_observation" })]
    .map((o) => fill(o, health));
  check("ST1-SSR1 the exact operator-possibility disclosure follows the displayed validator-based snapshot through stale or unknown-age states; absent observations, no_observation and non-fallback modes hide it",
    disclosed.every((html) => count(html, disclosure) === 1 && !html.includes(hiddenDisclosure))
    && undisclosed.every((html) => count(html, hiddenDisclosure) === 1 && !html.includes(disclosure)));
  const conditionP = (html) => (html.match(/<p class="opening-conditions" id="opening-conditions"[^>]*>[\s\S]*?<\/p>/) || [""])[0];
  check("ST1-SSR2 the no-JS opening publishes only a valid condition count and Timeline route, with no manufactured record ID or date; empty/invalid counts stay hidden",
    conditionP(fill(withMode("insufficient", 12, { active_public_conditions: 1 }), health)) === '<p class="opening-conditions" id="opening-conditions">1 condition record reported open in this reading. <a href="/timeline">Timeline</a>.</p>'
    && conditionP(fill(withMode("insufficient", 12, { active_public_conditions: 2 }), health)) === '<p class="opening-conditions" id="opening-conditions">2 condition records reported open in this reading. <a href="/timeline">Timeline</a>.</p>'
    && conditionP(fill(withMode("insufficient", 301, { active_public_conditions: 2 }), health)) === '<p class="opening-conditions" id="opening-conditions">2 condition records reported open in this snapshot. <a href="/timeline">Timeline</a>.</p>'
    && [0, -1, 1.5, null, "1"].every((n) => conditionP(fill(withMode("insufficient", 12, { active_public_conditions: n }), health)) === '<p class="opening-conditions" id="opening-conditions" hidden></p>'));
  const bodyOf = html => (html.match(/<body\b[^>]*>/) || [""])[0];
  check("ST1-SSR3 stale no-JS snapshots mark both reading and canonical agreement for neutral lamps before any client script runs; a fresh reading does not",
    [withMode("seed_and_validators", 301), withMode("validators_only", 12, { data_quality_reason: "stale" }), withMode("seeds_only", 301)]
      .every(o => { const body = bodyOf(fill(o, health)); return body.includes('data-reading-snapshot="true"') && body.includes('data-health-snapshot="true"'); })
    && !bodyOf(fill(withMode("seed_and_validators", 12), health)).includes('data-reading-snapshot="true"'));
  check("ST1-E2 the served observation clock binds its time to UTC with a nonbreaking space; the separate page-served clock remains explicitly non-refreshing",
    A.includes('<span id="obs-at">Observed 07:27:13\u00a0UTC</span>') && /<span id="countdown">served \d\d:\d\d:\d\d UTC · not refreshing<\/span>/.test(A));
  check("ST1-E3 a stale non-unknown SSR headline is historical while unknown stays unknown and all six field values and summary remain the published values",
    ["stable", "degraded", "unstable", "unknown"].every(status => {
      const input = { ...o21, status, staleness_seconds: 301 }, html = fill(input, health);
      return html.includes('<span id="band-status">' + (status === "unknown" ? status : "Was " + status) + '</span>')
        && html.includes('<span id="status-value">' + status.toUpperCase() + '</span>') && html.includes('<span id="xw-status">' + status + '</span>')
        && ["trend", "risk", "confidence", "data_quality", "reading_agreement"].every(key => {
          const value = input[key === "reading_agreement" ? "agreement" : key];
          const card = (html.match(new RegExp('<div data-card="' + key + '">[\\s\\S]*?<span class="val">([^<]*)</span>')) || [])[1];
          return card === value && html.includes('<span data-whyv="' + key + '">' + value + '</span>');
        }) && html.includes('<p class="summary" id="summary" data-src="api">' + escHtml(input.summary) + '</p>');
    }));
}
// S25b's predicate, run here on the agent's no-JS fill of both captures (the static suite never reached S25b before).
{
  const FX = join(ROOT, "tools", "homepage-preview", "fixtures"), fx = (n) => JSON.parse(readFileSync(join(FX, n), "utf8"));
  const i = SRC.indexOf("var HOME_TONE = {"), j = SRC.indexOf("// The locked DNO mark");
  const fill = (o, h) => new Function("escHtml", "computeCanonicalState", "publicOnChainValidators", "publicValidatorWatch", "latestValidatorRound", "validatorPublishConfig", "latestPublicNodes", "validatorsNoJsLine", "homeLockNoJs", "standInLine", "NETWORK", "HC",
    "var { " + Object.keys(HC).join(", ") + " } = HC;\n" + SRC.slice(i, j) + "\nreturn renderHomepageNoJs;")(
    escHtml, () => Object.assign({}, o, { agreement: Object.assign({ state: o.agreement }, o.agreement_detail) }), () => h.on_chain_validators, () => h.validator_watch, null, () => ({}), h.publicNodes, () => null, lockNoJs(o, h), standInLine, { open: false }, HC)(READING);
  const caps = ["20261021T072727Z", "20261023T122827Z"].map((t) => { const o = fx("organism-capture-" + t + ".json"), h = fx("health-capture-" + t + ".json"); return { o, h, html: fill(o, h) }; });
  const t21 = bandTiles(caps[0].html);
  check("H52 S25b's check on both captures: reading-input tiles and separate validator figures filled, count clocks and seeds line retained",
    caps.every((c) => panelOf(c.html).length > 1000 && panelNoJsOk(c.html, c.h, [c.o.witnesses || {}, c.h.witnesses || {}]))
    && t21[2][4] === "list read 07:27:23 UTC" && t21[3][4] === "checked 07:27:23 UTC", JSON.stringify(t21.map((m) => m.slice(2))));
}
// W1 (say only what is measured). The strings below are the published ones; each check fails at 42490f6.
const W1 = {
  fine: "How the seeds' median height moved over 24 hours. Advancing: it rose from one five-minute window to the next, at any rate. Not block production, not a cause.",
  note: 'Without JavaScript this page shows the reading, the counts and the tables as they stood when it was served. The detailed views further down fill in with JavaScript; all of their values are in the JSON this page reads: <a href="/organism">/organism</a>, <a href="/health">/health</a>, <a href="/incidents">/incidents</a> and <a href="/catalog">/catalog</a>.',
  docs: "That commit need not be the code this server runs.",
  glossary: "a row in the on-chain validators table. DNO counts the rows of the list two public seeds return alike. That list shows validators as of the block it was read; validators that are leaving or have left may not appear in it, so it is not a count of either. DNO assigns none of these statuses.",
  glossaryMainnet: "a row in the on-chain validators table. DNO counts the rows of the list the team's gateway returns, while a recent block fits it. That list shows validators as of the block it was read; validators that are leaving or have left may not appear in it, so it is not a count of either. DNO assigns none of these statuses.",
  reset: "document.querySelectorAll('[data-nojs]').forEach((n) => { n.textContent = 'reading'; n.removeAttribute('data-nojs'); });",
  comment: "// configured observation interval (default 20 s), independent of the publish interval; a reading's age is its own observed_at, not this number",
};
// The part of a served /reading from its first section to the page script: where W1 marks script-only values. The first screen above
// it is filled by the agent.
const READING_BLOCK = '<div class="r5 lk" id="full-reading">';
const belowPanel = (html) => { const a = html.indexOf(READING_BLOCK), b = a < 0 ? -1 : html.indexOf("<script", a); return a < 0 || b < 0 ? "" : html.slice(a, b); };
{
  check("H53 W1-1 movement: the tone map gives `normal` no green, the panel's fine print says what advancing means, the page uses the shared movementLine",
    READING.includes("movement: { normal: 'neutral', interrupted: 'neutral', unknown: 'unknown' }") && !BOTH.includes("movement: { normal: 'ok'") && count(READING, W1.fine) === 1
    && count(READING, "HOME_CYCLE.movementLine(") === 2, count(READING, "HOME_CYCLE.movementLine("));
  const FX = join(ROOT, "tools", "homepage-preview", "fixtures"), fx = (n) => JSON.parse(readFileSync(join(FX, n), "utf8"));
  const i = SRC.indexOf("var HOME_TONE = {"), j = SRC.indexOf("// The locked DNO mark");
  const fill = (o, h, page = READING) => new Function("escHtml", "computeCanonicalState", "publicOnChainValidators", "publicValidatorWatch", "latestValidatorRound", "validatorPublishConfig", "latestPublicNodes", "validatorsNoJsLine", "homeLockNoJs", "standInLine", "NETWORK", "HC",
    "var { " + Object.keys(HC).join(", ") + " } = HC;\n" + SRC.slice(i, j) + "\nreturn renderHomepageNoJs;")(
    escHtml, () => Object.assign({}, o, { agreement: Object.assign({ state: o.agreement }, o.agreement_detail) }), () => h.on_chain_validators, () => h.validator_watch, null, () => ({}), h.publicNodes, () => null, lockNoJs(o, h), standInLine, { open: false }, HC)(page);
  const served = ["20261021T072727Z", "20261023T122827Z"].map((t) => fill(fx("organism-capture-" + t + ".json"), fx("health-capture-" + t + ".json")));
  const res = served.map((html) => { const b = belowPanel(html), top = html.slice(0, html.indexOf(READING_BLOCK));
    return { topReading: (top.slice(top.indexOf('<main')).match(/>reading</g) || []).length, countdown: (html.match(/<span id="countdown">([^<]*)<\/span>/) || [])[1], reading: (b.match(/>reading</g) || []).length, marked: (b.match(/ data-nojs>shown with JavaScript</g) || []).length,
      anyMark: (b.match(/data-nojs/g) || []).length, topMark: (top.match(/data-nojs/g) || []).length }; });
  // The homepage keeps two script-only values of its own: the counts over the condition records.
  const front = ["20261021T072727Z", "20261023T122827Z"].map((t) => { const html = fill(fx("organism-capture-" + t + ".json"), fx("health-capture-" + t + ".json"), HOME), main = html.slice(html.indexOf("<main"), html.indexOf("</main>"));
    return { reading: (main.match(/>reading</g) || []).length, marked: (main.match(/<span id="(?:inc|cond)-count"[^>]* data-nojs>shown with JavaScript</g) || []).length, anyMark: (main.match(/data-nojs/g) || []).length, countdown: /<span id="countdown">served \d\d:\d\d:\d\d UTC · not refreshing<\/span>/.test(html) }; });
  check("H54 W1-2 no-JS fill, both captures: the countdown says when the page was served and that it does not refresh; no value on either page is left 'reading'; each of the 26 script-only values (24 on /reading, 2 on the homepage) is marked and says so; nothing in the panel is marked; the page script resets the marks",
    res.every((r) => /^served \d\d:\d\d:\d\d UTC · not refreshing$/.test(r.countdown || "") && r.reading === 0 && r.marked === 24 && r.anyMark === 24 && r.topMark === 0 && r.topReading === 0)
    && front.every((r) => r.countdown && r.reading === 0 && r.marked === 2 && r.anyMark === 2)
    && count(HOME, W1.reset) === 1 && HOME.indexOf(W1.reset) < HOME.indexOf("const SERVED_BY_AGENT"), JSON.stringify([res, front]));
  check("H55 W1-2 the note for readers without JavaScript says what is served and where every count is; the old note is gone",
    count(READING, W1.note) === 1 && !BOTH.includes("Live readings on this page need JavaScript"));
  check("H56 W1-3 /docs says what /version's commit fields are, and that the commit need not be the running code (the agent guide already did)",
    SRC.includes("the newest commit on the master branch of DNO\\'s public repository as GitHub gave it at <code>checkedAt</code>") && SRC.includes(W1.docs)
    && !SRC.includes("'Running agent version and the version most seeds report.'"));
  check("H57 W1-5/6: the stake grouped through groupDigits with its plain sub-line; the UNSTAKING row through unstakingCell; the glossary says what the list is and is not; the old wordings are gone",
    count(READING, W1.glossary) === 1 && !BOTH.includes("DNO counts ACTIVE and UNSTAKING rows") && READING.includes("HOME_CYCLE.unstakingCell(oc, pend)") && !BOTH.includes("'none listed'")
    && READING.includes("HOME_CYCLE.groupDigits(oc.min_validator_stake)") && READING.includes("raw, as the list reports it; the list states no unit") && !BOTH.includes("raw, as reported'"));
  check("H58 W1-7 the observation-interval comment states the configured 20 s and what a reading's age is; '1 min' is gone",
    SRC.includes(W1.comment) && !SRC.includes("1 min monitoring"));
  const SCH = JSON.parse(readFileSync(join(ROOT, "organism.schema.json"), "utf8"));
  const st = (((((SCH.properties || {}).last_24h || {}).properties || {}).chain_movement || {}).properties || {}).state || {};
  check("H59 W1-1 the schema says what `normal` means (description only; the enum is unchanged)",
    JSON.stringify(st.enum) === JSON.stringify(["unknown", "normal", "interrupted"]) && st.description === "normal: the seeds' median rose in every five-minute bucket of the window (and at least the published share). It says nothing about rate.", JSON.stringify(st));
}
// W2 (findable and shareable): each page's head carries its own description, canonical URL and share tags.
// The served twins are S45 to S50; src/site-meta.test.mjs holds the module's own checks.
const W2_FILES = { "/sources": "sources.html", "/methodology": "methodology.html", "/criteria": "criteria.html", "/commerce": "commerce.html", "/commerce/methodology": "commerce-methodology.html", "/about-demos": "about-demos.html", "/agent": "agent-guide.html" };
// One page's head as the served page carries it: one of each tag, the canonical URL on the public origin plus the
// page's own path, og:title equal to the page's <title>, an absolute og:image under /assets/dno-share-.
function w2HeadOk(html, route) {
  const head = html.slice(0, html.indexOf("</head>")), one = (re) => (head.match(re) || []).length === 1;
  const title = (head.match(/<title>([^<]*)<\/title>/) || [])[1], ogt = (head.match(/<meta property="og:title" content="([^"]*)">/) || [])[1];
  const url = PUBLIC_ORIGIN + route;
  return one(/<meta name="description" /g) && one(/<link rel="canonical" /g) && one(/<meta property="og:url" /g) && one(/<meta property="og:image" /g) && one(/<meta name="twitter:card" /g)
    && head.includes('<link rel="canonical" href="' + url + '">') && head.includes('<meta property="og:url" content="' + url + '">')
    && typeof title === "string" && title === ogt && title === escHtml(SITE_META[route].title)
    && new RegExp('<meta property="og:image" content="' + PUBLIC_ORIGIN.replace(/[.]/g, "\\.") + '/assets/dno-share-[0-9a-f]{8}\\.jpg">').test(head)
    && head.includes('<meta name="twitter:card" content="summary_large_image">') && /<link rel="apple-touch-icon" sizes="180x180" href="\/assets\/dno-touch-icon-[0-9a-f]{8}\.png">/.test(head);
}
{
  const notLoaded = Object.entries(W2_FILES).filter(([r, f]) => !SRC.includes('applySiteKit(networkPage(readFileSync("' + f + '", "utf8"), "' + f + '", NETWORK), "' + r + '")') || count(readFileSync(join(ROOT, f), "utf8"), "<!--dno:head-->") !== 1);
  check("H60 W2-1 every static page is loaded with its own route, and carries the head marker once", notLoaded.length === 0, notLoaded.map(([r]) => r).join(", "));
  const bare = [...SRC.matchAll(/siteHead\(([^)]*)\)/g)].map((m) => m[1]).filter((a) => a !== "route" && a !== "null" && !/^"\/[a-z/-]*"$/.test(a));
  check("H61 W2-1 every server-built head names its own route (timeline, reference twice, docs); only the 404 page and the internal /fleet page (no share tags, never public) have none",
    count(SRC, "<title>Timeline · Demos Network Oracle</title>' + siteHead(\"/timeline\")") === 1 && count(SRC, "<title>Reference · Demos Network Oracle</title>' + siteHead(\"/reference\")") === 2
    && SRC.includes('applySiteKit(DOCS_HTML, "/docs")') && bare.length === 0 && count(SRC, "siteHead(null)") === 2 && SRC.includes("renderFleetPage(fv, { head: siteHead(null)") && SITE_ROUTES.length === 12, bare.join(", "));
  check("H62 W2-1/3 the head the homepage and /reading share has one meta marker and neither an inline icon nor a description of its own; the agent fills it on each with the hashed icon and that page's tags",
    [HOME, READING].every((h) => count(h, "<!--dno:meta-->") === 1 && h.indexOf("<!--dno:meta-->") < h.indexOf("</head>")) && !BOTH.includes("data:image") && !/<meta name="description"/.test(BOTH)
    && SRC.includes("function homeMeta(html, route) { return html.replace(HOME_META_MARKER, (SITE_FAVICON ? '<link rel=\"icon\" type=\"image/png\" sizes=\"64x64\" href=\"' + SITE_FAVICON.path + '\">' : '') + networkText(pageMeta(route, META_ASSETS), NETWORK)); }")
    && SRC.includes('HOMEPAGE_HTML = homeMeta(HOMEPAGE_HTML, "/");') && SRC.includes('READING_HTML = homeMeta(READING_HTML, "/reading");'));
  const A = { share: "/assets/dno-share-0123abcd.jpg", touch: "/assets/dno-touch-icon-4567ef01.png" };
  const asm = Object.entries(W2_FILES).map(([r, f]) => [r, readFileSync(join(ROOT, f), "utf8").replace("<!--dno:head-->", pageMeta(r, A))]).concat([["/", HOME.replace("<!--dno:meta-->", pageMeta("/", A))], ["/reading", READING.replace("<!--dno:meta-->", pageMeta("/reading", A))]]);
  const asmBad = asm.filter(([r, h]) => !w2HeadOk(h, r));
  check("H63 W2-1 each static page, the homepage and /reading, assembled as the agent does: one description, canonical and og:url on the public origin, og:title its own <title>, the share card, a large card (static twin of S45)",
    asm.length === 9 && asmBad.length === 0, asmBad.map(([r]) => r).join(", "));
}
// Share-fix (study 2026-10-30): B1 the UNSTAKING wording site-wide, B2 the independence line on narrow screens, S1 the empty
// fixnet table, S2 to S4 accessibility and text drift. Served twins: S51 to S53.
const SF = {
  oldUnstaking: [/Counts of ACTIVE and UNSTAKING rows/, /DNO counts ACTIVE and UNSTAKING rows/],
  listWords: "DNO counts the rows of the list two public seeds return alike. That list shows validators as of the block it was read; validators that are leaving or have left may not appear in it, so it is not a count of either.",
  indep: '<span class="indep">Independent observability · <br>not an official Demos product.</span>',
  indepLocked: 'Built by XM33 · <span class="indep">not an official Demos product.</span>',
};
{
  const PAGE_FILES = ["homepage.html", "reading.html", "sources.html", "methodology.html", "criteria.html", "commerce.html", "commerce-methodology.html", "about-demos.html", "agent-guide.html"];
  const texts = PAGE_FILES.map((f) => [f, readFileSync(join(ROOT, f), "utf8")]).concat([["src/agent.mjs", SRC]]);
  const stale = texts.filter(([, t]) => SF.oldUnstaking.some((re) => re.test(t))).map(([f]) => f);
  const ABOUT = readFileSync(join(ROOT, "about-demos.html"), "utf8");
  check("H64 B1 no page and no server-built page says DNO counts UNSTAKING rows; About Demos uses the homepage's accepted words and points to the caveat",
    stale.length === 0 && ABOUT.includes(SF.listWords) && READING.includes(SF.listWords) && ABOUT.includes('Whether the list carries <code>UNSTAKING</code> rows at all is not confirmed (<a href="/methodology#validators">Methodology</a>)'), stale.join(", "));
  const kitChrome = (() => { const c = readFileSync(join(ROOT, "assets", "site.css"), "utf8"); return c.slice(c.indexOf("/* chrome:start */"), c.indexOf("/* chrome:end */")); })();
  check("H65 B2 the independence line is never hidden: below the full header width it is its own row; the same words on every page's header",
    !/\.indep \{ display: none; \}/.test(kitChrome) && kitChrome.includes(".indep { order: 9; flex: 1 0 100%; padding: 0 0 10px; border-left: 0; }") && kitChrome.includes(".site-head .wrap { flex-wrap: wrap; row-gap: 0; }")
    && SRC.includes("'" + SF.indep + "'")
    // The operator's design lock (30 Dec 2026) puts the homepage's line in the footer: once, never hidden.
    && count(HOME, 'Built by XM33 · <span class="indep">not an official Demos product.</span>') === 1 && HOME.indexOf('class="indep"') > HOME.indexOf("<footer") && !/(\.indep|\.k-foot[a-z_-]*)\s*\{[^}]*display:\s*none/.test(BOTH));
  const fx = SRC.slice(SRC.indexOf("h += '<h2>Fixnet probe</h2>';"), SRC.indexOf("h += '<h2>Peer-listed identities</h2>';"));
  check("H66 S1 the fixnet table is drawn only when it has rows; with none, one sentence says so",
    /if \(!fxRows\.length\) h \+= '<p class="ref-meta" id="fixnet-empty">No rows this cycle\. This table is reference only and never enters status\.<\/p>';\n        else \{/.test(fx)
    && fx.indexOf("else {") < fx.indexOf("<table") && fx.indexOf("hosts in this table") > fx.indexOf("else {"), fx.length);
  const AG = readFileSync(join(ROOT, "agent-guide.html"), "utf8"), METH = readFileSync(join(ROOT, "methodology.html"), "utf8");
  check("H67 S2 About Demos dims by colour, not opacity; the agent guide's code blocks, the homepage snippet and the methodology parameters table take keyboard focus",
    !/tr\[data-dim="true"\] \{ opacity/.test(ABOUT) && ABOUT.includes('.sm-moves tr[data-dim="true"] td, .sm-moves tr[data-dim="true"] code { color: var(--metal-0); }')
    && (AG.match(/<pre\b/g) || []).length > 10 && (AG.match(/<pre\b/g) || []).length === (AG.match(/<pre\b[^>]*tabindex="0"/g) || []).length
    && READING.includes('<pre class="snippet" tabindex="0">') && METH.includes('<section id="published-observation-parameters">') && /<section id="published-observation-parameters">[\s\S]*?<div class="tbl-wrap" tabindex="0" role="region" aria-label="Published observation parameters">/.test(METH));
  check("H68 S3/S4 the agent guide says how a 404 answers, lists the XML and image routes, names /commerce/observations; the methodology names advancing",
    AG.includes("<p><code>404</code> — Nothing is served at that address. A request that accepts HTML gets a page; every other client gets <code>{\"error\": …}</code> as JSON.</p>")
    && AG.includes("<code>/sitemap.xml</code> (XML), <code>/favicon.ico</code> and <code>/apple-touch-icon.png</code> (images)") && AG.includes('<a href="/commerce/observations">GET /commerce/observations</a> (Layer 2 only')
    && !AG.includes('<a href="/commerce">GET /commerce</a>') && METH.includes("The homepage shows <em>normal</em> as <em>advancing</em>: the median rose in every compared five-minute window; it says nothing about rate."));
}
check("H50 the on-chain source line is a fill marker (present once, the agent fills the same one), and no fixed agreement wording is left in it",
  count(READING, '<dd><span id="x-src-list">the validator list</span>, from <code>/health</code>, <span id="x-at-list">not read yet</span></dd>') === 1
  && SRC.includes("xSrcList: '<span id=\"x-src-list\">the validator list</span>'") && !BOTH.includes("returned alike"), count(READING, 'id="x-src-list"'));
// Stage 1's operator-approved replacement: the published reason is visible beside the large reading word, before
// controls and Explain. The detailed insufficient-visibility limit remains in Explain rather than a second banner.
check("H48 the published reason is visible before controls and Explain; the retired insufficient banner is absent and its detailed limit remains in Explain",
  count(READING, '<p class="summary" id="summary" data-src="api">reading</p>') === 1
  && READING.indexOf('id="summary"') > READING.indexOf('id="band-status"') && READING.indexOf('id="summary"') < READING.indexOf('id="btn-pause"')
  && READING.indexOf('id="summary"') < READING.indexOf('<details class="explain"') && !BOTH.includes('id="insufficient"')
  && count(READING, "Network observability is limited.") === 1 && READING.indexOf("Network observability is limited.") > READING.indexOf('id="x-insufficient"') && READING.indexOf("Network observability is limited.") < READING.indexOf('id="x-insufficient"') + 80);
// Each field's definition link in Explain points at a section the methodology page really has.
{
  const METH = readFileSync(join(ROOT, "methodology.html"), "utf8");
  const ex = READING.slice(READING.indexOf('<details class="explain" id="explain">'), READING.indexOf('</details>', READING.indexOf('<details class="explain" id="explain">')));
  const anchors = [...ex.matchAll(/href="\/methodology#([a-z0-9-]+)"/g)].map((m) => m[1]);
  check("H49 Explain links each of the six fields to its own section on /methodology, and every section exists", anchors.length === 6 && new Set(anchors).size === 6 && anchors.every((id) => METH.includes('id="' + id + '"')), anchors.join(", "));
}
// The band's labels name the field each tile shows: the seeds' median (one seed's height is not a median, and DNO reads
// heights the seeds report, not the chain's latest block), and the rows that answered DNO as their listed key (rows that
// answered with another key or none answered DNO too: validator_watch publishes them apart).
{
  const labels = [...READING.slice(READING.indexOf('id="band"'), READING.indexOf('<div class="rsum">')).matchAll(/<p class="k">([^<]+)<\/p>/g)].map((m) => m[1]);
  const validatorLabels = [...validatorFiguresOf(READING).matchAll(/<p class="k">([^<]+)<\/p>/g)].map((m) => m[1]);
  check("H44 the reading's labels are median block and public seeds; separately timed validator figures retain on chain and answered as listed (never latest block or answered DNO)",
    JSON.stringify(labels) === JSON.stringify(["median block", "public seeds"])
    && JSON.stringify(validatorLabels) === JSON.stringify(["on chain", "answered as listed"])
    && !/>\s*(latest block|answered DNO)\s*</i.test(BOTH), labels.join(" | ") + " / " + validatorLabels.join(" | "));
}
// Stage 1 names the absolute observation clock, keeps Pause/Refresh as text, and keeps the separate refresh countdown.
check("H45 the head: the agent binds a valid observation clock to UTC, distinguishes an invalid time from no observation, keeps Pause/Refresh, and puts the API version on the last line",
  SRC.includes(`'<span id="obs-at">' + (hasObservation ? 'Observed ' + e(c.observed_at.slice(11, 19)) + '\\u00a0UTC' : unknownObservationTime ? 'Observation time not reported' : 'No observation time') + '</span>'`)
  && READING.includes("`next in ${left} s`") && READING.includes('id="btn-pause"') && READING.includes('id="btn-refresh"')
  && /<p class="bound">[^<]*API <span id="api-v">reading<\/span>\.<\/p>/.test(READING));
check("ST1-B4 clock rules address the actual panel metadata: observation time can wrap, running countdown remains one unit, and paused snapshot text may wrap",
  /\.panel \.meta \.sep\s*\{[^}]*color:\s*var\(--metal-1\)/.test(HOME)
  && /\.panel \.meta #obs-at\s*\{[^}]*white-space:\s*normal/.test(HOME)
  && /\.panel \.meta #countdown\s*\{[^}]*white-space:\s*nowrap/.test(HOME)
  && /\.panel\[data-paused="true"\] \.meta #countdown\s*\{[^}]*white-space:\s*normal/.test(HOME)
  && !/\.panel:has\(/.test(BOTH));
{
  const pauseBody = (HOME.match(/\$\('btn-pause'\)\.addEventListener\('click', \(e\) => \{([\s\S]*?)\n  \}\);/) || ["", ""])[1];
  const panel = { dataset: {} }, label = { textContent: "Pause data refresh" }, button = { attrs: {}, setAttribute(k, v) { this.attrs[k] = v; } }, noop = () => {};
  const toggle = new Function("$", "clearTimeout", "stopSweep", "cycle", "schedule", "renderCountdown", "renderFreshness", "setText",
    "let paused = false, pauseRevision = 0, timer = null, lastStart = Date.now(); const REFRESH_MS = Infinity; return e => {" + pauseBody + "\nreturn {paused, pauseRevision}; };")(
    id => id === "panel" ? panel : id === "lbl-pause" ? label : undefined, noop, noop, noop, noop, noop, noop, (n, t) => { n.textContent = t; });
  const first = toggle({ currentTarget: button }), pausedPanel = panel.dataset.paused, pausedName = label.textContent, pausedAria = button.attrs["aria-pressed"];
  const second = toggle({ currentTarget: button });
  check("ST1-E6 the shipped pause handler toggles the panel's CSS state together with its button state on Pause and Resume",
    pauseBody.length > 0 && first.paused === true && first.pauseRevision === 1 && pausedPanel === "true" && pausedName === "Data refresh: Paused" && pausedAria === "true"
    && second.paused === false && second.pauseRevision === 2 && panel.dataset.paused === "false" && label.textContent === "Pause data refresh" && button.attrs["aria-pressed"] === "false");
}
// A figure that waits on its own gate is not on the first screen: the block interval (FR-WEB-INTERVAL), the seeds' block
// hash (the strip, from 2026-11-01), and the recent blocks' signatures (committee build).
{
  const band = READING.slice(READING.indexOf('id="band"'), READING.indexOf('<p class="bound">'));
  check("H40 the band ships no gated figure: no interval, no block hash, no recent-blocks signature count", band.length > 0 && !/every \[|\bevery \d+ s\b|block hash|signature|recent blocks|\[300\]/i.test(band), (band.match(/.{30}(every \[|block hash|signature|recent blocks).{30}/i) || [])[0]);
}
check("H27 This cycle card: no 'nodes aligned' and no calm or status-reason line in the page", !/nodes aligned/.test(HOME.slice(HOME.indexOf('id="panel"'), HOME.indexOf('<p class="bound">', HOME.indexOf('id="panel"')))) && !BOTH.includes('id="calm"') && !BOTH.includes('id="status-reason"'));
check("H12 agent builds the same markers", MARKERS.slice(0, 7).every((m) => SRC.includes(JSON.stringify(m).slice(1, -1).replace(/\\"/g, '"')) || SRC.includes("'" + m + "'")));
const markSha = createHash("sha256").update(readFileSync(join(ROOT, "assets", "dno-mark.jpg"))).digest("hex");
const shaInSrc = (SRC.match(/MARK_ASSET_SHA256 = "([0-9a-f]{64})"/) || [])[1];
check("H13 assets/dno-mark.jpg is the locked mark the agent serves", !!shaInSrc && markSha === shaInSrc, markSha.slice(0, 12));
check("H14 homepage references the mark asset path", HOME.includes('href="/assets/dno-mark-' + markSha.slice(0, 8) + '.jpg"') && !BOTH.includes("data:image/jpeg"));
check("H15 homepage reads the same origin", HOME.includes("const SERVED_BY_AGENT = true;"));
const homeText = withoutAllowed(BOTH);
check("H16 homepage and /reading: no banned word", !BANNED.test(homeText), (homeText.match(BANNED) || [])[0]);
// Correctness wave 1, "no implied approval" (STUDY-DNO-usefulness-correctness-2026-10-21 §3 c, i; R-05, R-06, R-07).
check("R05a a zero incident count is not shown in the ok tone (the count is structurally zero: DNO opens no record of that kind)", !/setTone\(\$\('inc-ind'\), 'ok'\)/.test(BOTH), "ok tone on inc-ind");
check("R05b the zero says so", HOME.includes("No active public incidents. DNO currently opens no record of this kind; condition records are listed below."));
check("R06 the 'After the 1.1 update' note shows under API 1.1 only, not under every later version", HOME.includes("h.api_version === '1.1'") && !/\/\^1\\\.\[1-9\]\\d\*\(\\\.\|\$\)\//.test(HOME.slice(HOME.indexOf("'seen-drop'"), HOME.indexOf("'seen-drop'") + 400)), "regex still present");
check("R07a /badge carries no tick (an approval glyph) for any status", !/\\u2713|\u2713|✓/.test(SRC.slice(SRC.indexOf('reqPath === "/badge"'), SRC.indexOf('reqPath === "/badge"') + 1600)), "tick in the badge route");
check("R07b the badge text is the status word alone when stable", SRC.includes('bLabel + (bIcon ? " " + bIcon : "")'));
// Reading integrity (PR-2; SPEC-DNO-V7 D-1, D-2, D-5, D-6): one observation, no retained count, each /health part on its own clock.
check("D1a the reading's reasons are /organism's: no same-label substitution from /health", !/same\('risk'\)|same\('confidence'\)/.test(BOTH) && HOME.includes("const rf = o.risk_factors;") && HOME.includes("const cr = o.confidence_reason;"));
check("D1b /health joins the seeds line on observation identity only (equal observed_at), never on alike labels", !BOTH.includes("statusAlike") && HOME.includes("h.observed_at === o.observed_at") && HOME.includes("function seedsReading(o, h) {\n    if (sameObservation(h, o)) {"));
check("D5a no stored or historical ACTIVE count in the page: ONE_READ and the oneread mode are gone", !/ONE_READ|oneread|\bone read\b/.test(BOTH), (HOME.match(/.{20}(ONE_READ|oneread|\bone read\b).{20}/) || [])[0]);
check("D5b a /health without on_chain_validators is 'unpublished': not reported, nothing retained (the band's tile: HOME_CYCLE.tileOnChain, B11)", HOME.includes("oc ? 'live' : 'unpublished'") && HOME.includes("HOME_CYCLE.tileOnChain(h)") && !/tileOnChain\([^)]*(last|prev|cache)/i.test(BOTH));
check("D2 the watch round shows its own clock beside the list-read clock", HOME.includes("`watch round ${clock(parseTime(w.round_at))}`") && HOME.includes("`List read ${clock(parseTime(oc.observed_at))}`"));
check("H16b homepage: no adoption, demand, settled-commerce, or rail-reality claim", !CHARACTERIZATION.test(homeText), (homeText.match(CHARACTERIZATION) || [])[0]);
check("H17 homepage and /reading: no IPv4 literal, no full identity, no Demos violet", !IPV4.test(BOTH) && !FULL_ID.test(BOTH) && !/#2B36D9/i.test(BOTH));
check("H18 homepage: no old seed sentence (DNO dials more than the seeds)", !BOTH.includes("only endpoints DNO dials"));
check("H19 lookup is requested in one place, inside the explicit button's handler", count(HOME, "getJSON('/catalog/lookup") === 1
  && /\$\('lookup-btn'\)\.addEventListener\('click', async \(\) => \{[^}]*?getJSON\('\/catalog\/lookup\?key='/.test(HOME));
// R2: what a peerlist's readiness flag means has not been confirmed on a real /info, so it is on no public surface.
// The validator changes when a reading turns stale: the body then says unknown, so a 304 for the body that said
// "stable" would be wrong. Runs the shipped function and the body's own test with a fixed clock: the two must turn at
// the same instant (the body rounds to whole seconds, so that is 300.5 s, not 300.0 s).
{
  const i = SRC.indexOf("  function observationValidators(route) {"), fn = SRC.slice(i, SRC.indexOf("\n  }\n", i) + 5);
  const g = SRC.indexOf("function getStaleness() {"), stalenessFn = SRC.slice(g, SRC.indexOf("\n}\n", g) + 3);
  const limit = Number(SRC.match(/const PUBLIC_STALE_AFTER_SECONDS = (\d+);/)[1]);
  const at = Date.UTC(2026, 9, 1, 12, 0, 0);
  const tagAt = (now, route, round, cx) => new Function("lastPublicObservedAt", "cycleCount", "latestValidatorRound", "Date", "PUBLIC_STALE_AFTER_SECONDS", "PUBLIC_CONTEXT", stalenessFn + fn + "\nreturn observationValidators;")(
    at, 7, round || null, class extends Date { static now() { return now; } }, limit, cx || "demos-testnet")(route);
  // The body's test, as computeCanonicalState writes it.
  const bodyRule = SRC.match(/var stalenessSeconds = Math\.max\(0, Math\.round\(\(nowMs - \(observedAtMs \|\| AGENT_STARTED_AT\)\) \/ 1000\)\);/) && /else if \(stalenessSeconds > PUBLIC_STALE_AFTER_SECONDS\) dataQualityReason = "stale";/.test(SRC);
  const bodyStale = (now) => Math.max(0, Math.round((now - at) / 1000)) > limit;
  const fresh = tagAt(at + 299000, "organism"), stale = tagAt(at + 301000, "organism"), later = tagAt(at + 900000, "organism");
  check("H19b the ETag is the same while a reading is fresh, changes once when it turns stale, and then stays",
    i > 0 && g > 0 && limit === 300 && stale.etag !== fresh.etag && later.etag === stale.etag && /-stale"$/.test(stale.etag) && stale.lastModified === fresh.lastModified, JSON.stringify([fresh, stale]));
  const around = [299999, 300000, 300001, 300013, 300250, 300492, 300499, 300500, 300501, 301000];
  check("H19c the ETag turns stale at the same instant as the body, not half a second before it",
    !!bodyRule && around.every((d) => /-stale"$/.test(tagAt(at + d, "organism").etag) === bodyStale(at + d)) && !bodyStale(at + 300499) && bodyStale(at + 300500),
    JSON.stringify(around.map((d) => [d, /-stale"$/.test(tagAt(at + d, "organism").etag), bodyStale(at + d)])));
  // Each route computes its validators once, before its body, and sends them with the 200. Computed again after the
  // body, a stale ETag could go out with a body that was built while the reading was still fresh.
  const routeBody = (path) => { const a = SRC.indexOf('reqPath === "' + path + '") {'); return SRC.slice(a, SRC.indexOf("} else if (reqPath ===", a + 10)); };
  const once = (path, name, firstBodyCall) => { const b = routeBody(path), calls = b.split('observationValidators("' + name + '")').length - 1; return calls === 1 && b.indexOf('observationValidators("' + name + '")') < b.indexOf(firstBodyCall); };
  check("H19e /organism, /health and /catalog each compute their validators once, before the body",
    once("/organism", "organism", "computeCanonicalState()") && once("/health", "health", "computeCanonicalState()") && once("/catalog", "catalog", "getPublicCatalog()"),
    JSON.stringify(["/organism", "/health", "/catalog"].map((p) => routeBody(p).split("observationValidators(").length - 1)));
  check("H19d /health keeps its validator-round part after the stale mark", tagAt(at + 301000, "health", { roundAt: 5 }).etag === 'W/"health-demos-testnet-' + at + '-7-stale-v5"' && tagAt(at + 1000, "health", { roundAt: 5 }).etag === 'W/"health-demos-testnet-' + at + '-7-v5"');
  check("R4-NETWORK-COHORT the same observation time on another chain gives another ETag, so no 304 crosses a switch", new Set([undefined, "demos-mainnet:1:aaaaaaaaaaaaaaaa", "demos-mainnet:1:bbbbbbbbbbbbbbbb"].map((cx) => tagAt(at, "organism", null, cx).etag)).size === 3);
  check("R4-NETWORK-COHORT every feed the homepage reads carries the context", ["/health", "/organism", "/series", "/catalog", "/catalog/lookup"].every((p) => routeBody(p).includes("PUBLIC_CONTEXT")) && /res\.end\(JSON\.stringify\(\{ context: PUBLIC_CONTEXT, scope: incScope, total: matched/.test(SRC));
  check("R4-HISTORY-RECEIPT-AGE /series sends the age of a body from its own cache", /seriesHdrs\["Age"\] = String\(Math\.max\(0, Math\.floor\(\(Date\.now\(\) - Date\.parse\(seriesBody\.to\)\) \/ 1000\)\)\)/.test(routeBody("/series")));
}
check("H20 no readiness flag in public output (toPublicPeer, catalog rows, validator_growth rows)", !/readiness_flag\s*:|reported_readiness_flag|reported_ready\b/.test(SRC)
  && !/^\s+ready: /m.test(SRC.slice(SRC.indexOf("function toPublicPeer"), SRC.indexOf("function toPublicPeer") + 900)));

check("H21 homepage has no Attest tagline and no /dashboard link", !/Observe\. Attest\. Explain\./.test(BOTH) && !/href="\/dashboard"/.test(BOTH));
// The homepage header and the site kit's header list the same links in the same order.
const listOf = (name) => [...SRC.slice(SRC.indexOf("var " + name + " = ["), SRC.indexOf("];", SRC.indexOf("var " + name + " = ["))).matchAll(/\["(\/[a-z\/-]*)", "[a-z-]+", "([^"]+)"(?:, "([a-z]+)")?\]/g)].map((m) => ({ path: m[1], label: m[2], group: m[3] || null }));
const navAgent = listOf("SITE_NAV").map((n) => n.path + " " + n.label);
const hrefs = (html) => [...html.matchAll(/<a href="(\/[a-z\/-]*)"(?: aria-current="page")?>([^<]+)<\/a>/g)].map((m) => m[1] + " " + m[2]);
const navHome = hrefs((HOME.match(/<nav class="k-main-nav" aria-label="Primary"[^>]*>([\s\S]*?)<\/nav>/) || ["", ""])[1]);
check("H22 homepage nav = site nav: five links (Reading, Timeline, Methodology, About Demos, Developers)", navAgent.length === 5 && JSON.stringify(navAgent) === JSON.stringify(navHome)
  && JSON.stringify(navAgent) === JSON.stringify(["/ Reading", "/timeline Timeline", "/methodology Methodology", "/about-demos About Demos", "/docs Developers"]), navHome.join(", "));
check("ST1-S4 the desktop opening starts its reading at the first row and lets the description take the remaining row; narrow layouts restore automatic rows",
  /\.opening\.wrap\s*\{[^}]*grid-template-rows:\s*auto\s+1fr\s*;[^}]*grid-template-areas:\s*"identity reading"\s*"description reading"/.test(HOME)
  && /@media\s*\(max-width:\s*1099px\)\s*\{\s*\.opening\.wrap\s*\{[^}]*grid-template-rows:\s*auto\s*;[^}]*grid-template-areas:\s*"identity"\s*"reading"\s*"description"/.test(HOME));
check("ST1-S5 the introduction and validator figures lead to substantive Methodology destinations whose anchors exist",
  READING.includes('<a class="cta" href="/methodology">How DNO reads</a>')
  && READING.includes('<a href="/methodology#validators" id="tile-between-a">How these figures are read</a>')
  && readFileSync(join(ROOT, "methodology.html"), "utf8").includes('<section id="validators">')
  && HOME.includes("setText($('tile-between-a'), 'How these figures are read')"));
// NAV-REACH: every HTML page the agent serves is linked from the Menu and the footer of every page, not only by its URL.
const PAGES = ["/", "/reading", "/sources", "/methodology", "/criteria", "/reference", "/timeline", "/commerce", "/about-demos", "/agent", "/docs"];
const pageList = listOf("SITE_PAGES");
check("NAV-REACH1 each listed page is a route the agent serves", PAGES.every((p) => p === "/" || SRC.includes('reqPath === "' + p + '"')), PAGES.filter((p) => p !== "/" && !SRC.includes('reqPath === "' + p + '"')).join(" "));
check("NAV-REACH2 SITE_PAGES lists every page, each in the Read or About group", PAGES.every((p) => pageList.some((n) => n.path === p)) && pageList.every((n) => n.group === "read" || n.group === "about"), pageList.map((n) => n.path).join(" "));
check("NAV-REACH3 the agent's Menu and footer are built from SITE_PAGES (every other page gets every page)", /details class="menu"><summary>Menu<\/summary><ul>' \+ sitePageLinks\(active\)/.test(SRC) && SRC.includes('sitePageLinks(active, "read")') && SRC.includes('sitePageLinks(active, "about")'));
const homeFoot = HOME.slice(HOME.indexOf('<footer class="k-site-foot'), HOME.indexOf("</footer>", HOME.indexOf('<footer class="k-site-foot'))), homeMenu = HOME.slice(HOME.indexOf('<nav class="k-mobile-nav"'), HOME.indexOf("</nav>", HOME.indexOf('<nav class="k-mobile-nav"')));
// The operator's design lock (30 Dec 2026) fixes the homepage's phone menu to the five header links; the footer, on every width, links every page.
check("NAV-REACH4 the homepage's footer links every page but /reading, which New to Demos links; its phone Menu the header's five", PAGES.every((p) => (p === "/reading" ? HOME.slice(HOME.indexOf('id="about-heading"'), HOME.indexOf("</main>")) : homeFoot).includes('href="' + p + '"')) && listOf("SITE_NAV").every((n) => homeMenu.includes('href="' + n.path + '"')), PAGES.filter((p) => !homeFoot.includes('href="' + p + '"')).join(" "));
check("NAV-REACH5 /commerce/methodology is linked from /commerce", readFileSync(join(ROOT, "commerce.html"), "utf8").includes('href="/commerce/methodology"'));
const kitCss = readFileSync(join(ROOT, "assets", "site.css"), "utf8");
const chrome = kitCss.slice(kitCss.indexOf("/* chrome:start */"), kitCss.indexOf("/* chrome:end */"));
check("H23 homepage inlines the site kit's chrome CSS verbatim", chrome.length > 1000 && HOME.includes(chrome));
// Self-hosted type and the decorative artwork (PR-3 ①): files served by content hash, named by the same hash where used.
const kitHash = (f) => createHash("sha256").update(readFileSync(join(ROOT, f))).digest("hex").slice(0, 8);
const fontSans = "/assets/geist-" + kitHash("assets/fonts/Geist-Variable.woff2") + ".woff2", fontMono = "/assets/geist-mono-" + kitHash("assets/fonts/GeistMono-Variable.woff2") + ".woff2";
check("K1 the chrome's @font-face names the served font files by their content hash", chrome.includes('url("' + fontSans + '")') && chrome.includes('url("' + fontMono + '")'), fontSans + " " + fontMono);
check("K2 the homepage preloads the same sans file; the site head preloads the served one", HOME.includes('<link rel="preload" href="' + fontSans + '" as="font" type="font/woff2" crossorigin>') && SRC.includes('loadKitAsset("assets/fonts/Geist-Variable.woff2", "geist", ".woff2", "font/woff2")'));
check("K3 no visitor's browser is sent to a font host: no Google Fonts in the homepage, the kit stylesheet or the agent", !/fonts\.(googleapis|gstatic)\.com/.test(HOME + kitCss + SRC));
check("K4 the font licence ships beside the fonts and is served", readFileSync(join(ROOT, "assets", "fonts", "OFL.txt"), "utf8").includes("SIL Open Font License, Version 1.1") && SRC.includes('loadKitAsset("assets/fonts/OFL.txt"'));
check("K5 the artwork is served in three formats from one source, by content hash", ["avif", "webp", "jpg"].every((x) => SRC.includes('loadKitAsset("assets/dno-planet.' + x + '", "dno-planet", ".' + x + '"')));
// V7 palette (PR-3 ③): decorative colours are declared once, in the chrome, far from every tone and from LIVE cyan.
const tok = (name) => (chrome.match(new RegExp("--" + name + ":\\s*(#[0-9A-Fa-f]{6})")) || [])[1];
const lab = (hex) => { const c = [1, 3, 5].map((k) => parseInt(hex.slice(k, k + 2), 16) / 255).map((v) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4));
  const X = (c[0] * 0.4124 + c[1] * 0.3576 + c[2] * 0.1805) / 0.95047, Y = c[0] * 0.2126 + c[1] * 0.7152 + c[2] * 0.0722, Z = (c[0] * 0.0193 + c[1] * 0.1192 + c[2] * 0.9505) / 1.08883;
  const f = (t) => (t > 0.008856 ? Math.cbrt(t) : 7.787 * t + 16 / 116); return [116 * f(Y) - 16, 500 * (f(X) - f(Y)), 200 * (f(Y) - f(Z))]; };
const dE = (a, b) => Math.hypot(...lab(a).map((v, k) => v - lab(b)[k]));
const DECOR = ["navy-line", "violet", "violet-2", "ice", "ice-2"], TONES = ["operable", "elevated-risk", "degraded", "unknown", "metal-0", "live"];
check("PAL1 each decorative colour is ΔE > 20 (CIE76) from every tone colour and from LIVE cyan", DECOR.every((d) => tok(d) && TONES.every((t) => tok(t) && dE(tok(d), tok(t)) > 20)),
  DECOR.map((d) => d + " " + Math.min(...TONES.map((t) => (tok(d) && tok(t) ? dE(tok(d), tok(t)) : 0))).toFixed(1)).join(", "));
check("PAL2 no tone or lamp rule uses a decorative colour", ![...(kitCss + HOME).matchAll(/\[data-tone[^{]*\{[^}]*\}|\.ind(?![\w-])[^{]*\{[^}]*\}/g)].some((m) => /--(navy-line|violet|ice)/.test(m[0])));
check("H35 the agent fills the V7 first-screen markers from the same strings", SRC.includes("summary: '<p class=\"summary\" id=\"summary\" data-src=\"api\">reading</p>'") && SRC.includes("observedAt: '<span id=\"obs-at\">not read yet</span>'") && SRC.includes("apiVersion: '<span id=\"api-v\">reading</span>'") && SRC.includes('reading_agreement: homeCardMarker("reading_agreement")'));
const artRef = (x) => "/assets/dno-planet-" + kitHash("assets/dno-planet." + x) + "." + x;
check("K6 the hero names the served artwork files by their content hash (AVIF, WebP, JPEG)", ["avif", "webp", "jpg"].every((x) => HOME.includes('url("' + artRef(x) + '")')), ["avif", "webp", "jpg"].map(artRef).join(" "));
// The subpages in the V7 shell: one width and one surface on every page, the title band's artwork by content hash, notes styled.
// The operator's design lock (30 Dec 2026) gives the homepage its own colour tokens. They live in one rule, .lk, and nowhere else.
const lkRule = (HOME.match(/\n\.lk \{\n[^}]*\}/) || [""])[0], homeOwn = HOME.split(chrome).join("").replace(lkRule, ""), homeOwnTokens = homeOwn.match(/--(?:measure|bg|bg-2|surface|elevated|line)\s*:[^;]*/g) || [];
check("SK1 one width and one surface on every page: the homepage sets the width and the surfaces only through the shared chrome", chrome.length > 1000 && HOME.includes(chrome) && lkRule.includes("--bg: #07080d;") && homeOwnTokens.length === 0, homeOwnTokens.join("; "));
check("SK2 the subpages' title band names the served artwork files by their content hash (AVIF, WebP, JPEG)", ["avif", "webp", "jpg"].every((x) => kitCss.includes('url("' + artRef(x) + '")')), ["avif", "webp", "jpg"].map(artRef).join(" "));
check("SK3 notes are styled on the subpages, not only on the homepage", /(^|[\s,}])\.note\s*\{/m.test(kitCss));
// Sources (S2b): the decision figure states status-rule.mjs's witness rule, and the published text below it is unchanged.
const SOURCES = readFileSync(join(ROOT, "sources.html"), "utf8");
const srcFig = (SOURCES.match(/<figure class="decision"[\s\S]*?<\/figure>/) || [""])[0];
const srcBranch = (b) => (srcFig.match(new RegExp('<div class="branch" data-branch="' + b + '">[\\s\\S]*?</ul>')) || [""])[0];
const modesOf = (h) => [...h.matchAll(/data-mode="([a-z_]+)"/g)].map((m) => m[1]);
const textOf = (h) => h.replace(/<[^>]+>/g, " ").replace(/&amp;/g, "&").replace(/\s+/g, " ");
check("SB1 the Sources figure names the published witness modes, each once, in the rule's order", JSON.stringify(modesOf(srcFig)) === JSON.stringify(MODES), modesOf(srcFig).join(" "));
check("SB2 YES (two seed heights) leads only to seeds_only; NO leads to the three other modes", JSON.stringify(modesOf(srcBranch("yes"))) === JSON.stringify(["seeds_only"]) && JSON.stringify(modesOf(srcBranch("no"))) === JSON.stringify(MODES.slice(1))
  && /two configured public seeds report their own height/.test(textOf(srcFig)), "yes: " + modesOf(srcBranch("yes")).join(" ") + " / no: " + modesOf(srcBranch("no")).join(" "));
check("SB3 the ACTIVE count is never drawn as an input: absent from the figure, and the page says it never enters status", !/ACTIVE/.test(srcFig) && SOURCES.includes("the list's ACTIVE count never enters status."));
const srcFigText = textOf(srcFig), candHours = RULE.candidateMaxAgeMs / 3600000;
const figBands = [...srcFigText.matchAll(/±\s*(\d+)/g)].map((m) => +m[1]);
check("SB4 the figure's numbers are status-rule.mjs's (band, validators read, candidate age)", figBands.length === 2 && figBands.every((b) => b === RULE.bandBlocks) && srcFigText.includes("Up to " + RULE.witnessMax + " validators") && srcFigText.includes("last " + candHours + " hours"),
  "bands " + figBands.join(",") + " vs " + RULE.bandBlocks + ", max " + RULE.witnessMax + ", " + candHours + " h");
const layerRows = [...((SOURCES.match(/<section id="layers">[\s\S]*?<\/section>/) || [""])[0]).matchAll(/<td data-label="Layer">([^<]+)<\/td>[\s\S]*?<td data-label="Enters status">([^<]+)<\/td>/g)].map((m) => m[1] + " = " + m[2]);
const entersRows = [...((SOURCES.match(/<ul class="enters">[\s\S]*?<\/ul>/) || [""])[0]).matchAll(/<li><span>([^<]+)<\/span><b>([^<]+)<\/b><\/li>/g)].map((m) => m[1] + " = " + m[2]);
check("SB5 'What enters status' repeats the Source layers table row for row (six rows since A1)", layerRows.length === 6 && JSON.stringify(entersRows) === JSON.stringify(layerRows), entersRows.join("; "));
const srcArticleAt = SOURCES.indexOf('<div class="wrap doc-grid">'), srcArticle = srcArticleAt < 0 ? "" : SOURCES.slice(srcArticleAt, SOURCES.indexOf("</article>") + "</article>".length);
const srcFlag = srcArticle.split("(peerlist presence flag, ");
check("SB6 the published Sources text (section list and article) is byte for byte the article after D8's one sentence (six fields); the orientation adds nothing inside it; one label changed on 2026-12-30 ('online flag' to 'peerlist presence flag')", srcFlag.length === 2 && createHash("sha256").update(srcFlag.join("(online flag, ")).digest("hex") === "82dee27f4d306bbf18a6a31198b2ccec549b905935fc4f00f1c6840365225002" && !/other six values/.test(srcArticle)
  && ["resolution", "layers", "separation", "endpoints", "dahr", "limits"].every((id) => count(SOURCES, 'id="' + id + '"') === 1));
const idsIn = (h) => new Set([...h.matchAll(/\sid="([^"]+)"/g)].map((m) => m[1]));
const srcIds = idsIn(SOURCES), methIds = idsIn(readFileSync(join(ROOT, "methodology.html"), "utf8")), aboutIds = idsIn(readFileSync(join(ROOT, "about-demos.html"), "utf8"));
const srcLinks = [...SOURCES.matchAll(/href="(\/methodology|\/about-demos)?#([^"]+)"/g)].map((m) => [m[1] || "", m[2]]);
const deadLinks = srcLinks.filter(([pg, id]) => !(pg === "" ? srcIds : pg === "/methodology" ? methIds : aboutIds).has(id)).map(([pg, id]) => pg + "#" + id);
check("SB7 every in-page and cross-page anchor on Sources lands on an id that exists", srcLinks.length >= 10 && deadLinks.length === 0, deadLinks.join(" "));
check("SB8 one h1 on Sources, the page's name; the slogan sits under it", count(SOURCES, "<h1") === 1 && SOURCES.includes("<h1>Sources</h1>\n        <p class=\"doc-tagline\">Follow the evidence.</p>"));
check("SB9 the locked sentence is not in the Sources text: the shared footer carries it once", count(SOURCES, "DNO informs context; it does not advise") === 0 && count(SRC, "DNO informs context; it does not advise, predict, score, certify, or decide action.</p>'") === 1);
const srcOrient = textOf(SOURCES.slice(SOURCES.indexOf('<p class="doc-kicker">'), srcArticleAt)).split(/(?<=[.!?])\s+/).filter(publicLanguageHit);
check("SB10 the new Sources text (title band and orientation) passes the public-language ban", srcArticleAt > 0 && srcOrient.length === 0, srcOrient.join(" | "));
const s2Classes = /\.(branch|branches|outcome|outcomes|fork|enters)\b/;
const kitSelectors = [...kitCss.replace(/\/\*[\s\S]*?\*\//g, "").matchAll(/([^{}]+)\{/g)].map((m) => m[1].trim()).filter((sel) => !sel.startsWith("@")).flatMap((sel) => sel.split(",")).map((sel) => sel.trim());
const unscoped = kitSelectors.filter((sel) => s2Classes.test(sel) && !/^\.(decision|orient)\s/.test(sel));
check("SB11 the Sources figure's styles are scoped under .decision or .orient (the homepage has a .branch figure of its own)", unscoped.length === 0, unscoped.join(" | "));
const ruleBody = (sel) => ([...kitCss.replace(/\/\*[\s\S]*?\*\//g, "").matchAll(/([^{}@]+)\{([^{}]*)\}/g)].find((m) => m[1].split(",").map((x) => x.trim()).includes(sel)) || ["", "", ""])[2];
check("SB12 an outcome reflows at large text sizes: its one column can shrink and a mode name may break", /grid-template-columns:\s*minmax\(0,\s*1fr\)/.test(ruleBody(".decision .outcome")) && /overflow-wrap:\s*anywhere/.test(ruleBody(".decision .outcome code")),
  ruleBody(".decision .outcome").trim() + " | " + ruleBody(".decision .outcome code").trim());
check("SK4 the homepage loads no stylesheet: only the chrome is shared, inline, so no subpage rule can reach it", !/<link[^>]*rel="stylesheet"/.test(BOTH) && !BOTH.includes("<!--dno:head-->") && !/\/assets\/site-[0-9a-f]{8}\.css/.test(BOTH));
const kitRules = [...kitCss.replace(/\/\*[\s\S]*?\*\//g, "").matchAll(/([^{}@]+)\{([^{}]*)\}/g)].map((m) => ({ sel: m[1].split(",").map((x) => x.trim()), body: m[2] }));
const stackTdRules = kitRules.filter((r) => r.sel.includes(".tbl.stack td")), stackLabel = kitRules.filter((r) => r.sel.includes(".tbl.stack td::before"));
check("SK5 on phones a stacked cell keeps its text in one flow beside its label (no grid item per word), and the last row draws one rule", stackTdRules.length >= 2 && stackTdRules.every((r) => !/display\s*:\s*(grid|flex)/.test(r.body))
  && stackLabel.length === 1 && /position\s*:\s*absolute/.test(stackLabel[0].body) && kitRules.some((r) => r.sel.includes(".tbl.stack tr:last-child td") && /border-bottom:\s*0/.test(r.body)),
  stackTdRules.map((r) => r.body.trim()).join(" | "));
// About Demos (S2a): plain words, then the two views, then the words, above the unchanged article.
const ABOUT = readFileSync(join(ROOT, "about-demos.html"), "utf8");
const abArticleAt = ABOUT.indexOf('<div class="wrap doc-grid">'), abArticle = abArticleAt < 0 ? "" : ABOUT.slice(abArticleAt, ABOUT.indexOf("</article>") + "</article>".length);
const abSection = (id) => (ABOUT.match(new RegExp('<section class="orient" id="' + id + '"[\\s\\S]*?</section>')) || [""])[0];
const abPlain = abSection("plain"), abFits = abSection("fits"), abTerms = abSection("terms");
const abNew = ABOUT.slice(ABOUT.indexOf('<p class="doc-kicker">'), abArticleAt), abNewText = textOf(abNew.replace(/<code>[\s\S]*?<\/code>/g, " "));
const abAt = (h) => (h ? ABOUT.indexOf(h) : -1), abFull = ABOUT.indexOf('<div class="wrap orient-full" id="full">');
check("SA1 the order is plain words, where DNO fits, then the words straight after, then the full text, numbered 01 to 04", abAt(abPlain) > 0 && abAt(abPlain) < abAt(abFits) && abAt(abFits) < abAt(abTerms) && abAt(abTerms) < abFull && abFull < abArticleAt
  && ABOUT.slice(abAt(abFits) + abFits.length, abAt(abTerms)).trim() === "" && JSON.stringify([...abNew.matchAll(/<p class="orient-k">(\d\d) \//g)].map((m) => m[1])) === '["01","02","03","04"]');
const ABOUT_IDS = "cannot-see dahr dno-dahr h-cannot h-dahr h-dno-dahr h-health h-inside h-shards h-sources h-two h-val h-what h-words inside lanes-cap lifecycle main node-health phase-1 sd-block sd-cap sd-hashes sd-next sd-order sd-seed sd-set sd-shard shard-demo shards sm-cap sm-meaning sm-moves sources two-mechanisms validator-reads validators what words words-table".split(" ");
const abIdList = [...ABOUT.matchAll(/\sid="([^"]+)"/g)].map((m) => m[1]);
const abFlag = abArticle.split("carry a presence flag (<code>online</code>) and one more status flag for each listed peer. DNO shows the presence flag as");
check("SA2 the published About Demos text is byte for byte the article after D9's three sentences and share-fix B1 (the list's words in the label table, the UNSTAKING caveat) and S2 (dimming by colour) and one label of 2026-12-30 ('online flag' to 'presence flag', with the field's name as code) (nothing else inside it moved); every id it had is still there, once", abFlag.length === 2 && createHash("sha256").update(abFlag.join("carry an online flag and one more status flag for each listed peer. DNO shows the online flag as")).digest("hex") === "98e31dc9a83bc684e5a5112e25694cf114b0205b9f1f33b76c37f0303438f2c6"
  && !/never sees the second one|<dd>Nothing\.<\/dd>|<li>Who is in a shard\.<\/li>/.test(abArticle) && (abArticle.match(/does not use or check/g) || []).length === 3
  && ABOUT_IDS.every((id) => abIdList.filter((x) => x === id).length === 1) && new Set(abIdList).size === abIdList.length, ABOUT_IDS.filter((id) => abIdList.filter((x) => x === id).length !== 1).join(" "));
check("D9 the limits list on /reading no longer says DNO cannot see who is in the shard as an absolute: it names what a node publishes and that DNO does not use or check it", !/<li>Who is in the shard, or who the secretary is\.<\/li>/.test(BOTH) && /beyond what a node publishes about its own\. DNO does not use or check that\./.test(READING));
{ const METH = readFileSync(join(ROOT, "methodology.html"), "utf8"); check("D8 the methodology and sources say six fields, never seven values; incidents and conditions are records beside them", !/\bseven values\b|all seven|the seven values|none of the seven/.test(METH) && (METH.match(/six fields/g) || []).length >= 4 && /incident and condition records beside them/.test(METH) && /other five fields/.test(SOURCES)); }
check("SA3 one h1 on About Demos, the page's name; the slogan sits under it", count(ABOUT, "<h1") === 1 && ABOUT.includes("<h1>About Demos</h1>\n        <p class=\"doc-tagline\">The network, from outside.</p>"));
const monitorS = Number((SRC.match(/const MONITOR_INTERVAL_MS = parseInt\(process\.env\.MONITOR_INTERVAL_MS \|\| "(\d+)"\)/) || [])[1]) / 1000;
const readOn = abArticle.match(/read on (\d{1,2}) ([A-Z][a-z]+) (\d{4})/) || [], readShort = readOn.length ? readOn[1] + " " + readOn[2].slice(0, 3) + " " + readOn[3] : "?";
const healthTable = (abArticle.match(/<section id="node-health"[\s\S]*?<\/table>/) || [""])[0], healthRow = (abTerms.match(/<tr data-term="health">[\s\S]*?<\/tr>/) || [""])[0];
const tableWords = [...healthTable.matchAll(/<td data-label="Status"><code>([a-z]+)<\/code>/g)].map((m) => m[1]), rowWords = [...((healthRow.match(/<td data-label="In Demos">[\s\S]*?<\/td>/) || [""])[0]).matchAll(/<code>([a-z]+)<\/code>/g)].map((m) => m[1]);
const dahrName = (abArticle.match(/DAHR is the ([A-Z][A-Za-z ]+?) \(/) || [])[1];
check("SA4 what the new text repeats is the source's: the 20 s cycle, the docs' reading date, a node's four words, DAHR's name, the docs' phrase",
  monitorS > 0 && abFits.includes("every " + monitorS + " s") && abArticle.includes("every " + monitorS + " s")
  && abFits.includes("read " + readShort) && ABOUT.includes("<span>Read <b>" + readShort + "</b></span>")
  && tableWords.length === 4 && JSON.stringify(rowWords) === JSON.stringify(tableWords)
  && !!dahrName && abPlain.includes("With DAHR, the " + dahrName + ", the node")
  && abPlain.includes("“an interconnectivity layer across chains and web contexts”") && abArticle.includes("as an interconnectivity layer across chains and web contexts")
  && abPlain.includes("stores only those hashes, not the response") && abArticle.includes("stores only hashes of the response"),
  [monitorS, readShort, tableWords.join(","), rowWords.join(","), dahrName].join(" | "));
const abHrefs = [...abNew.matchAll(/href="([^"]+)"/g)].map((m) => m[1]), abArticleHrefs = new Set([...abArticle.matchAll(/href="(https?:[^"]+)"/g)].map((m) => m[1]));
const abDead = abHrefs.filter((h) => h.startsWith("#") ? !abIdList.includes(h.slice(1)) : h.startsWith("/methodology#") ? !methIds.has(h.split("#")[1]) : h.startsWith("http") ? !abArticleHrefs.has(h) : !["/sources", "/methodology"].includes(h));
check("SA5 every link in the new text lands: anchors on ids that exist, and no outside source the article does not already cite", abHrefs.length >= 8 && abDead.length === 0, abDead.join(" "));
check("SA6 the locked sentence is not in the About Demos text: the shared footer carries it once", count(ABOUT, "DNO informs context; it does not advise") === 0);
const abBanned = textOf(abNew).split(/(?<=[.!?])\s+/).filter(publicLanguageHit);
check("SA7 the new About Demos text (title band and orientation) passes the public-language ban", abArticleAt > 0 && abBanned.length === 0, abBanned.join(" | "));
const abProse = textOf(abNew.replace(/<code>[\s\S]*?<\/code>/g, " ").replace(/<a href="https?:[^"]*">[^<]*<\/a>/g, " "));   // a cited page's title is its own, not the page's prose
const abBand = textOf((ABOUT.match(/<header class="doc-head">[\s\S]*?<\/header>/) || [""])[0]), abBandAcr = [...abBand.matchAll(/\b[A-Z][A-Z0-9]+(?:-[A-Z0-9]+)*s?\b/g)].map((m) => m[0]).filter((a) => a !== "DNO");
const abAcr = [...new Set([...abProse.matchAll(/\b[A-Z][A-Z0-9]+(?:-[A-Z0-9]+)*s?\b/g)].map((m) => m[0]))];
check("SA8 the title band names no acronym but DNO; the new prose none but DAHR (named at first use, as the article names it) and SDKs (introduced as developer kits)", abBand.length > 100 && abBandAcr.length === 0 && abAcr.every((a) => ["DNO", "DAHR", "HTTPS", "SDKs"].includes(a))
  && abNewText.indexOf("DAHR") === abNewText.indexOf("DAHR, the " + dahrName) && abNewText.indexOf("SDKs") === abNewText.indexOf("developer kits (SDKs)") + "developer kits (".length, "band: " + abBandAcr.join(" ") + " | prose: " + abAcr.join(" "));
const abOutside = textOf((abFits.match(/<div data-lens="outside">[\s\S]*?<\/div>/) || [""])[0]);
check("SA9 'where DNO fits' names the validators that stand in, not only the three seeds", /three configured public seeds/.test(abOutside) && /When fewer than two seeds give their own height, validators that answer as listed can stand in/.test(abOutside), abOutside);
const abExample = textOf(abPlain);
check("SA10 the DAHR example keeps its limits and does not say who records the hashes (the docs do not)", abExample.includes("It does not show that any application used it, that the content returned was correct, or that a given transaction was included.")
  && !/node (records|stores|writes|posts|signs)/.test(abExample) && abArticle.includes("the pages linked here do not say which party signs and broadcasts it"));
const abStyle = (ABOUT.match(/\/\* About Demos: the orientation above the article \(S2a\)\.[^*]*\*\/([\s\S]*?)<\/style>/) || ["", ""])[1];
const abSel = [...abStyle.matchAll(/([^{}]+)\{/g)].map((m) => m[1].trim()).flatMap((s) => s.split(",")).map((s) => s.trim());
check("SA11 the S2a styles in the page are scoped under .orient", abSel.length >= 5 && abSel.every((s) => /^\.orient\s/.test(s)), abSel.filter((s) => !/^\.orient\s/.test(s)).join(" | "));
// A node's own /info can list its shard and name the secretary (seed read 2026-10-24, A35): the limit is that DNO does not read or check it, not that it cannot be seen.
const abSeeClaims = abNewText.split(/(?<=[.!?])\s+/).filter((x) => /\b(cannot|can't|does not|never|not) (see|sees|seen)\b/i.test(x) && /shard|consensus|secretary|vote/i.test(x));
check("SA12 the new text says DNO does not use or check consensus data (it fetches the /info that carries it), never that it cannot see it", abSeeClaims.length === 0 && (abNewText.match(/does not use or check it/g) || []).length === 2 && !/neither reads nor checks/.test(abNewText), abSeeClaims.join(" | "));

// ---- S2c: the Methodology page opens with the six fields, who decides a round, and what stays outside ----------------
const METHP = readFileSync(join(ROOT, "methodology.html"), "utf8");
const meArticleAt = METHP.indexOf('<div class="wrap doc-grid">'), meArticle = meArticleAt < 0 ? "" : METHP.slice(meArticleAt, METHP.indexOf("</article>") + "</article>".length);
const meOrient = meArticleAt < 0 ? "" : METHP.slice(METHP.indexOf("<main"), meArticleAt);
const meText = (h) => h.replace(/<[^>]+>/g, " ").replace(/&amp;/g, "&").replace(/\s+/g, " ");
check("SC1 one h1 on Methodology, the page's name, with the kicker and tagline; 'How the Oracle works' names the full text", count(METHP, "<h1") === 1 && METHP.includes("<h1>Methodology</h1>") && /<p class="doc-kicker">Method<\/p>/.test(METHP) && /04 \/ How the Oracle works, in full/.test(meOrient));
check("SC2 the orientation (fields, who-decides, outside, full) sits above the article, each id once", ["fields", "who-decides", "outside", "full"].every((id) => count(meOrient, 'id="' + id + '"') === 1 && count(METHP, 'id="' + id + '"') === 1) && meOrient.indexOf('id="fields"') < meOrient.indexOf('id="who-decides"') && meOrient.indexOf('id="who-decides"') < meOrient.indexOf('id="outside"') && meOrient.indexOf('id="outside"') < meOrient.indexOf('id="full"'));
{ const PAGES = ["homepage.html", "reading.html", "methodology.html", "sources.html", "about-demos.html", "agent-guide.html", "criteria.html", "commerce.html", "commerce-methodology.html"];
  const held = PAGES.filter((f) => /\((date of deploy|date|TBD|TODO)[^)]*\)|\bTODO\b|\bTBD\b/.test(readFileSync(join(ROOT, f), "utf8")));
  check("PH1 no served page carries an unfilled placeholder: '(date of deploy)', '(date …)', TODO or TBD", held.length === 0, held.join(", ")); }
const meAdded = meArticle.match(/<p><b>(Network, stand-ins without an agreed list, organizations — 2026-12-30\.|Which network an answer is about\.)<\/b>[^\n]*<\/p>\n/g) || [];
check("SC3 the published Methodology text (section list and article) is byte for byte the article after the 2026-10-25 changelog entries, D5, D3 and the IP-addresses-targeted entry (dated 2026-10-26) and paragraph, and share-fix S4 (normal shown as advancing) and S2 (the parameters table takes keyboard focus), and the fleet view (the removed /dashboard no longer named; the internal fleet page is described, not named by route): the orientation adds nothing inside it; every section id once. Two paragraphs were added on 2026-12-30 (the changelog entry, and which network an answer is about): without them the text is that article", meAdded.length === 2 && createHash("sha256").update(meAdded.reduce((t, p) => t.replace(p, ""), meArticle)).digest("hex") === "cb22b69d52d78f030c10797f0d013edb058ed3116823ac8e09cea90bc7ec6acc"
  && ["what-the-oracle-is", "what-it-measures", "how-it-works", "validators", "witnesses", "block-identity", "clocks", "known-limitations", "methodology-changelog"].every((id) => count(METHP, 'id="' + id + '"') === 1));
{ const AG = readFileSync(join(ROOT, "agent-guide.html"), "utf8");
  check("D5 the locked sentence is not in the Methodology or Agent Guide text either: the shared footer carries it on every page; the sentences around it stay",
    count(METHP, "DNO informs context; it does not advise") === 0 && count(AG, "DNO informs context; it does not advise") === 0
    && AG.includes("<p>These fields describe how complete this observation is.</p>") && AG.includes('<div class="aside">This API describes state. It does not suggest actions.<br>The Oracle publishes its core assessment. Your agent interprets it.</div>')
    && METHP.includes("The locked sentence in the footer of every page is no longer repeated at the end of the limitations.")); }
{ const beta = [["homepage.html", HOME], ["reading.html", READING], ["methodology.html", METHP], ["src/agent.mjs", AGENTSRC]].map(([n, t]) => [n, count(t, "Demos beta")]);
  const NEW = "a census of the public Demos testnet";
  check("D3 'Demos beta' is gone from every page and from the /catalog notes: each place says 'the public Demos testnet', the name the site gives the network elsewhere; only the changelog quotes the old words",
    count(READING, NEW) === 2 && count(METHP, "not " + NEW + ", and not a promise of monitoring.") === 1 && count(AGENTSRC, "Not " + NEW + ".") === 2
    && beta.every(([n, c]) => c === (n === "methodology.html" ? 1 : 0)) && /Peer-listed identities are said not to be a census of the public Demos testnet, the name this site gives the network everywhere else, where the page said "Demos beta"\. No rule changed\.<\/p>/.test(METHP), JSON.stringify(beta)); }
const FIELDS = ["status", "trend", "risk", "data_quality", "confidence", "agreement"];
const fieldRows = [...meOrient.matchAll(/<li data-field="([a-z_]+)"><code>([a-z_]+)<\/code><span>([^<]+)<\/span><a href="#([^"]+)">the rule<\/a><\/li>/g)];
check("SC4 the six fields, in the schema's order, each naming itself once and linking to its own rule in the article", fieldRows.length === 6 && JSON.stringify(fieldRows.map((m) => m[1])) === JSON.stringify(FIELDS) && fieldRows.every((m) => m[1] === m[2] && m[4] === "what-it-measures-" + m[1].replace("_", "-") && count(meArticle, 'id="' + m[4] + '"') === 1), fieldRows.map((m) => m[1]).join(" "));
const meArtText = meText(meArticle);
const fieldSentences = fieldRows.map((m) => m[3].replace(/\s+/g, " ").trim());
const notBound = fieldSentences.filter((t) => !t.split(/(?<=[.])\s+/).every((sent) => sent.length < 12 || meArtText.includes(sent.replace(/\.$/, ""))));
check("SC5 every sentence in the fields list is the article's own (no new definition on the orientation)", notBound.length === 0, notBound.join(" | "));
check("SC5b the records are named beside the six with the article's own sentence, never as a seventh field", /Beside the six: the incident and condition records\. Condition records follow status, so they do not feed it\./.test(meOrient) && meArtText.includes("Condition records follow status, so they do not feed it") && !/seventh|seven values/.test(meOrient));
const modeRows = [...meOrient.matchAll(/<li data-mode="([a-z_]+)">/g)].map((m) => m[1]);
check("SC6 the modes list names status-rule.mjs's modes, each once, in the rule's order", JSON.stringify(modeRows) === JSON.stringify(MODES), modeRows.join(" "));
const modesText = meText((meOrient.match(/<ul class="enters modes">[\s\S]*?<\/ul>/) || [""])[0]);
check("SC7 the modes' numbers are the rule's (±band twice, the 300 s age), and the witness rule, the drawn decision and the clocks are linked", [...modesText.matchAll(/±\s*(\d+)/g)].every((m) => +m[1] === RULE.bandBlocks) && count(modesText, "±") === 2 && /300 s/.test(modesText) && /href="#witnesses"/.test(meOrient) && /href="\/sources#path"/.test(meOrient) && count(SOURCES, 'id="path"') === 1 && /href="#clocks"/.test(meOrient) && count(METHP, 'id="clocks"') === 1);
check("SC8 'outside the reading' links each item to its rule, and every target exists once in the article", ["#block-identity", "#validators", "#public-vs-reference-separation", "#what-it-measures-incidents"].every((h) => meOrient.includes('href="' + h + '"') && count(meArticle, 'id="' + h.slice(1) + '"') === 1));
check("SC9 the version line is kept, once, with the full text", count(METHP, "Methodology v1.2 · 2026-10-05 · aligned with") === 1 && meOrient.includes("not aspirational, not approximate"));
check("SC10 no banned public language and no verdict words in the orientation", !publicLanguageHit(meText(meOrient)) && !/\b(healthy|health score|verified|certif|same chain|majority)\b/i.test(meText(meOrient)));
check("SC11 the page CSS is scoped to the orientation (.orient .fields), no bare selectors", [...METHP.matchAll(/^\s*\.[a-z][^{]*\{/gm)].every((m) => /^\s*\.orient[ #.]/.test(m[0])) && /\.orient \.fields \{/.test(METHP));


// ---- FR-REPRO: the agent guide tells a reader how to repeat the block-identity method ------------------------------------
const GUIDE = readFileSync(join(ROOT, "agent-guide.html"), "utf8");
const frSec = (GUIDE.match(/<section id="repeat-the-method">[\s\S]*?<\/section>/) || [""])[0];
const frText = frSec.replace(/<[^>]+>/g, " ").replace(/&amp;/g, "&").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/\s+/g, " ");
check("FR1 the agent guide has 'Repeat the Method', once, listed in its contents, after Combining Endpoints", frSec.length > 0 && count(GUIDE, 'id="repeat-the-method"') === 1 && /<li><a href="#repeat-the-method">Repeat the Method<\/a><\/li>/.test(GUIDE) && GUIDE.indexOf('id="combining-endpoints"') < GUIDE.indexOf('id="repeat-the-method"') && GUIDE.indexOf('id="repeat-the-method"') < GUIDE.indexOf('id="commerce-api-layer-2"'));
check("FR2 five steps, in order: own height and hash · the block at that height · another seed · network identity · what DNO publishes", ["1. A seed's own height and block hash.", "2. The block at that height, from the same seed.", "3. The same height on another seed.", "4. Network identity.", "5. What DNO publishes about the same comparison."].map((t) => frText.indexOf(t)).every((i, k, a) => i >= 0 && (k === 0 || i > a[k - 1])));
const frCurls = [...frSec.matchAll(/curl [^\n]*/g)].map((m) => m[0]);
check("FR3 every request in the recipe is read-only with a timeout, and the calls are the ones DNO's method names", frCurls.length >= 4 && frCurls.every((c) => /--max-time \d/.test(c) && !/-L\b|--location/.test(c)) && ["getBlockByNumber", "getGenesisDataHash", "getNetworkInfo"].every((m) => new RegExp("\\b" + m + "\\b").test(frSec)) && /"method":"nodeCall","params":\[\{"type":"nodeCall","message":/.test(frSec));
const frSeedUrls = [...AGENTSRC.matchAll(/url: "(http:\/\/[a-z0-9.\-]+:\d+)"/g)].map((m) => m[1]);
const frUrls = [...frSec.matchAll(/http:\/\/[a-z0-9.\-]+:\d+/g)].map((m) => m[0]);
check("FR4 the seed URLs in the recipe are configured public seeds (the ones Sources publishes), no other host", frUrls.length >= 2 && frUrls.every((u) => frSeedUrls.includes(u)), frUrls.filter((u) => !frSeedUrls.includes(u)).join(" "));
check("FR5 the five states are named as /health publishes them, and the rule is linked", ["same_block", "different_block", "mixed", "no_shared_height", "insufficient"].every((st) => frSec.includes("<code>" + st + "</code>")) && /href="\/methodology#block-identity"/.test(frSec) && count(METHP, 'id="block-identity"') === 1);
check("FR6 the limits are stated: repeating ≠ reproducing an earlier round; one organization; not corroboration, finality, or participation; a missing comparison is not a disagreement", /does not reproduce an earlier DNO round/.test(frText) && /one organization/.test(frText) && /not independent corroboration/.test(frText) && /does not show that a block is final/.test(frText) && /not a disagreement/.test(frText));
check("FR7 full values decide equality; a prefix only recognises", /Compare the full 64-character values; a prefix is for recognising a hash, not for deciding equality\./.test(frText));
check("FR8 no banned public language or verdict words in the recipe", !publicLanguageHit(frText) && !/\b(healthy|verified|certif|synced|majority|canonical)\b/i.test(frText));
check("FR9 the Methodology orientation links the recipe", /href="\/agent#repeat-the-method">repeat it yourself<\/a>/.test(METHP));


// ---- FR-REF-503 and FR-COM-NOJS: an unavailable state is said, never a 200 that reads empty or a page that keeps waiting --
{
  const refBranch = (AGENTSRC.match(/reqPath === "\/reference"\) \{\s*([\s\S]*?)\n      function esc\(/) || ["", ""])[1];
  check("REF1 /reference without the store answers 503 in the site's shell (head, header, footer), says the tables are unavailable and that this says nothing about the network — never 200 'No data'",
    /res\.writeHead\(503,/.test(refBranch) && /siteHead\("\/reference"\)/.test(refBranch) && /siteHeader\("reference"\)/.test(refBranch) && /siteFooter\("reference"\)/.test(refBranch) && /says nothing about the network/.test(refBranch) && !/No data/.test(refBranch) && !/writeHead\(200/.test(refBranch), refBranch.slice(0, 160));
  const COM = readFileSync(join(ROOT, "commerce.html"), "utf8");
  const comScript = (COM.match(/<script>([\s\S]*?)<\/script>/) || ["", ""])[1];
  check("COM1 without JavaScript the Commerce page says where the same observations are (a <noscript> note linking /commerce/observations)", /<noscript><p class="note" id="com-noscript">[^<]*<a href="\/commerce\/observations">\/commerce\/observations<\/a>/.test(COM));
  const catchBody = (comScript.match(/\} catch\(e\) \{([\s\S]*?)\n  \}\n\}\)\(\);/) || ["", ""])[1];
  check("COM2 when the observations cannot be read, every placeholder gets a state (the four cards and the table), none keeps 'Loading'",
    ["obs-state", "obs-dq", "obs-conf", "obs-count"].every((id) => catchBody.includes("'" + id + "'")) && /classList\.remove\('loading'\)/.test(catchBody) && /setTableNote\(/.test(catchBody), catchBody.slice(0, 200));
  check("COM3 with no authority observed the table says so instead of keeping its placeholder row (and says when the runner's file could not be read)", /if \(!d\.authorities \|\| d\.authorities\.length === 0\) setTableNote\(d\.error \? 'The probe runner\\'s results could not be read; the values above are the fallback\.' : 'No authority was observed in the last probe cycle\.'\);/.test(comScript));
  check("COM5 before the script runs (or without it) the placeholders say 'not read yet', never 'Loading' or 'reading' that would wait for ever", !/>Loading\.\.\.<|>reading</.test(COM) && (COM.match(/>not read yet</g) || []).length === 4 && />Not read yet\.</.test(COM));
  check("COM4 setTableNote writes text, not markup (textContent), and replaces the placeholder row", /function setTableNote\(text\) \{[\s\S]*?td\.textContent = text;[\s\S]*?replaceChildren\(tr\);\s*\}/.test(comScript) && !/innerHTML/.test(comScript));
}

// ---- S3: the two Commerce pages take the shared layout, and every word about a probe is the probe runner's own -----------
// The probe runner (src/commerce-probes.mjs) and the agent's public builder are the oracle: each check reads the value from
// the code and looks for the page's sentence about it, so a changed threshold, state or field fails here until the page says it.
{
  const COMP = readFileSync(join(ROOT, "commerce.html"), "utf8");
  const CMETH = readFileSync(join(ROOT, "commerce-methodology.html"), "utf8");
  const PROBES = readFileSync(join(ROOT, "src", "commerce-probes.mjs"), "utf8");
  const pubBuilder = (AGENTSRC.match(/function buildPublicCommerceObservation\(\) \{([\s\S]*?)\n\}\n/) || ["", ""])[1];
  const sec = (html, id) => (html.match(new RegExp('<section[^>]* id="' + id + '"[\\s\\S]*?</section>')) || [""])[0];
  const head = (html) => html.slice(html.indexOf('<header class="doc-head">'), html.indexOf("</header>", html.indexOf('<header class="doc-head">')));
  const one = (h, re) => (h.match(re) || []).length === 1;
  const headOk = (h, kicker) => one(h, /<p class="doc-kicker">/g) && h.includes('<p class="doc-kicker">' + kicker + "</p>") && one(h, /<h1>/g) && one(h, /<p class="doc-lede">/g) && /<div class="doc-facts">[\s\S]*<span>Layer <b>2<\/b> · separate from the reading<\/span>/.test(h);
  check("S3-1 Commerce: the shared title band — kicker 'Layer 2 · Commerce observation', one h1, one lede, facts beside the title saying Layer 2 is separate from the reading", headOk(head(COMP), "Layer 2 · Commerce observation"));
  check("S3-2 Commerce methodology: the shared title band — kicker 'Layer 2 · Method', one h1, one lede, the same facts line; contents beside the article", headOk(head(CMETH), "Layer 2 · Method") && /<div class="wrap doc-grid">\s*<details class="toc" open>/.test(CMETH) && /<article class="prose">/.test(CMETH));
  const comStyle = (COMP.match(/<style>([\s\S]*?)<\/style>/) || ["", ""])[1];
  const comSelectors = comStyle.replace(/\/\*[\s\S]*?\*\//g, "").split("}").map((r) => r.split("{")[0].trim()).filter((sel) => sel && !/^@media/.test(sel));
  check("S3-3 no inline style on either page; the methodology page has no page style; the Commerce page's own rules all sit under .orient", !/ style="/.test(COMP) && !/ style="/.test(CMETH) && !/<style>/.test(CMETH) && comSelectors.length > 0 && comSelectors.every((sel) => sel.split(",").every((x) => /^\.orient\b/.test(x.trim()))), comSelectors.filter((sel) => !/^\.orient\b/.test(sel)).join(" | "));
  const comScript = (COMP.match(/<script>([\s\S]*?)<\/script>/) || ["", ""])[1];
  check("S3-4 no colour carries a state: no hex or rgb colour on either page, no style or class set by the script, and the state is printed as the API's own lowercase word", !/#[0-9a-fA-F]{3,8}\b|rgba?\(/.test(COMP + CMETH) && !/\.style\.|className\s*=|classList\.add|toUpperCase/.test(comScript) && /String\(a\.reachability \|\| 'unknown'\)/.test(comScript));
  const ths = [...(COMP.match(/<thead>[\s\S]*?<\/thead>/) || [""])[0].matchAll(/<th>([^<]+)<\/th>/g)].map((m) => m[1]);
  const labels = (comScript.match(/td\.setAttribute\('data-label', \[([^\]]+)\]\[i\]\)/) || ["", ""])[1].split(",").map((x) => x.trim().replace(/^'|'$/g, ""));
  check("S3-5 the authority table stacks on a phone: class 'tbl stack', and each cell's label is its column header, in order", /<table class="tbl stack authority-table">/.test(COMP) && ths.length === 5 && JSON.stringify(ths) === JSON.stringify(labels), JSON.stringify(labels));
  const apiDisclaimer = (pubBuilder.match(/disclaimer: "([^"]+)"/) || ["", ""])[1];
  check("S3-6 the API's disclaimer, word for word, on both pages; on Commerce with the Layer 1 boundary and a link to /organism", apiDisclaimer.length > 100
    && /<p class="orient-key" id="com-disclaimer">/.test(COMP) && COMP.includes(apiDisclaimer + " Commerce observation is Layer 2 — it does not influence Layer 1 core network assessment (<a href=\"/organism\">/organism</a>).</p>")
    && /<p class="note" id="com-disclaimer">/.test(CMETH) && CMETH.includes(apiDisclaimer + " Commerce observation does not influence core network assessment."));
  check("S3-7 Layer 2's data quality and confidence are labelled Layer 2 and said not to be the reading's, on both pages",
    COMP.includes('<span class="k">Data quality (Layer 2)</span>') && COMP.includes('<span class="k">Confidence (Layer 2)</span>') && COMP.includes("Data quality and confidence here are Layer 2's, computed from the probes; they are not the reading's.")
    && /<h2>Data quality and confidence \(Layer 2\)<\/h2>/.test(CMETH) && CMETH.includes("They are computed from the probes alone and never enter the reading."));
  // Every reachability value the runner can return has a row, and the runner's thresholds are the page's.
  const reach = sec(CMETH, "reachability");
  const runnerStates = [...new Set([...PROBES.matchAll(/reachability: '([a-z_]+)'/g)].map((m) => m[1]))].sort();
  const rowStates = [...reach.matchAll(/<tr><td><code>([a-z_]+)<\/code><\/td>/g)].map((m) => m[1]).sort();
  check("S3-8 every reachability value the probe runner returns has one row on the methodology page, and no other row", runnerStates.length >= 5 && JSON.stringify(runnerStates) === JSON.stringify(rowStates), "runner " + runnerStates.join(",") + " · page " + rowStates.join(","));
  const row = (h, st) => (h.match(new RegExp("<tr><td><code>" + st + "</code></td><td>([\\s\\S]*?)</td></tr>")) || ["", ""])[1];
  const r401 = /if \(response\.status === 401 \|\| response\.status === 403\) \{\s*return \{\s*reachability: 'unavailable'/.test(PROBES);
  const r429 = /if \(response\.status === 429\) \{\s*return \{\s*reachability: 'degraded'/.test(PROBES);
  const r5xx = /if \(response\.status >= 500\) \{\s*return \{\s*reachability: 'unavailable'/.test(PROBES);
  const nonJsonPasses = /catch \{\s*\/\/ Non-JSON response — still reachable\s*\}/.test(PROBES) && /config\.validate && body !== null && !config\.validate\(body\)/.test(PROBES);
  check("S3-9 the rows say what the runner does: 429 and an unexpected status are degraded; 401/403, 5xx and a timeout are unavailable; a 404 or named 4xx can be the expected answer; a body that is not JSON is not checked; no row calls a slow answer degraded",
    r401 && r429 && r5xx && nonJsonPasses && /HTTP 429/.test(row(reach, "degraded")) && /unexpected status code/.test(row(reach, "degraded")) && !/slow/i.test(row(reach, "degraded"))
    && /HTTP 401 or 403/.test(row(reach, "unavailable")) && /server error \(5xx\)/.test(row(reach, "unavailable")) && /within the timeout/.test(row(reach, "unavailable"))
    && /a 404 or a named 4xx is the expected answer/.test(row(reach, "healthy")) && /A body that is not JSON is not checked\./.test(row(reach, "healthy")));
  const timeoutS = Number((PROBES.match(/const PROBE_TIMEOUT_MS = (\d+);/) || ["", "0"])[1]) / 1000;
  const cycleMin = Number((PROBES.match(/const CYCLE_INTERVAL_MS = (\d+) \* 60 \* 1000;/) || ["", "0"])[1]);
  const jitterS = Number((PROBES.match(/const JITTER_MS = (\d+) \* 1000;/) || ["", "0"])[1]);
  const budgetS = Number((PROBES.match(/const CYCLE_BUDGET_MS = (\d+) \* 1000;/) || ["", "0"])[1]);
  check("S3-10 the timings are the runner's: a probe allows " + timeoutS + " s; a cycle about every " + cycleMin + " min (±" + jitterS + " s), " + budgetS + " s in all, a probe not reached left out",
    timeoutS === 5 && reach.includes("A probe allows " + timeoutS + " seconds.") && sec(CMETH, "observes").includes("about every " + cycleMin + " minutes (±" + jitterS + " s)") && sec(CMETH, "observes").includes("A cycle allows " + budgetS + " seconds in total; a probe not reached in that time is left out of that cycle's results.")
    && head(COMP).includes("Probed every <b>" + cycleMin + " min</b>") && head(CMETH).includes("every <b>" + cycleMin + " min</b>"));
  const lat = (PROBES.match(/function classifyLatency\(ms\) \{([\s\S]*?)\n\}/) || ["", ""])[1];
  const latMs = [...lat.matchAll(/if \(ms < (\d+)\) return '(\w+)';/g)].map((m) => [Number(m[1]), m[2]]);
  const sFmt = (ms) => (ms / 1000).toString() + " s";
  check("S3-11 the latency classes are the runner's, and the page says /commerce/observations does not publish them (it does not)",
    latMs.length === 3 && latMs.every(([ms, cls]) => reach.includes("<code>" + cls + "</code> under " + sFmt(ms))) && !/latency/.test(pubBuilder) && reach.includes("The latency class does not change the state, and /commerce/observations does not publish it."), JSON.stringify(latMs));
  check("S3-12 unsupported authorities: the runner marks them not configured, the public builder leaves them out, and the page says they are not probed, not counted, not listed",
    /reachability: 'unsupported',[\s\S]{0,160}configured: false/.test(PROBES) && /\.filter\(function\(a\) \{ return a\.configured; \}\)/.test(pubBuilder) && /not probed, not counted, and not listed in <a href="\/commerce\/observations">\/commerce\/observations<\/a>/.test(row(reach, "unsupported")));
  // The overall rule and Layer 2's data quality and confidence, from deriveOverall.
  const derive = (PROBES.match(/function deriveOverall\(authorityResults\) \{([\s\S]*?)\n\}/) || ["", ""])[1];
  const pct = (re) => Math.round(Number((derive.match(re) || ["", "NaN"])[1]) * 100);
  const hPct = pct(/if \(healthy \/ total >= ([\d.]+)\)/), dPct = pct(/\} else if \(okPct >= ([\d.]+)\) \{\s*state = 'degraded'/), pPct = pct(/\} else if \(okPct >= ([\d.]+)\) \{\s*state = 'partial'/);
  const qS = pct(/if \(okPct >= ([\d.]+)\) data_quality = 'sufficient'/), qP = pct(/else if \(okPct >= ([\d.]+)\) data_quality = 'partial'/);
  const overall = sec(CMETH, "overall"), quality = sec(CMETH, "quality");
  check("S3-13 the overall rule is the runner's (" + [hPct, dPct, pPct].join("/") + "%): healthy counts healthy probes only, the rest count 'answered' = healthy or degraded; unknown when none is active",
    hPct === 90 && dPct === 70 && pPct === 40 && /const okCount = healthy \+ degraded;/.test(derive) && /if \(total === 0\) return \{ state: 'unknown'/.test(derive)
    && overall.includes("\"Answered\" means <code>healthy</code> or <code>degraded</code>.") && row(overall, "healthy").includes(hPct + "% or more of the active probes are <code>healthy</code>")
    && row(overall, "degraded").includes(dPct + "% or more answered") && row(overall, "partial").includes(pPct + "% or more answered") && row(overall, "unavailable").includes("Under " + pPct + "% answered") && /No active probe is configured/.test(row(overall, "unknown")));
  check("S3-14 Layer 2's data quality and confidence rules are the runner's (" + qS + "/" + qP + "%; uncertain = some healthy and some unavailable in one cycle)",
    qS === 70 && qP === 40 && /const confidence = \(unavailable > 0 && healthy > 0\) \? 'uncertain' : 'clear';/.test(derive)
    && quality.includes("<code>sufficient</code> when " + qS + "% or more of the active probes answered; <code>partial</code> from " + qP + "%") && quality.includes("some probes are <code>healthy</code> and some <code>unavailable</code>"));
  // Freshness (F1, decided `last_healthy`): the runner measures the window from the endpoint's last healthy answer. The pages
  // say that, and that it is not the age of the authority's data; the runtime behaviour is src/commerce-freshness.test.mjs.
  // If the runner measures from anything else, this check fails until the words change with it.
  const fromHealthy = /evaluateFreshness\(authorityId, last_healthy_at\)/.test(PROBES) && !/evaluateFreshness\(authorityId, now\)/.test(PROBES);
  const freshStates = [...new Set([...PROBES.matchAll(/return '(fresh|stale|unknown|not_applicable)'|\? 'fresh' : 'stale'|: 'unknown';/g)].map((m) => m[0]))];
  const fresh = sec(CMETH, "freshness");
  check("S3-15 freshness: a row for each value the runner returns; measured from the endpoint's last healthy answer, and both pages say so and that it is not the age of the authority's data; the old 'known limitation' is gone",
    ["fresh", "stale", "unknown", "not_applicable"].every((st) => row(fresh, st).length > 0) && freshStates.length >= 3 && fromHealthy
    && row(fresh, "fresh") === "The endpoint's last <code>healthy</code> answer is within the authority's update window."
    && row(fresh, "stale") === "The endpoint has not answered <code>healthy</code> within the authority's update window."
    && row(fresh, "unknown") === "The authority was not probed, or has not answered <code>healthy</code> since the probe runner last started."
    && fresh.includes('<p id="freshness-scope">Freshness is about the Oracle\'s own answers from the endpoint, not the age of the authority\'s data')
    && COMP.includes('<p class="orient-more" id="freshness-note">Freshness says whether the endpoint has answered <code>healthy</code> within the authority\'s update window; it is not the age of the authority\'s data. The State column says what the last probe found. <a href="/commerce/methodology#freshness">How freshness is read</a>.</p>')
    && !/freshness-limit|Known limitation/.test(COMP + CMETH));
  // Where an authority's data is read through another service, the page says so.
  check("S3-16 the endpoints the runner probes through another service are named (the ECB's rates via Frankfurter, the DNS check via Cloudflare's resolver), and the one testnet endpoint (Base Sepolia) is not called production",
    (!/api\.frankfurter\.dev/.test(PROBES) || sec(CMETH, "observes").includes("the ECB's reference rates are read through Frankfurter")) && (!/cloudflare-dns\.com/.test(PROBES) || sec(CMETH, "observes").includes("Cloudflare's public DNS resolver"))
    && sec(CMETH, "observes").includes("the state says whether that service answered, not the authority") && !/does not require special access/.test(CMETH)
    && (!/env_required: 'BASE_SEPOLIA_RPC'/.test(PROBES) || (sec(CMETH, "testnet").includes("reads a contract on Base Sepolia, a public testnet") && !/probed by the Oracle are production public APIs/.test(CMETH.replace("Most authority endpoints probed", "")))));
  const words = textOf(COMP.replace(/<script>[\s\S]*?<\/script>/, "") + CMETH).split(/(?<=[.!?])\s+/).filter(publicLanguageHit);
  check("S3-17 no banned public language on either page outside the disclaimer the shared list allows", words.length === 0, words.join(" | "));
}

// ---- S4: the server-built pages (/docs, /timeline, /reference) take the shared title band; markup only ------------------
{
  const docsSrc = (AGENTSRC.match(/var DOCS_HTML = ([\s\S]*?)\n'<\/article><\/div><\/main><!--dno:footer--><\/body><\/html>';/) || ["", ""])[1];
  const docsHead = docsSrc.slice(docsSrc.indexOf('<header class="doc-head">'), docsSrc.indexOf("</header>"));
  check("S4-1 /docs: kicker 'Read-only API', one h1, one lede; version, API version, wallet and the contract link in a facts box beside the title; the publication sentence kept, the wallet line not repeated",
    docsHead.includes('<p class="doc-kicker">Read-only API</p><h1>API</h1>') && count(docsHead, "<h1>") === 1 && count(docsHead, 'class="doc-lede"') === 1
    && docsHead.includes(`<div class="doc-facts"><span>Agent <b>v' + AGENT_VERSION + '</b> · API <b>' + API_VERSION + '</b></span><span>Oracle wallet <code>__AGENT_WALLET__</code></span><span>Contract <a href="/organism/schema">/organism/schema</a></span></div>`)
    && docsHead.includes("'<div class=\"doc-intro\"><p>' + (SUPERCOLONY_ENABLED ? 'On-chain publication of DNO\\'s own posts is enabled' : 'On-chain publication of DNO\\'s own posts is currently disabled') + '; the public reading is never posted. Observation continues independently, and that says nothing by itself about the Demos network.</p></div>'")
    && count(docsSrc, "__AGENT_WALLET__") === 1 && !/Oracle wallet: /.test(docsSrc));
  const tlSrc = (AGENTSRC.match(/function renderTimelinePage\(\) \{([\s\S]*?)\n\}\n/) || ["", ""])[1];
  check("S4-2 /timeline: kicker 'Records and releases' (it carries incidents, condition records and releases), one h1; no inline style",
    tlSrc.includes('<header class="doc-head"><div class="wrap"><div><p class="doc-kicker">Records and releases</p><h1>Observation timeline</h1>') && !/ style="/.test(tlSrc) && /<div class="wrap tl-wrap">/.test(tlSrc) && /\.tl-wrap\{padding-block:40px 72px\}/.test(tlSrc));
  check("S4-3 /timeline: a condition record's dot carries no severity colour — its tag says 'condition record', not the severity, so no colour may say it either; an incident's dot keeps the colour its tag names",
    tlSrc.includes(`items += '<div class="tl-item' + (isCond ? '' : ' sev-' + sev)`)
    && tlSrc.includes(`<div class="tl-date">' + day + '</div><div class="tl-body"><span class="tl-tag">' + (isCond ? "condition record" : sev) + '</span>`)
    && !/class="tl-item sev-' \+ sev/.test(tlSrc));
  const anchorFn = (AGENTSRC.match(/function timelineRecordAnchor\(id\) \{[^\n]*\}/) || [""])[0];
  const anchor = anchorFn ? new Function(anchorFn + "\nreturn timelineRecordAnchor;")() : () => undefined;
  {
    // The shipped renderer on synthetic rows: open records first and never folded, months folded but complete, and a failed
    // read never shown as zero open records.
    const row = (id, started, resolved) => ({ id, status: resolved ? "resolved" : "active", severity: "info", started_at: started, resolved_at: resolved, duration_seconds: 3600, description: "Synthetic record.", affected_nodes: '["PUBLIC_NETWORK_VISIBILITY"]' });
    const escSrc = AGENTSRC.slice(AGENTSRC.indexOf("function escapeHtmlTL("), AGENTSRC.indexOf("function isFleetIncident_24h("));
    const render = (rows) => new Function("sharedDb", "INCIDENT_RECONCILIATION_START_AT", "isFleetIncident_24h", "isPublicConditionMarker", "TIMELINE_RELEASE_EVENTS", "TIMELINE_STORE_DATED_RELEASES", "apiFirstStarts", "incidentNote", "log", "siteHead", "siteHeader", "siteFooter",
      escSrc + "\nreturn renderTimelinePage();")({ query: () => ({ all: () => { if (!rows) throw new Error("synthetic"); return rows; } }) }, "", () => false, () => true, [{ date: "2026-09-02", type: "release", text: "Synthetic release." }], [], {}, () => null, () => {}, () => "", () => "", () => "");
    const mixed = render([row("INC-9", "2026-08-01T00:00:00Z", null), row("INC-8", "2026-10-02T00:00:00Z", "2026-10-02T01:00:00Z"), row("INC-7", "2026-09-05T00:00:00Z", "2026-09-05T01:00:00Z")]);
    const openPart = mixed.slice(mixed.indexOf('id="tl-open-h"'), mixed.indexOf('id="tl-hist-h"')), failed = render(null), none = render([row("INC-8", "2026-10-02T00:00:00Z", "2026-10-02T01:00:00Z")]);
    const twoOpen = render([row("INC-9", "2026-08-01T00:00:00Z", null), row("INC-10", "2026-08-02T00:00:00Z", null)]);
    check("S4-3b /timeline keeps open records visible and closed records once in their months; zero, singular and plural counts are scoped to this page's history",
      mixed.includes('<p class="tl-open">1 record is reported open in this page’s history.</p>') && openPart.includes('id="record-INC-9"') && !openPart.includes("<details") && ["9", "8", "7"].every((n) => count(mixed, 'id="record-INC-' + n + '"') === 1)
      && count(mixed, '<details class="tl-month"') === 2 && count(mixed, '<details class="tl-month" open>') === 1 && /September 2026<\/span><span class="tl-count">1 record · 1 release or method change</.test(mixed)
      && none.includes('No open records in this page’s history.') && !none.includes('id="tl-open-h"')
      && twoOpen.includes('<p class="tl-open">2 records are reported open in this page’s history.</p>'));
    check("S4-3c a failed record read is said as a failure, never as zero open records", /The records could not be read just now\. This says nothing about the network\./.test(failed) && !/No (?:records are open|open records)|0 (?:records|open)/.test(failed));
    const narrative = '<p class="doc-lede">DNO records its observations and changes to its reading. Record dates do not establish when a network problem began or ended.</p>';
    check("S4-3d Timeline dates describe DNO's records and make no network-outage boundary claim", [mixed, none, failed].every(html => html.includes(narrative)));
  }
  {
    // A bounded markup inventory, not a browser or an application import. Track real
    // nested ancestry rather than slicing at the first closing div/details pair.
    const inventory = (html) => {
    const markup = html.replace(/<!--[\s\S]*?-->|<script\b[^>]*>[\s\S]*?<\/script\s*>|<style\b[^>]*>[\s\S]*?<\/style\s*>/gi, "");
    const root = { tag: "root", attrs: {}, children: [] }, stack = [root], nodes = [];
    const voidTags = new Set("area base br col embed hr img input link meta param source track wbr".split(" "));
    const tags = /<\s*(\/?)\s*([a-z][\w:-]*)\b((?:[^>"']|"[^"]*"|'[^']*')*)>/gi;
    let m, last = 0;
    while ((m = tags.exec(markup))) {
      stack.at(-1).children.push(markup.slice(last, m.index)); last = tags.lastIndex;
      const tag = m[2].toLowerCase();
      if (m[1]) {
        const i = stack.findLastIndex(node => node.tag === tag);
        if (i > 0) { stack[i].closed = true; stack.length = i; }
        continue;
      }
      const attrs = {}, attrRe = /([^\s=/>]+)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'=<>`]+)))?/g;
      let a; while ((a = attrRe.exec(m[3]))) attrs[a[1].toLowerCase()] = a[2] ?? a[3] ?? a[4] ?? "";
      const node = { tag, attrs, parent: stack.at(-1), children: [], closed: false };
      node.parent.children.push(node); nodes.push(node);
      if (!voidTags.has(tag) && !/\/\s*$/.test(m[3])) stack.push(node);
    }
    return nodes;
    };
    // The detail views are on /reading; the graphs, the condition records and the hero stay on the homepage.
    const nodes = inventory(READING), homeNodes = inventory(HOME);
    const hasClass = (node, name) => (node.attrs.class || "").split(/\s+/).includes(name);
    const text = node => typeof node === "string" ? node : node.children.map(text).join(" ").replace(/\s+/g, " ").trim();
    const ancestors = node => { const out = []; for (let p = node?.parent; p; p = p.parent) out.push(p); return out; };
    const byId = (id, from = nodes) => from.filter(node => node.attrs.id === id);
    const HOME_OWN = new Set("hero-title incidents inc-title inc-ind inc-count inc-list inc-stale cond cond-ind cond-count cond-list map map-svg map-legend g-val-big g-val-say g-val g-h g-s g-l".split(" "));
    const within = (node, id) => ancestors(node).some(parent => parent.attrs.id === id);
    const noDetails = node => ancestors(node).every(parent => parent.tag !== "details");
    const folds = nodes.filter(node => hasClass(node, "fold"));
    const requiredFolds = "fold-source-checks fold-populations fold-validators fold-formation fold-paths fold-agreement-detail fold-agree fold-catalog fold-recent-context fold-api-example fold-words".split(" ");
    check("S2A-1 named detail views exist once; every fold is native, explicitly closed, closed by default and has a direct nonempty summary",
      requiredFolds.every(id => byId(id).length === 1 && hasClass(byId(id)[0], "fold"))
      && folds.every(node => node.tag === "details" && node.closed && node.attrs.id && byId(node.attrs.id).length === 1 && !("open" in node.attrs)
        && node.children.filter(child => typeof child !== "string")[0]?.tag === "summary"
        && node.children.filter(child => typeof child !== "string" && child.tag === "summary").length === 1
        && text(node.children.find(child => typeof child !== "string" && child.tag === "summary")).length > 0));
    // R3's 198 public DOM IDs (homepage 0826a21f...) are a compatibility contract:
    // renderers, keyboard handlers and links must keep their targets after folding.
    const retainedIds = `dno-mark live live-dot live-text readbar rb-ind rb-status rb-reason rb-live hero-title this-cycle panel cycle-title band-ind band-status summary obs-at countdown btn-pause btn-refresh fallback-disclosure opening-conditions sweep-fill sweep-mark band tile-median-v tile-median-s tile-seeds-v tile-seeds-s seeds-line ctx-cap ctx-witness-rule cards status-ind status-value status-change whybox why-q why-a explain x-status x-at-reading x-src-list x-at-list x-at-check x-seeds xw-status x-insufficient notices api-v sources-now src-title seeds scards gc-answered gc-head gc-seeds seeds-at seeds-body versions witnesses wit-n wit-read wit-own wit-counted wit-at populations pop-title pop4 p4-oc p4-oc-at p4-cat p4-cat-at p4-rounds p4-rounds-at p4-move p4-move-at validators val-title tile-onchain-v tile-onchain-s tile-answered-v tile-answered-s tile-between tile-between-a ladder vn-active vb-active vd-active vs-active vn-answered vb-answered vd-answered vs-answered vn-height vb-height vd-height vs-height vn-hour vb-hour vd-hour vs-hour vw-acct acct-sub acct-bar acct-legend acct-notes vw-facts vw-cap vw-growth vg-n vg-line vg-note vw-line formed formed-title branch branch-cap branch-now paths tab-seeds pe-ind pe-status pulse pl-seeds tab-rpc tab-fixnet tab-catalog pl-catalog tab-validators vt-path pl-validators path-panel agreement agreement-title agree-strip ag-ind ag-state ag-aligned ag-spread odo ag-height x-agree ag-reason agree-cap agree-wrap find-node find-title catalog gc-seen growth-line crawl-line overlap overlap-bars seen-drop find find-clear find-hint find-result find-actions lookup-btn lookup-result cat-cap-more cat-filter cat-grid last-24h h24-title h24 incidents inc-title inc-ind inc-count inc-list inc-stale cond cond-ind cond-count cond-list perspectives persp-title api api-title ep-seg lang-seg ep-what snippet copy-btn raw-toggle raw-sum send-btn send-meta resp dahr-block dahr dahr-meta copy-status limits words`.split(/\s+/);
    const missingIds = retainedIds.filter(id => byId(id).length !== 1 && !(HOME_OWN.has(id) && byId(id, homeNodes).length === 1));
    const duplicateIds = [nodes, homeNodes].flatMap(from => [...new Set(from.map(node => node.attrs.id).filter(Boolean))].filter(id => byId(id, from).length !== 1));
    const badFragments = [nodes, homeNodes].flatMap(from => from.filter(node => node.tag === "a" && /^#[^#]+$/.test(node.attrs.href || "") && byId(node.attrs.href.slice(1), from).length !== 1).map(node => node.attrs.href));
    // A link from one of the two pages into the other lands on something, too.
    const badCross = [[homeNodes, /^\/reading#(.+)$/, nodes], [nodes, /^\/#(.+)$/, homeNodes]].flatMap(([from, re, to]) => from.filter(node => node.tag === "a" && re.test(node.attrs.href || "") && byId(node.attrs.href.match(re)[1], to).length !== 1).map(node => node.attrs.href));
    check("S2A-2 all R3 DOM targets remain once, on /reading or, for the hero, the graphs and the condition records, on the homepage; every current DOM ID is unique on its page; each static link within or between the two pages has one target",
      missingIds.length === 0 && duplicateIds.length === 0 && badFragments.length === 0 && badCross.length === 0, JSON.stringify({ missingIds, duplicateIds, badFragments, badCross }));
    const protectedIds = "hero-title this-cycle panel band-status summary obs-at countdown btn-pause btn-refresh fallback-disclosure opening-conditions band tile-median-v tile-median-s tile-seeds-v tile-seeds-s seeds-line ctx-cap ctx-witness-rule cards status-value notices api-v incidents inc-count inc-list inc-stale cond cond-count cond-list catalog find find-hint find-result lookup-btn lookup-result map map-svg map-legend g-val-big g-val-say g-val g-h g-s g-f g-f-lim g-l dahr-block dahr dahr-meta limits".split(" ");
    const bothNodes = [...nodes, ...homeNodes], protectedNodes = bothNodes.filter(node => hasClass(node, "identity") || hasClass(node, "indep") || hasClass(node, "under") || hasClass(node, "bound")
      || node.tag === "ul" && hasClass(node, "limits") || node.tag === "p" && text(node).includes("Not part of this reading: peer-listed identities and the on-chain validator count."));
    const limits = nodes.filter(node => node.tag === "ul" && hasClass(node, "limits"));
    const shown = (id, from) => byId(id, from).length === 1 && noDetails(byId(id, from)[0]);
    const hiddenProtected = protectedIds.filter(id => !shown(id, nodes) && !(HOME_OWN.has(id) && shown(id, homeNodes)));
    const requiredCopy = ["identity", "indep", "under", "bound"].every(name => nodes.some(node => hasClass(node, name)))
      && ["This does not show who is online.", "Block height the public seeds reported."].every(words => bothNodes.some(node => hasClass(node, "lim") && text(node).includes(words) && noDetails(node)))
      && nodes.some(node => node.tag === "p" && text(node).includes("Not part of this reading: peer-listed identities and the on-chain validator count."));
    check("S2A-3 the reading, active rows, graphs, source qualifications, search/privacy, conditional DAHR and full ten-item limitations have no details ancestor",
      hiddenProtected.length === 0 && requiredCopy && protectedNodes.every(noDetails)
      && limits.length === 1 && limits[0].children.filter(child => typeof child !== "string" && child.tag === "li").length === 10,
      JSON.stringify({ hiddenProtected, foldedCopy: protectedNodes.filter(node => !noDetails(node)).map(node => text(node).slice(0, 60)) }));
    const six = "status confidence risk data_quality reading_agreement trend".split(" ");
    check("S2A-4 all six raw reading cards remain visible outside details and retain their existing reading-panel membership",
      six.every(key => { const cards = nodes.filter(node => node.attrs["data-card"] === key); return cards.length === 1 && within(cards[0], "cards") && noDetails(cards[0]); }));
    const memberMap = {
      "fold-source-checks": "seeds seeds-body witnesses wit-n", "fold-populations": "pop4 p4-oc p4-cat p4-rounds p4-move",
      "fold-validators-detail": "val-note tile-onchain-v tile-answered-v tile-between", "fold-24h": "h24", "fold-validators": "ladder vw-acct vw-growth", "fold-formation": "branch", "fold-paths": "paths path-panel",
      "fold-agreement-detail": "agree-strip ag-reason", "fold-agree": "agree-wrap",
      "fold-catalog": "gc-seen growth-line crawl-line overlap cat-filter cat-grid", "fold-recent-context": "h24",
      "fold-api-example": "ep-seg lang-seg ep-what snippet raw-toggle"
    };
    const wrongView = Object.entries(memberMap).flatMap(([fold, ids]) => ids.split(" ").filter(id => byId(id).length !== 1 || !within(byId(id)[0], fold)).map(id => fold + ":" + id));
    check("S2A-5 folded diagnostic, catalog, recent-context and API views retain their functional data nodes; complete terms and method navigation remain available",
      wrongView.length === 0 && ["words-grid", "method"].every(name => nodes.some(node => hasClass(node, name) && within(node, "fold-words"))), wrongView.join(", "));
  }
  check("S4-3a timeline record anchors preserve published INC identifiers and reject unsafe or unpublished forms",
    anchor("INC-1412") === "record-INC-1412" && anchor("INC-001") === "record-INC-001"
    && [null, undefined, 1412, "", "INC-", "inc-1412", "INC-1412 extra", 'INC-1412\" onclick=\"x', "../INC-1412", "release-1"].every((id) => anchor(id) === null)
    && tlSrc.includes("var recordAnchor = timelineRecordAnchor(r.id);") && tlSrc.includes(`(recordAnchor ? ' id="' + recordAnchor + '" tabindex="-1"' : '')`));
  const refSrc = (AGENTSRC.match(/\} else if \(reqPath === "\/reference"\) \{([\s\S]*?)\n    \} else if \(reqPath === "\/agent"\) \{/) || ["", ""])[1];
  check("S4-4 /reference: kicker 'Explore' on the page and on its 503 shell; no inline style; the lede counts no tables, because the fixnet table is drawn only when a fixnet probe ran",
    count(refSrc, '<header class="doc-head"><div class="wrap"><div><p class="doc-kicker">Explore</p><h1>Reference</h1>') === 2 && !/ style="/.test(refSrc) && /\.ref-tbl \.tag\{margin:0\}/.test(refSrc)
    && /if \(fx\.length > 0\) \{/.test(refSrc) && !/Two tables|Neither enters/.test(refSrc) && refSrc.includes('<p class="doc-lede">The tables here enter no status, risk or agreement. None is a validator list, a stake list or an official-node list.</p>'));
  const s4Words = textOf(docsHead + tlSrc.slice(tlSrc.indexOf("<header"), tlSrc.indexOf("</header>")) + refSrc.slice(refSrc.indexOf('<p class="doc-lede">The tables'), refSrc.indexOf("</header>", refSrc.indexOf('<p class="doc-lede">The tables')))).split(/(?<=[.!?])\s+/).filter(publicLanguageHit);
  check("S4-5 no banned public language in the three title bands", s4Words.length === 0, s4Words.join(" | "));
}

// ---- CF: the chrome follow-up (A28, A29; trigger S1 merged): the LIVE pill's name in words, its no-JS time on every
// page, and a status change said once. The homepage's runtime behaviour is checked in tools/homepage-preview (CF1–CF5).
{
  const SITEJS = readFileSync(join(ROOT, "assets", "site.js"), "utf8");
  const PEND_LABEL = 'aria-label="connecting: reading the age of the last completed public observation"';
  const homePill = (HOME.match(/<a class="live" id="live"[^>]*>/) || [""])[0];
  const kitPill = (AGENTSRC.match(/'<a class="live" id="live"[^\n]*/) || [""])[0];
  check("CF-1 the pill ships with a name in words, the same on the homepage and every subpage, and with no aria-live (its age ticks)",
    homePill.includes(PEND_LABEL) && AGENTSRC.includes("const LIVE_PENDING_LABEL = '" + PEND_LABEL + "';") && kitPill.includes("' + LIVE_PENDING_LABEL + '") && !/aria-live/.test(homePill + kitPill));
  const setLiveCalls = [...SITEJS.matchAll(/setLive\(([^;]*)\);/g)].map((m) => m[1]).filter((a) => !/^state, text, label$/.test(a));
  const words = ["LIVE: the last completed public observation is ", "STALE: the last completed public observation is ", "OFFLINE: this page could not read the age of the last completed public observation"];
  const homeLive = (HOME.match(/function renderLive\(\) \{([\s\S]*?)\n  \}/) || ["", ""])[1];
  check("CF-2 site.js retains the accessible live/stale/offline names on every update; the homepage sets its distinct snapshot label on every state change",
    setLiveCalls.length === 4 && setLiveCalls.every((a) => /, liveLabel\('(live|stale|down|pending)'(, s)?\)$/.test(a)) && /if \(live\.getAttribute\('aria-label'\) !== label\) live\.setAttribute\('aria-label', label\);/.test(SITEJS)
    && words.every((w) => SITEJS.includes(w)) && /live\.setAttribute\('aria-label', label\)/.test(homeLive), setLiveCalls.join(" | "));
  // Execute just the shipped label renderer against a tiny DOM substitute: no page script, runtime import or request.
  const ageWordsSource = (HOME.match(/const ageWords = \(ms\) => \{([\s\S]*?)\n  \};/) || [""])[0];
  const pillAt = (age, data, error = false, paused = false, initial = { text: "connecting", label: "connecting: reading the age of the last completed public observation" }) => {
    const nodes = Object.fromEntries(["live", "readbar", "live-text", "rb-live"].map((id) => [id, {
      dataset: {}, textContent: "", attrs: {}, getAttribute(k) { return this.attrs[k] ?? null; }, setAttribute(k, v) { this.attrs[k] = v; }
    }]));
    nodes["live-text"].textContent = initial.text; nodes.live.attrs["aria-label"] = initial.label;
    new Function("reads", "paused", "observationAge", "$", "setText", "KEEP_MS", ageWordsSource + "\nfunction renderLive() {" + homeLive + "\n}\nrenderLive();")(
      { organism: { data, error } }, paused, () => age, (id) => nodes[id], (n, v) => { n.textContent = v; }, 300000);
    return { state: nodes.live.dataset.state, barState: nodes.readbar.dataset.live, text: nodes["live-text"].textContent, barText: nodes["rb-live"].textContent, label: nodes.live.attrs["aria-label"] };
  };
  const observation = { status: "unknown", data_quality_reason: "insufficient" };
  const pills = [
    [pillAt(12000, observation), "live", "LIVE · 12 s", /last completed public observation is 12 s old.*not the network's state/],
    [pillAt(12000, observation, false, true), "paused", "PAUSED · 12 s", /Updates paused\. Snapshot · 12 s old\./],
    [pillAt(301000, observation, false, true), "paused", "PAUSED · 5 min", /Updates paused.*no longer current/],
    [pillAt(301000, observation), "stale", "STALE · 5 min", /public observation is 5 min old and is no longer current/],
    [pillAt(12000, { ...observation, data_quality_reason: "stale" }), "stale", "STALE · 12 s", /no longer current/],
    [pillAt(null, observation), "unknown", "AGE UNKNOWN", /missing or invalid.*age is unknown/],
    [pillAt(12000, observation, true), "down", "READ FAILED · 12 s", /latest read failed\. Snapshot · 12 s old\. This is not a network observation/],
    [pillAt(null, null, true), "down", "NOT READ", /could not read.*no snapshot is available/],
    [pillAt(null, null), "pending", "connecting", /^connecting: reading the age of the last completed public observation$/],
    [pillAt(null, { data_quality_reason: "no_observation" }), "pending", "NO OBSERVATION", /No public observation has completed yet/]
  ];
  check("CF-2a the actual homepage label renderer distinguishes live, paused, aged paused, stale, unknown age, failed snapshot, unavailable, pending and no-observation states in text and accessible names",
    ageWordsSource.length > 0 && homeLive.length > 0 && pills.every(([p, state, text, label]) => p.state === state && p.barState === state && p.text === text && p.barText === text && label.test(p.label)), JSON.stringify(pills.map(([p]) => p)));
  const servedPill = { text: "as of 07:00:00\u00a0UTC", label: "as of 07:00:00\u00a0UTC: the time of the last completed public observation" };
  check("ST1-E1 before the first browser commit the header's absolute served clock and accessible name survive both pending and paused rendering",
    [false, true].every(paused => { const p = pillAt(null, null, false, paused, servedPill); return p.state === (paused ? "paused" : "pending") && p.barState === p.state
      && p.text === servedPill.text && p.barText === servedPill.text && p.label === servedPill.label; }));
  const freshnessSource = (HOME.match(/function renderFreshness\(\) \{([\s\S]*?)\n  \}/) || [""])[0];
  const freshnessAt = (age, status = "stable", error = false, paused = false, qualityReason = "sufficient", healthConfig = {}) => {
    const data = { status, data_quality_reason: qualityReason, observed_at: "2026-12-28T07:00:00.000Z", summary: "Published summary stays exact." };
    const before = JSON.stringify(data), nodes = new Map(), document = { body: { dataset: {} } };
    const organism = { data, error }, health = { data: { observed_at: "2026-12-28T07:00:00.000Z", data_quality_reason: healthConfig.qualityReason || "sufficient" }, error: healthConfig.error || false };
    const get = id => { if (!nodes.has(id)) nodes.set(id, { dataset: {}, textContent: "" }); return nodes.get(id); };
    new Function("reads", "paused", "observationAge", "$", "setText", "setTone", "lower", "parseTime", "clock", "TONE", "KEEP_MS", "document", "renderLive", "renderOpeningBasis",
      ageWordsSource + "\n" + freshnessSource + "\nrenderFreshness();")(
      { organism, health }, paused, r => r === organism ? age : Object.hasOwn(healthConfig, "age") ? healthConfig.age : 12000, get, (n, v) => { n.textContent = v; }, (n, v) => { n.dataset.tone = v; }, v => v.toLowerCase(),
      v => Date.parse(v), () => "07:00:00 UTC", { status: { stable: "ok", unknown: "unknown" } }, 300000, document, () => {}, () => {});
    return { body: document.body.dataset, panel: get("panel").dataset, band: get("band-status").textContent, sticky: get("rb-status").textContent, observationClock: get("obs-at").textContent,
      bandTone: get("band-ind").dataset.tone, stickyTone: get("rb-ind").dataset.tone, unchanged: before === JSON.stringify(data) };
  };
  const oldReading = freshnessAt(301000), failedReading = freshnessAt(12000, "stable", true), ageUnknown = freshnessAt(null);
  const freshReading = freshnessAt(12000), freshPaused = freshnessAt(12000, "stable", false, true);
  const snapshotRule = (HOME.match(/body\[data-reading-snapshot="true"\] #panel \.ind,[\s\S]*?\}/) || [""])[0];
  check("ST1-S1 old, failed and age-unknown readings set the snapshot flag, neutralize the main and sticky lamps and scope neutral CSS to every panel/path lamp; a fresh reading restores its published tone",
    [oldReading, failedReading, ageUnknown].every(r => r.body.readingSnapshot === "true" && r.panel.current === "false" && r.bandTone === "unknown" && r.stickyTone === "unknown" && r.unchanged)
    && [freshReading, freshPaused].every(r => r.body.readingSnapshot === "false" && r.bandTone === "ok" && r.stickyTone === "ok" && r.unchanged)
    && ['#panel .ind', '#paths .ind', '#path-panel .ind', '#inc-ind', '#cond-ind', '#rb-ind'].every(selector => snapshotRule.includes('body[data-reading-snapshot="true"] ' + selector))
    && /--tone:\s*var\(--unknown\)/.test(snapshotRule) && /border-color:\s*var\(--unknown\)/.test(snapshotRule) && /background:\s*transparent/.test(snapshotRule));
  check("ST1-E4 agreement uses the health response's own age/error flag while reading-derived incident, condition and sticky indicators use the reading flag",
    oldReading.body.readingSnapshot === "true" && oldReading.body.healthSnapshot === "false"
    && [freshnessAt(12000, "stable", false, false, "sufficient", { age: 301000 }), freshnessAt(12000, "stable", false, false, "sufficient", { error: true }),
      freshnessAt(12000, "stable", false, false, "sufficient", { age: null }), freshnessAt(12000, "stable", false, false, "sufficient", { qualityReason: "stale" })]
      .every(r => r.body.readingSnapshot === "false" && r.body.healthSnapshot === "true")
    && snapshotRule.includes('body[data-health-snapshot="true"] #ag-ind') && !snapshotRule.includes('body[data-reading-snapshot="true"] #ag-ind'));
  check("ST1-E2c the actual client observation clock keeps time/UTC and age/unit/ago together without blocking the whole observation line from wrapping",
    freshReading.observationClock === "Observed 07:00:00\u00a0UTC · 12\u00a0s\u00a0ago"
    && oldReading.observationClock === "Observed 07:00:00\u00a0UTC · 5\u00a0min\u00a0ago"
    && ageUnknown.observationClock === "Observed 07:00:00\u00a0UTC · age\u00a0unknown");
  const staleUnknown = freshnessAt(301000, "unknown"), failedUnknown = freshnessAt(301000, "unknown", true);
  check("ST1-S2 unknown stays unknown in the opening and sticky bar even when old or failed; a former positive state is explicitly historical, without changing API fields",
    [staleUnknown, failedUnknown].every(r => r.band === "unknown" && r.sticky === "UNKNOWN" && r.unchanged)
    && oldReading.band === "Was stable" && oldReading.sticky === "WAS STABLE" && freshReading.band === "stable" && freshReading.sticky === "STABLE");
  const fill = (AGENTSRC.match(/function fillLiveNoJs\(html, observedAt\) \{([\s\S]*?)\n\}/) || ["", ""])[1];
  check("CF-3 without JavaScript the pill gives the time of the last completed public observation, text and name alike, by one function the homepage and every subpage use",
    /'<span id="live-text">as of ' \+ at \+ '<\/span>'/.test(fill) && /'aria-label="as of ' \+ at \+ ': the time of the last completed public observation"'/.test(fill) && /html = fillLiveNoJs\(html, c\.observed_at\);/.test(AGENTSRC)
    && /function subpageNoJs\(html\) \{\s*try \{ return fillLiveNoJs\(html, computeCanonicalState\(\)\.observed_at\); \} catch \(e\) \{ return html; \}\s*\}/.test(AGENTSRC));
  const SUBS = ["/docs", "/sources", "/agent", "/timeline", "/about-demos", "/methodology", "/criteria", "/commerce", "/commerce/methodology"];
  const notFilled = SUBS.filter((pth) => { const blk = (AGENTSRC.match(new RegExp('reqPath === "' + pth.replace(/\//g, "\\/") + '"\\) \\{\\n([^\\n]*\\n){1,2}')) || [""])[0]; return !/res\.end\(subpageNoJs\(/.test(blk); });
  const refBlk = (AGENTSRC.match(/\} else if \(reqPath === "\/reference"\) \{([\s\S]*?)\n    \} else if \(reqPath === "\/agent"\) \{/) || ["", ""])[1];
  check("CF-4 every subpage route sends its page through subpageNoJs (the nine above, and /reference's page and its 503 shell)", notFilled.length === 0 && count(refBlk, "res.end(subpageNoJs(") === 2, notFilled.join(", "));
  const announce = (HOME.match(/function announceStatus\(st\) \{([\s\S]*?)\n  \}/) || ["", ""])[1];
  const cycleLive = (HOME.match(/panel\.dataset\.state = 'live';([\s\S]*?)const r = seedsReading/) || ["", ""])[1];
  const cycleFail = (HOME.match(/if \(!o\) \{([\s\S]*?)\n    \}\n    panel\.dataset\.state = 'live';/) || ["", ""])[1];
  check("CF-5 the homepage says a status change once, politely, in a hidden status region: only when a reading's status differs from the last reading's, never from a failed read",
    count(HOME, '<p class="sr" id="status-change" role="status" aria-live="polite"></p>') === 1 && /if \(st && lastStatus && st !== lastStatus\) setText\(\$\('status-change'\), `Status is now \$\{st\}; it was \$\{lastStatus\}\.`\);/.test(announce)
    && /if \(st\) lastStatus = st;/.test(announce) && /announceStatus\(st\);/.test(cycleLive) && !/announceStatus/.test(cycleFail) && count(HOME, "announceStatus(") === 2);
}

// ---- The 2026-10-25 releases are in the methodology changelog; Criteria and the Agent Guide take the shared title band ------
{
  const cl = (METHP.match(/<section id="methodology-changelog">[\s\S]*?<\/section>/) || [""])[0];
  check("CL1 the changelog dates today's releases above v1.2: block identity (enters no status field, linked to its section and the recipe) and the six-field correction (no rule changed)",
    /<p><b>Block identity — 2026-10-25\.<\/b>[^\n]*enters no status field[^\n]*href="#block-identity"[^\n]*href="\/agent#repeat-the-method"/.test(cl) && /<p><b>Corrections — 2026-10-25\.<\/b>[^\n]*six fields[^\n]*No rule changed\.<\/p>/.test(cl) && cl.indexOf("Block identity — 2026-10-25") < cl.indexOf("v1.2 — 2026-10-05"));
  const CRIT = readFileSync(join(ROOT, "criteria.html"), "utf8");
  const critHead = CRIT.slice(CRIT.indexOf('<header class="doc-head">'), CRIT.indexOf('<div class="wrap doc-grid">'));
  const critArt = CRIT.slice(CRIT.indexOf('<article class="prose">'), CRIT.indexOf("</article>"));
  check("TB1 Criteria: kicker 'Definitions only', one h1, one lede carrying 'definitions only: descriptive not prescriptive', a facts box beside the title (version, date, /criteria.json) as About Demos has; the title band holds no note",
    /<p class="doc-kicker">Definitions only<\/p>/.test(critHead) && count(CRIT, "<h1") === 1 && count(critHead, 'class="doc-lede"') === 1 && /definitions only: descriptive not prescriptive/.test(critHead) && /<div class="doc-facts">\s*<span>Criteria Framework <b>v1\.0<\/b><\/span>\s*<span>Effective <b>2026-07-06<\/b><\/span>\s*<span>Machine-readable <a href="\/criteria\.json">\/criteria\.json<\/a><\/span>\s*<\/div>/.test(critHead) && !/class="note"/.test(critHead));
  check("TB2 Criteria: the two notes open the article, unchanged in text, first in it", /^<article class="prose">\s*<div class="note">\s*<b>Definitions only — applied to no named participant here\.<\/b>/.test(critArt) && count(critArt, '<div class="note">') >= 2 && critArt.indexOf("gated and not live") > 0 && critArt.indexOf("gated and not live") < critArt.indexOf("<section"));
  const AGH = GUIDE.slice(GUIDE.indexOf('<header class="doc-head">'), GUIDE.indexOf('<div class="wrap doc-grid">'));
  check("TB3 Agent Guide: kicker 'Developers', one h1, one lede (the two merged), no doc-intro", /<p class="doc-kicker">Developers<\/p>/.test(AGH) && count(GUIDE, "<h1") === 1 && count(AGH, 'class="doc-lede"') === 1 && !/doc-intro/.test(AGH) && /how to repeat the method/.test(AGH));
}
const heroH1 = (HOME.match(/<h1 id="hero-title">([\s\S]*?)<\/h1>/) || ["", ""])[1];
check("H36 the hero heading is type: 'Observe.' and 'Explain.', no mark, no image inside", heroH1.replace(/<[^>]+>/g, "").replace(/\s+/g, " ").trim() === "Observe. Explain." && !/<(img|svg|use)\b/.test(heroH1), heroH1);
check("H37 the reading names its network in its own opening, above the heading and the panel", /<section class="k-sec k-page-open" id="this-cycle" aria-labelledby="cycle-title"[^>]*>(?:(?!<h1)[\s\S])*<span data-network="demos-testnet" data-context="demos-testnet">Demos Testnet · Watch-Only Public Reading<\/span>(?:(?!<section)[\s\S])*<h1 id="cycle-title">/.test(READING));
const seedUrls = [...SRC.slice(SRC.indexOf("const PUBLIC_NODES = {"), SRC.indexOf("};", SRC.indexOf("const PUBLIC_NODES = {"))).matchAll(/url: "(https?:\/\/[^"]+)"/g)].map((m) => new URL(m[1]));
const seedOps = new Set([...SRC.slice(SRC.indexOf("const PUBLIC_NODES = {"), SRC.indexOf("};", SRC.indexOf("const PUBLIC_NODES = {"))).matchAll(/operator: "([^"]+)"/g)].map((m) => m[1]));
const WORD = ["no", "One", "Two", "Three", "Four", "Five", "Six", "Seven", "Eight", "Nine"];
const seedHead = (READING.match(/<p class="ek">Configured public seeds<\/p>\s*<h3 class="twin-h">([^<]+)<\/h3>/) || [])[1];
check("H38 the seeds panel counts what the agent dials: its URLs, their hostnames and one operator, from PUBLIC_NODES", seedUrls.length > 0 && seedOps.size === 1 && seedHead === WORD[seedUrls.length] + " URLs. " + WORD[new Set(seedUrls.map((u) => u.hostname)).size] + " hostnames. One organization." && READING.includes("The " + WORD[seedUrls.length].toLowerCase() + " seeds are public URLs of one organization."), seedHead + " | " + seedUrls.length + " URLs");
const persp = [...READING.matchAll(/<a class="persp-c" href="([^"]+)">([\s\S]*?)<\/a>/g)];
check("H39 the three perspective cards each link a page of the site and say so in an action line", persp.length === 3 && persp.every((m) => listOf("SITE_PAGES").some((pg) => pg.path === m[1]) && /<span class="persp-go">[^<]+ →<\/span>$/.test(m[2])), persp.map((m) => m[1]).join(" "));
// Owner ruling of 2026-09-29: last_count counts relays that returned a transaction hash; the reading is never posted.
check("H24 the DAHR sentence is conditional and exact", HOME.includes("This cycle, DAHR was attempted on the cross-check RPCs, not on the seeds whose answers enter status. last_count is how many of those relays returned a transaction hash.") && HOME.includes("' DNO\\'s own on-chain posts are disabled; the reading is never posted.'") && HOME.includes("' The reading is never posted.'") && HOME.includes("'DAHR attestation unavailable.'") && !BOTH.includes("returned an attestation object"));
// The API version the agent serves is the newest one the schema's changelog describes, and the schema's own version.
const SCHEMA = JSON.parse(readFileSync(join(ROOT, "organism.schema.json"), "utf8"));
const apiVersion = (SRC.match(/var API_VERSION = "([0-9.]+)";/) || [])[1];
const changelog = Array.isArray(SCHEMA["x-changelog"]) ? SCHEMA["x-changelog"].map((e) => String(e.version)) : [];
check("H27x the agent's API version is 1.2, the newest entry of the schema's changelog", apiVersion === "1.2" && changelog.length > 0 && changelog.every((v) => v <= apiVersion) && changelog.includes(apiVersion), apiVersion + " | " + changelog.join(","));
// Every endpoint /docs lists has a route (up to 7.1.1 it listed GET /signals, which answered 404).
const docsPaths = [...SRC.matchAll(/docsEntry\('GET (\/[^' ?]*)/g)].map((m) => m[1]);
const noRoute = docsPaths.filter((p) => !SRC.includes('reqPath === "' + p + '"') && !SRC.includes('reqPath.startsWith("' + p + '")'));
check("H28 every endpoint /docs lists has a route in the agent", docsPaths.length >= 15 && noRoute.length === 0, docsPaths.length + " listed; no route: " + noRoute.join(", "));
// And the other way: every route the public handler serves is on /docs. Not listed, by their nature: /docs itself, /home
// (a redirect to /), and the routes the public listener answers 404 or 401 for (the internal views and the private one).
const NOT_PUBLIC = ["/docs", "/home", "/history", "/history/export", "/fleet", "/fleet.json", "/private/commerce/status"];
const served = [...new Set([...SRC.matchAll(/reqPath === "(\/[^"]*)"/g)].map((m) => m[1].replace(/(.)\/$/, "$1")))];
const unlisted = served.filter((p) => !NOT_PUBLIC.includes(p) && !docsPaths.includes(p));
check("H28b every route the public site serves is listed on /docs, which says 'every route'", served.length >= 28 && unlisted.length === 0 && NOT_PUBLIC.every((p) => served.includes(p)) && /Every route the public site serves/.test(SRC), served.length + " routes; not listed: " + unlisted.join(", "));
check("H28c /docs says which of them are not JSON", /docsEntry\('GET \/federate', 'Prometheus text, not JSON/.test(SRC) && /docsEntry\('GET \/badge', 'An SVG image, not JSON/.test(SRC) && /JSON unless noted, and the pages are HTML/.test(SRC));
check("H29 the height signal on /health says what was read, not 'the public network'", SRC.includes('message: "Highest own height among the seeds that answered: " + pubBlock + " (" + pubOnline.length + " answered)"') && !/Public network at block/.test(SRC) && !/nodes online\)"/.test(SRC));
check("H30 a record without a block publishes none: null, not block 0", SRC.includes("detectedBlock: r.detected_block || null, resolvedBlock: r.resolved_block || null,"));
// The disclosure: DNO reads its operator's nodes as fleet data, so "DNO reads it like any other" said too much. What is
// true is said the same way wherever it is said: in the public reading that validator counts like any other.
{
  const core = "counts like any other validator, and only if it publishes an address on chain";
  const places = { "the site footer (src/agent.mjs)": SRC, "homepage.html": HOME, "reading.html": READING };
  for (const f of ["about-demos.html", "criteria.html", "methodology.html", "README.md"]) places[f] = readFileSync(join(ROOT, f), "utf8");
  const without = Object.keys(places).filter((k) => places[k].split(core).length !== 2);
  const old = Object.keys(places).filter((k) => /reads? (it|that validator) like any other|read like any other|which DNO reads like any other/.test(places[k]));
  check("H31 the disclosure says the same in seven places: in the public reading the operator's validator counts like any other, and none says DNO reads it like any other", without.length === 0 && old.length === 0, "without: " + without.join(", ") + " | old wording: " + old.join(", "));
}
// The seed table shows what DNO read: no percentage of a seed's height against the highest seed's, and the count beside
// it is named for what it counts.
check("H34 the agent's own version label is this release's (it read 6.9 through three releases): /version, /docs and /federate say 7.2", /^const AGENT_VERSION = "7\.2";/m.test(SRC));
check("H32 neither page has a 'Sync' column and no 'at head' label; the count is 'within 100 blocks of the highest seed'", !/>Sync<\/th>/.test(BOTH) && !/sync_pct/.test(BOTH) && !/>at head</.test(BOTH) && READING.includes('<p class="k">within 100 blocks of the highest seed</p>'));
check("H33 the homepage shows no median when nothing was compared (one seed's height is not a median), and no dash for a latency that was not observed", HOME.includes("setOdometer(compared && isNum(a.median_block) ? a.median_block : null, compared ? undefined : 'not computed');") && !BOTH.includes("no latency this cycle"));
// G2's served predicate also runs on fixed counterexamples in --static. These are
// contract cases, not a reconstruction of runtime gaps or its counting algorithm.
{
  const at = Date.parse("2026-12-09T00:00:00.000Z"), day = 86400000;
  const iso = (age) => new Date(at - age).toISOString();
  const covered = { today: 0, week: 9, month: 16, since: "2026-10-02T09:08:37.252Z", reason: null, note: "fixture" };
  const gap = (label) => "a gap in the count crosses the start of the last " + label;
  const young = (label) => "the count of new identities started less than " + label + " ago";
  const cases = [
    ["covered figures", covered, true],
    ["served counterexample: week gap, month 16", { ...covered, week: null, reason: gap("7 days") }, true],
    ["today gap does not hide the week", { ...covered, today: null, reason: gap("24 h") }, true],
    ["each of several gaps names its window", { ...covered, today: null, week: null, reason: gap("24 h") + "; " + gap("7 days") }, true],
    ["all three windows have gap reasons", { ...covered, today: null, week: null, month: null, reason: FIRST_COUNTED_WINDOWS.map(([, , label]) => gap(label)).join("; ") }, true],
    ["no count yet", { ...covered, today: null, week: null, month: null, since: null, reason: "no identity has been counted on two public peerlists yet" }, true],
    ["no store configured", { ...covered, today: null, week: null, month: null, since: null, reason: "no store is configured on this server" }, true],
    ["store read failed", { ...covered, today: null, week: null, month: null, since: null, reason: "the store could not be read" }, true],
    ["unknown reason with since null", { ...covered, today: null, week: null, month: null, since: null, reason: "some count is incomplete" }, false],
    ["no-store reason cannot have a figure", { ...covered, week: null, month: null, since: null, reason: "no store is configured on this server" }, false],
    ["store-failure reason cannot have a figure", { ...covered, week: null, month: null, since: null, reason: "the store could not be read" }, false],
    ["starting set", { ...covered, today: null, week: null, month: null, since: iso(-day / 24), reason: "the starting set is still being counted" }, true],
    ["less than a day covers no window", { ...covered, today: null, week: null, month: null, since: iso(day / 2), reason: young("24 h") }, true],
    ["less than a week leaves week and month null", { ...covered, week: null, month: null, since: iso(2 * day), reason: young("7 days") }, true],
    ["less than a month leaves only month null", { ...covered, month: null, since: iso(10 * day), reason: young("30 days") }, true],
    ["gap and youth clauses can coexist", { ...covered, today: null, month: null, since: iso(10 * day), reason: gap("24 h") + "; " + young("30 days") }, true],
    ["exact week boundary is covered", { ...covered, month: null, since: iso(7 * day), reason: young("30 days") }, true],
    ["week null without its reason", { ...covered, week: null, reason: "some count is incomplete" }, false],
    ["another window's gap does not explain the week", { ...covered, week: null, reason: gap("24 h") }, false],
    ["a gap reason cannot name a covered month", { ...covered, week: null, reason: gap("7 days") + "; " + gap("30 days") }, false],
    ["one named gap does not explain two nulls", { ...covered, today: null, week: null, reason: gap("7 days") }, false],
    ["old count cannot use a youth reason", { ...covered, week: null, reason: young("7 days") }, false],
    ["a wider youth phrase does not explain a shorter null", { ...covered, week: null, month: null, since: iso(2 * day), reason: young("30 days") }, false],
    ["a young window cannot carry a figure", { ...covered, month: null, since: iso(2 * day), reason: young("30 days") }, false],
    ["all figures still require old enough since", { ...covered, since: iso(2 * day) }, false],
    ["null reason with a null window", { ...covered, week: null }, false],
    ["a reason with no null windows", { ...covered, reason: gap("7 days") }, false],
    ["no count yet cannot have a figure", { ...covered, since: null, reason: "no identity has been counted on two public peerlists yet" }, false],
    ["coarse response time permits a boundary figure", { ...covered, month: null, since: iso(7 * day - 500), reason: young("30 days") }, true, 1000],
    ["coarse response time permits a youth null", { ...covered, week: null, month: null, since: iso(7 * day + 500), reason: young("7 days") }, true, 1000],
    ["the same premature figure fails without skew", { ...covered, month: null, since: iso(7 * day - 500), reason: young("30 days") }, false],
    ["small skew does not excuse a day of missing coverage", { ...covered, since: iso(29 * day) }, false, 1000]
  ];
  for (const [name, fc, expected, skew = 0] of cases) {
    check("G2 fixture: " + name, firstCountedWindowsOk(fc, at, skew) === expected, JSON.stringify(fc));
  }
}
if (STATIC_ONLY) {
  console.log("\n[" + TAG + "] served checks skipped (--static)");
  console.log("\n[" + TAG + "] " + passed + " passed, " + failed + " failed");
  process.exit(failed ? 1 : 0);
}
console.log("\n[" + TAG + "] served (base: " + BASE + ")");
async function get(path, headers) { const r = await fetch(BASE + path, { headers: headers || {} }); let body = null; try { body = await r.clone().json(); } catch (e) { body = await r.text(); } return { status: r.status, headers: r.headers, body }; }
try {
  const org = await get("/organism");
  const o = org.body;
  // The network the server says it reads (DNO_NETWORK). What differs on mainnet is asserted as its own rule below; on the testnet
  // every rule stays as it was. Any other context fails here.
  const MN = o.context === networkContext(MAINNET);
  check("S0 the served context is one DNO publishes: the testnet's or mainnet's with its chain and genesis", MN || o.context === "demos-testnet", o.context);
  check("S1 api_version 1.2", o.api_version === "1.2", o.api_version);
  check("S2 additive fields typed", (o.observed_at === null || typeof o.observed_at === "string")
    && (o.height_static_seconds === null || Number.isInteger(o.height_static_seconds))
    && Number.isInteger(o.active_public_conditions) && o.active_public_conditions >= 0
    && [null, "no_observation", "stale", "too_few_answers", "too_few_heights"].includes(o.data_quality_reason));
  check("S3 data_quality_reason set exactly when insufficient", (o.data_quality === "insufficient") === (o.data_quality_reason !== null));
  const etag = org.headers.get("etag");
  const again = etag ? await get("/organism", { "If-None-Match": etag }) : { status: 0 };
  check("S4 conditional GET answers 304", !!etag && again.status === 304, etag + " -> " + again.status);

  const healthResponse = await get("/health");
  const health = healthResponse.body;
  // HTTP Date belongs to this response and has whole-second precision. If absent,
  // capture the client time now, with the same 60 s clock allowance as the honesty guard.
  const healthDate = Date.parse(healthResponse.headers.get("date") || "");
  const growthAt = Number.isFinite(healthDate) ? healthDate : Date.now();
  const growthSkewMs = Number.isFinite(healthDate) ? 1000 : 60000;
  const ag = health.agreement || {};
  check("S5 agreement in the unknown state carries no comparison", ag.state !== "unknown" || (ag.aligned_nodes === null && ag.block_spread === null));
  const vg = health.validator_growth || {};
  const rows = (vg.validators || []).filter((v) => !v.monitored);
  check("S6 catalog rows in /health carry the 1.1 fields", rows.every((v) => typeof v.listed_this_cycle === "boolean" && Number.isInteger(v.listed_by) && "first_seen" in v && "last_listed" in v && !("reported_readiness_flag" in v) && "reported_sync_status" in v), rows.length + " rows");
  check("S7 rows not listed this crawl carry no reported values", rows.filter((v) => !v.listed_this_cycle).every((v) => v.block === null && v.online === false && v.reported_sync_status === null && v.sync_pct === null));
  check("S8 listed_by never exceeds public peerlists read", rows.every((v) => v.listed_by <= (vg.public_peerlists_read || 0)));

  const cat = (await get("/catalog")).body;
  const ROW_KEYS = "display,first_seen,identity_truncated,last_listed,listed_by,listed_this_cycle,reported";
  check("S9 /catalog scope and crawl block", cat.scope === "retained_catalog" && cat.crawl && "public_peerlists_read" in cat.crawl && Array.isArray(cat.rows));
  check("S10 /catalog rows have exactly the sanitized keys", cat.rows.every((r) => Object.keys(r).sort().join(",") === ROW_KEYS), cat.rows[0] && Object.keys(cat.rows[0]).sort().join(","));
  check("S11 /catalog display and truncation forms", cat.rows.every((r) => /^discovered-[0-9a-f]{4}$/i.test(r.display) && /^0x[0-9a-f]{4}…[0-9a-f]{4}$/i.test(r.identity_truncated) && r.display.slice(-4) === r.identity_truncated.slice(-4)));
  check("S12 /catalog reported block only when listed", cat.rows.every((r) => (r.reported === null) === !r.listed_this_cycle));
  check("S13 /catalog same rows as /health", cat.rows.length === rows.length, cat.rows.length + " vs " + rows.length);
  const leaks = stringsDeep(cat).filter((s) => FULL_ID.test(s) || IPV4.test(s) || HOSTPORT.test(s));
  check("S14 /catalog: no full identity, address or host:port", leaks.length === 0, leaks.slice(0, 3).join(", "));
  const bad = await get("/catalog?q=" + encodeURIComponent("<script>"));
  check("S15 /catalog?q= rejects non-hex queries", bad.status === 400, bad.status);
  if (cat.rows.length) {
    const suf = cat.rows[0].display.slice(-4);
    const q = (await get("/catalog?q=" + suf)).body;
    check("S16 /catalog?q=<last 4> finds that row", q.rows.some((r) => r.display === cat.rows[0].display));
  }

  const now = (await get("/catalog?listed=now")).body, not = (await get("/catalog?listed=not")).body;
  check("S28 /catalog?listed=now|not split the rows by the latest crawl", now.rows.every((r) => r.listed_this_cycle) && not.rows.every((r) => !r.listed_this_cycle) && now.rows.length + not.rows.length === cat.rows.length, now.rows.length + " + " + not.rows.length + " vs " + cat.rows.length);
  check("S29 /catalog?listed= rejects other values", (await get("/catalog?listed=yes")).status === 400);
  const catRes = await get("/catalog"), catTag = catRes.headers.get("etag");
  check("S30 /catalog answers 304 to its own ETag", !!catTag && (await get("/catalog", { "If-None-Match": catTag })).status === 304, catTag);
  const inv = (await get("/catalog/lookup?key=0x1234")).body;
  check("S17 lookup: an invalid key is reported invalid", inv.valid_key === false && inv.in_catalog === false);
  const rnd = "0x" + createHash("sha256").update("dno-test-" + Date.now()).digest("hex");
  const miss = await get("/catalog/lookup?key=" + rnd);
  check("S18 lookup: an unknown key is not in the catalog; nothing cached", miss.body.valid_key === true && miss.body.in_catalog === false && miss.body.row === null && /no-store/.test(miss.headers.get("cache-control") || ""));
  check("S19 lookup never returns a full key", !FULL_ID.test(JSON.stringify(miss.body)) && !FULL_ID.test(JSON.stringify(inv)));

  const inc = await get("/incidents?scope=public&status=active");
  check("S20 /incidents rows carry kind and public scope", inc.status === 200 && inc.body.incidents.every((i) => ["incident", "condition"].includes(i.kind) && i.scope === "public"));
  check("S21 /incidents counts condition records", Number.isInteger(inc.body.active_public_conditions) && inc.body.active_public_conditions === o.active_public_conditions, inc.body.active_public_conditions + " vs " + o.active_public_conditions);
  check("S22 /incidents rejects bad parameters", (await get("/incidents?status=open")).status === 400 && (await get("/incidents?limit=0")).status === 400 && (await get("/incidents?scope=fleet")).status === 400);
  // Fleet history must not be public: these fail until INTERNAL_PORT moves /history to the loopback listener.
  check("S23 fleet history is not on the public listener", (await get("/history")).status === 404);
  check("S27 nor anything under /history", (await get("/history/")).status === 404 && (await get("/history/export")).status === 404 && (await get("/history/export/x")).status === 404);

  const peers = (await get("/peers")).body;
  const allKeys = keysDeep([peers, health, cat]);
  check("S24 no public JSON key naming readiness", !allKeys.some((k) => /ready|readiness/i.test(k)), allKeys.filter((k) => /ready|readiness/i.test(k)).slice(0, 3).join(","));
  // R4: fleet data is not on the public listener, whatever INTERNAL_PORT is.
  check("S31 /dashboard is not on the public listener", (await get("/dashboard")).status === 404 && (await get("/dashboard/")).status === 404);
  // Fleet view: the private page and its JSON are not on the public listener, under any spelling.
  { const fleetPaths = ["/fleet", "/fleet/", "/fleet.json", "/fleet.json?x=1", "/fleet?x=1", "/FLEET", "/Fleet.json", "/fleet%2Fjson", "/fleet/../fleet", "//fleet"];
    const fleetCodes = [];
    for (const p of fleetPaths) fleetCodes.push((await get(p)).status);
    check("S54 /fleet and /fleet.json answer 404 on the public listener, under every spelling tried", fleetCodes.every((c) => c === 404), fleetPaths.map((p, i) => p + "=" + fleetCodes[i]).join(" ")); }
  check("S55 no fleet-view field in the public JSON read here (/peers, /health, /catalog)", !allKeys.some((k) => /^(machines|machinesReporting|machinesConfigured|exporter|blockFrom|fleetView)$/.test(k)), allKeys.filter((k) => /machines|exporter|blockFrom|fleetView/.test(k)).join(","));
  // R5: the two 1.0 counts that add seeds and catalog rows together say so.
  check("S32 validator_growth labels online and synced as mixed", vg.mixed_fields && Array.isArray(vg.mixed_fields.fields) && vg.mixed_fields.fields.join(",") === "online,synced" && typeof vg.mixed_fields.note === "string");
  // R7: blocks advanced in the window, as observed; no rate.
  const cm = o.last_24h && o.last_24h.chain_movement;
  check("S33 last_24h blocks_advanced is null or a non-negative integer when chain movement is known", !cm || cm.state === "unknown" || (cm.blocks_advanced === null || (Number.isInteger(cm.blocks_advanced) && cm.blocks_advanced >= 0)), JSON.stringify(cm));
  // R1: a seed that did not list itself has no height; its first listed peer's height is on its row only.
  const pn = health.publicNodes || [];
  const own = pn.filter((n) => n.ok && n.height_source === "self" && Number.isInteger(n.block)).length;
  // 1.2: what the reading rests on. Counts and one time; the mode decides what agreement compared.
  const wt = o.witnesses || {}, wv = wt.validators, ps = wt.public_seeds || {}, ad = o.agreement_detail || {};
  const compared = wt.mode === "seed_and_validators" ? 2 : wt.mode === "validators_only" ? (wv || {}).counted : own;
  check("S34 agreement counts the heights compared: the seeds that reported their own height; beside one seed, that seed and one validator; with no seed, the counted validators", ad.total_nodes === compared, ad.total_nodes + " vs " + compared + " (" + wt.mode + ")");
  check("W1 /organism witnesses: exactly its keys, and a mode from the documented set", Object.keys(wt).sort().join(",") === "counted,mode,public_seeds,validators" && ["seeds_only", "seed_and_validators", "validators_only", "insufficient"].includes(wt.mode)
    && Object.keys(ps).sort().join(",") === "answered,configured,own_height" && (wv === null || Object.keys(wv).sort().join(",") === (MN ? "counted,list_agreed_at,own_height,pool,read" : "counted,list_agreed_at,own_height,read")), JSON.stringify(wt));
  check("W2 the seed counts are the /health rows' own: configured, answered, with their own height", ps.configured === pn.length && ps.answered === pn.filter((n) => n.ok).length && ps.own_height === own, JSON.stringify(ps) + " vs " + pn.length + "/" + own);
  check("W3 the mode follows the counts: two seed heights are seeds_only with no validator read; one is never seeds_only; a reading without a seed height is validators_only",
    (own >= 2 ? wt.mode === "seeds_only" || o.data_quality_reason === "stale" || o.data_quality_reason === "no_observation" : wt.mode !== "seeds_only") && (wt.mode !== "seeds_only" || wv === null)
    && (wt.mode !== "seed_and_validators" || (own === 1 && wv && wv.counted >= 1)) && (wt.mode !== "validators_only" || (own === 0 && wv && wv.counted >= 2 && wv.counted * 2 > wv.own_height)), JSON.stringify(wt));
  check("W4 counted: the heights the reading rests on, none without a reading", wt.counted === (wt.mode === "seeds_only" ? own : wt.mode === "seed_and_validators" ? 1 + wv.counted : wt.mode === "validators_only" ? wv.counted : 0)
    && (wv === null || (wv.counted <= wv.own_height && wv.own_height <= wv.read && wv.read <= 8)), JSON.stringify(wt));
  check("W5 no reading is unknown and insufficient, and a reading is neither: the three go together", (wt.mode === "insufficient") === (o.status === "unknown") && (wt.mode === "insufficient") === (o.data_quality === "insufficient"), wt.mode + " " + o.status + " " + o.data_quality);
  check("W6 a reading that rests on validators says so: risk is not low, a risk factor names it, and validators alone are uncertain", wt.mode === "seeds_only" || wt.mode === "insufficient"
    || (o.risk !== "low" && o.risk_factors.some((f) => /validator/.test(f)) && (wt.mode !== "validators_only" || o.confidence === "uncertain")), JSON.stringify([o.risk, o.risk_factors, o.confidence]));
  const dayOld = (at) => typeof at === "string" && Date.parse(o.observed_at) - Date.parse(at) <= 86400000 && Date.parse(at) <= Date.parse(o.observed_at);
  check("W7 list_agreed_at is a time at most 24 h before the observation; on mainnet no list was agreed, so it is null and the pool's member and qualified times are the ones within 24 h",
    wv === null || (MN ? wv.list_agreed_at === null && wv.pool && [wv.pool.member_at, wv.pool.qualified_at].every((t) => t && dayOld(t.oldest) && dayOld(t.newest)) : dayOld(wv.list_agreed_at)), wv && JSON.stringify([wv.list_agreed_at, wv.pool]));
  check("W8 witnesses carries no key, address, URL or height", !stringsDeep(wt).some((x) => FULL_ID.test(x) || IPV4.test(x) || HOSTPORT.test(x) || /https?:|0x[0-9a-f]{8,}/i.test(x)) && !/\d{5,}/.test(JSON.stringify(wt).replace(/"list_agreed_at":"[^"]*"/, "")), JSON.stringify(wt));
  check("W9 the standstill limit is published, and status obeys it: a reading at or past it is not stable", o.height_standstill_after_seconds === 1800 && health.height_standstill_after_seconds === 1800
    && !(o.status === "stable" && Number.isInteger(o.height_static_seconds) && o.height_static_seconds >= o.height_standstill_after_seconds), o.status + " " + o.height_static_seconds);
  check("W10 /health carries the same witnesses object (the two requests may fall in different rounds: the keys and the seed counts must match)", health.witnesses && Object.keys(health.witnesses).sort().join(",") === "counted,mode,public_seeds,validators"
    && health.witnesses.public_seeds.configured === ps.configured, JSON.stringify(health.witnesses));
  const firstPeer = pn.filter((n) => n.height_source === "first_peer").map((n) => n.name);
  const vgSeeds = (vg.validators || []).filter((v) => v.monitored && firstPeer.includes(v.display));
  check("S35 a first-peer seed has no height in validator_growth", vgSeeds.length === firstPeer.length && vgSeeds.every((v) => v.block === null && v.lag === null && v.sync_pct === null), JSON.stringify(vgSeeds.map((v) => [v.display, v.block])));
  // New peer-listed identities: a window the count does not cover has no figure, and says why; the 1.0 fields stay numbers.
  const fc = vg.first_counted, WIN = ["today", "week", "month"];
  check("G1 validator_growth.first_counted: exactly its keys, each window an integer or null, since an ISO time or null",
    fc && Object.keys(fc).sort().join(",") === "month,note,reason,since,today,week" && WIN.every((w) => fc[w] === null || (Number.isInteger(fc[w]) && fc[w] >= 0))
      && (fc.since === null || !Number.isNaN(Date.parse(fc.since))) && typeof fc.note === "string", JSON.stringify(fc));
  check("G2 each window is covered since its start, or is null with its own gap or count-age reason",
    firstCountedWindowsOk(fc, growthAt, growthSkewMs), JSON.stringify(fc));
  check("G3 the 1.0 today, week and month are numbers, equal to first_counted where it has a figure, and never above the rows counted after the starting set",
    fc && WIN.every((w) => Number.isInteger(vg[w]) && vg[w] >= 0 && vg[w] <= vg.discovered && (fc[w] === null || fc[w] === vg[w])) && vg.today <= vg.week && vg.week <= vg.month, JSON.stringify([vg.today, vg.week, vg.month, fc]));
  const firstTimes = (cat.rows || []).map((r) => Date.parse(r.first_seen)).filter((t) => !Number.isNaN(t));
  check("G4 since is set once an identity is published: one hour after the count's start, which is not later than the earliest first_seen in /catalog",
    firstTimes.length === 0 ? fc.since === null || !Number.isNaN(Date.parse(fc.since)) : fc.since !== null && Date.parse(fc.since) <= Math.min(...firstTimes) + 3600000, JSON.stringify([fc && fc.since, firstTimes.length && new Date(Math.min(...firstTimes)).toISOString()]));
  // SPEC-v7: the on-chain validators read and watch, on /health only, counts only.
  const ocv = health.on_chain_validators, vwt = health.validator_watch;
  const OC_KEYS = "active,first_agreed_as_of,first_agreed_month,first_agreed_reason,first_agreed_since,first_agreed_today,first_agreed_week,listed,min_validator_stake,observed_at,other_status,reason,seeds_agreed,seeds_answered,seeds_configured,state,unstaking";
  const VW_KEYS = "answered_as_listed,answered_as_listed_seeds,answered_no_key,answered_other_key,at_seed_height,distinct_ips_targeted,every_round_last_hour,height_band_blocks,height_not_compared,height_not_reported,interval_seconds,max_rows_per_origin,no_answer,not_dialed,not_dialed_reasons,off_seed_height,origins_dialed,other_key_shared,other_key_shared_origins,reason,reference_height,reference_observed_at,round_at,state,versions,versions_other,watched,window";
  // Mainnet's list has one source, the gateway: three more keys, a state of its own and never "agreed".
  const keysWith = (base, more) => base.split(",").concat(MN ? more : []).sort().join(",");
  check("V1 /health on_chain_validators: exactly the published keys", ocv && Object.keys(ocv).sort().join(",") === keysWith(OC_KEYS, ["latest_block", "listed_by"]), ocv && Object.keys(ocv).sort().join(","));
  check("V2 /health validator_watch: exactly the published keys", vwt && Object.keys(vwt).sort().join(",") === keysWith(VW_KEYS, ["kept_pool"]), vwt && Object.keys(vwt).sort().join(","));
  check("V3 states from the documented sets", ocv && ["pending", MN ? "gateway_reported" : "agreed", "not_agreed", "stale"].includes(ocv.state) && vwt && ["pending", "observed", "no_agreed_list", "read_fault", "stale", "disabled"].includes(vwt.state), ocv && vwt && ocv.state + " / " + vwt.state);
  const ocCounts = ["listed", "active", "unstaking", "other_status", "first_agreed_today", "first_agreed_week", "first_agreed_month", "first_agreed_as_of"];
  const vwCounts = ["watched", "not_dialed", "no_answer", "answered_other_key", "answered_no_key", "answered_as_listed", "every_round_last_hour",
    "origins_dialed", "max_rows_per_origin", "distinct_ips_targeted", "other_key_shared", "other_key_shared_origins", "answered_as_listed_seeds"];
  const LISTED = MN ? "gateway_reported" : "agreed";
  check("V4 a count only in the agreed or observed state (on mainnet: gateway_reported or observed)", ocv && vwt && (ocv.state === LISTED || ocCounts.every((k) => ocv[k] === null)) && (vwt.state === "observed" || vwCounts.every((k) => vwt[k] === null))
    && (ocv.state !== LISTED || (Number.isInteger(ocv.active) && (MN ? ocv.seeds_agreed === null && ocv.listed_by === "gateway" && ocv.latest_block && ocv.latest_block.seeds_agreed >= 2 && ocv.latest_block.named <= ocv.listed : ocv.seeds_agreed >= 2))) && (ocv.min_validator_stake === null || /^\d+$/.test(ocv.min_validator_stake)));
  const vLeaks = stringsDeep([ocv, vwt]).filter((x) => FULL_ID.test(x) || IPV4.test(x) || HOSTPORT.test(x) || /https?:|0x[0-9a-f]{8,}/i.test(x));
  check("V5 neither object carries an address, key, URL or host", vLeaks.length === 0, vLeaks.slice(0, 3).join(", "));
  // SPEC-v7.1: every ACTIVE row in exactly one outcome; the first-agreed windows nest and say why when empty.
  const z = (v) => (Number.isInteger(v) ? v : 0);
  const part = !vwt || vwt.state !== "observed" || (
    z(vwt.not_dialed) + z(vwt.no_answer) + z(vwt.answered_other_key) + z(vwt.answered_no_key) + z(vwt.answered_as_listed) === vwt.watched
    && Object.values(vwt.not_dialed_reasons || {}).reduce((t, n) => t + z(n), 0) === vwt.not_dialed
    && z(vwt.at_seed_height) + z(vwt.off_seed_height) + z(vwt.height_not_reported) + z(vwt.height_not_compared) === vwt.answered_as_listed
    && z(vwt.other_key_shared) <= vwt.answered_other_key && z(vwt.answered_as_listed_seeds) <= vwt.answered_as_listed
    && (vwt.other_key_shared === 0) === (vwt.other_key_shared_origins === 0) && vwt.origins_dialed <= vwt.watched - vwt.not_dialed && Number.isInteger(vwt.distinct_ips_targeted) && vwt.distinct_ips_targeted <= vwt.origins_dialed && (vwt.origins_dialed === 0) === (vwt.distinct_ips_targeted === 0));
  check("V7 validator_watch: every ACTIVE row in exactly one outcome, and each subset inside its set", part, vwt && JSON.stringify(vwt).slice(0, 400));
  const win = ocv ? [ocv.first_agreed_today, ocv.first_agreed_week, ocv.first_agreed_month] : [];
  const nest = win.every((v) => v === null || (Number.isInteger(v) && v >= 0)) && (win.includes(null) ? typeof ocv.first_agreed_reason === "string" && ocv.first_agreed_reason.length > 0 : ocv.first_agreed_reason === null)
    && [[0, 1], [1, 2], [0, 2]].every(([a, b]) => win[a] === null || win[b] === null || win[a] <= win[b])
    && (ocv.first_agreed_since === null || ocv.first_agreed_as_of === null || Date.parse(ocv.first_agreed_since) <= Date.parse(ocv.first_agreed_as_of));
  check("V8 on_chain_validators first-agreed windows: counts or null with a reason, today <= week <= month", ocv && nest, ocv && JSON.stringify(win) + " " + ocv.first_agreed_reason);
  // SPEC-v7.1 F: the full-key check says where that key stands on the agreed list, for that key only.
  // The lookup reads the same round, under the same freshness rule, as /health (a round may land between the reads).
  const h9a = (await get("/health")).body.on_chain_validators;
  const lkOk = await get("/catalog/lookup?key=" + "0x" + createHash("sha256").update("dno-v9-" + Date.now()).digest("hex")), lkBad = await get("/catalog/lookup?key=0x12");
  const h9b = (await get("/health")).body.on_chain_validators;
  const oc9 = lkOk.body && lkOk.body.on_chain;
  const sameRound = (h) => h && oc9 && oc9.state === h.state && oc9.observed_at === h.observed_at && oc9.seeds_agreed === h.seeds_agreed && oc9.reason === h.reason;
  check("V10 /catalog/lookup on_chain comes from the same round as /health's on_chain_validators", sameRound(h9a) || sameRound(h9b), JSON.stringify([oc9, h9a && h9a.observed_at, h9b && h9b.observed_at]));
  check("V9 /catalog/lookup on_chain: a status for a valid key only while there is a list, agreed or on mainnet reported by the gateway (a key nobody listed is not_listed), null for an invalid key, never a key in the answer",
    oc9 && Object.keys(oc9).sort().join(",") === (oc9.state === "gateway_reported" ? "listed_by," : "") + "observed_at,reason,seeds_agreed,seeds_configured,state,status"
    && (oc9.state === LISTED ? oc9.status === "not_listed" : oc9.status === null && typeof oc9.reason === "string")
    && lkBad.body && lkBad.body.valid_key === false && lkBad.body.on_chain === null
    && !/0x[0-9a-f]{64}/i.test(JSON.stringify(lkOk.body)), JSON.stringify([oc9, lkBad.body && lkBad.body.on_chain]));
  check("V6 /organism carries neither", !("on_chain_validators" in o) && !("validator_watch" in o) && !JSON.stringify(o).includes("min_validator_stake"));
  // Site kit: assets under a content hash, cached; every page carries the one header with the locked mark.
  const aboutPage = await get("/about-demos");
  const aboutHtml = typeof aboutPage.body === "string" ? aboutPage.body : "";
  const kitRefs = [...new Set(aboutHtml.match(/\/assets\/(?:site|dno-favicon)-[0-9a-f]{8}\.(?:css|js|png)/g) || [])];
  let kitOk = kitRefs.length === 3;
  for (const a of kitRefs) { const r = await fetch(BASE + a); kitOk = kitOk && r.status === 200 && /immutable/.test(r.headers.get("cache-control") || ""); }
  check("S37 site kit assets are served under a content hash, immutable", kitOk, kitRefs.join(", "));
  const pages = ["/about-demos", "/methodology", "/sources", "/agent", "/criteria", "/commerce", "/commerce/methodology", "/reference", "/timeline", "/docs"];
  const badPages = [];
  for (const pth of pages) {
    const r = await get(pth); const t = typeof r.body === "string" ? r.body : "";
    if (r.status !== 200 || !t.includes('<header class="site-head">') || !t.includes('src="/assets/dno-mark-' + markSha.slice(0, 8) + '.jpg"') || t.includes("<!--dno:") || /cx="50" cy="19"|class="doc-logo"|href="\/dashboard"/.test(t)) badPages.push(pth);
  }
  check("S38 every page: the site header with the locked mark, markers filled, no old mark, no /dashboard link", badPages.length === 0, badPages.join(", "));
  // NAV-REACH served: the footer of every page links every page; nothing is sent to a font host.
  const unreachable = [];
  for (const pth of ["/"].concat(pages)) {
    const t = await get(pth).then((r) => (typeof r.body === "string" ? r.body : ""));
    // The locked homepage and /reading carry the design's own footer, without /reading: New to Demos links that page (NAV-REACH4).
    const locked = pth === "/" || pth === "/reading", fs0 = t.indexOf(locked ? '<footer class="k-site-foot' : '<footer class="site-foot">'), foot = fs0 < 0 ? "" : t.slice(fs0, t.indexOf("</footer>", fs0));
    const about = pth === "/" ? t.slice(t.indexOf('id="about-heading"'), t.indexOf("</main>")) : "";
    const missing = PAGES.filter((q) => !(locked && q === "/reading" ? pth === "/reading" || about.includes('href="/reading"') : foot.includes('href="' + q + '"')));
    if (missing.length || /fonts\.(googleapis|gstatic)\.com/.test(t)) unreachable.push(pth + " → " + (missing.join(" ") || "font host"));
  }
  { const t = await get("/").then((r) => (typeof r.body === "string" ? r.body : ""));
    check("S41 / for readers without JavaScript: the summary, its clock and the reading's agreement are filled once an observation exists", !o.observed_at
      || (t.includes('<p class="summary" id="summary" data-src="api">') && !t.includes('<p class="summary" id="summary" data-src="api">reading</p>') && !t.includes('<span id="obs-at">not read yet</span>') && !/<div data-card="reading_agreement"><p class="k">agreement<\/p><p class="v"><span class="ind" data-tone="pending">/.test(t))); }
  check("S39 every page's footer links every page (the homepage links /reading under New to Demos), and no page loads a font host", unreachable.length === 0, unreachable.join("; "));
  // S4 served: every subpage carries one kicker and one h1 as rendered; on /timeline no condition record is drawn in a severity colour.
  const noKicker = [];
  for (const pth of pages) {
    const t = await get(pth).then((r) => (typeof r.body === "string" ? r.body : ""));
    if (count(t, 'class="doc-kicker"') !== 1 || count(t, "<h1") !== 1) noKicker.push(pth + " kickers " + count(t, 'class="doc-kicker"') + " h1 " + count(t, "<h1"));
  }
  check("S4-6 every subpage, as served: exactly one kicker and one h1", noKicker.length === 0, noKicker.join(", "));
  { const cat = await get("/catalog"); const notes = cat.body && Array.isArray(cat.body.notes) ? cat.body.notes : [];
    check("D3-s /catalog's notes, as served, say 'Not a census of' and the network they are about, and never 'Demos beta'", notes.some((n) => n.includes("Not a census of " + (MN ? "Demos mainnet." : "the public Demos testnet."))) && !notes.some((n) => n.includes(MN ? "testnet" : "mainnet")) && !notes.some((n) => /Demos beta/.test(n)), JSON.stringify(notes).slice(0, 200)); }
  // CF served: once an observation exists, no page's pill says "connecting"; each gives a time, in its text and its name.
  if (o.observed_at) {
    const pillOff = [];
    for (const pth of ["/"].concat(pages)) {
      const t = await get(pth).then((r) => (typeof r.body === "string" ? r.body : ""));
      const m = t.match(/<a class="live" id="live"[^>]*aria-label="as of (\d\d:\d\d:\d\d) UTC: the time of the last completed public observation"[^>]*>(?:<span class="dot"[^>]*><\/span>)<span id="live-text">as of (\d\d:\d\d:\d\d) UTC<\/span><\/a>/);
      if (!m || m[1] !== m[2] || t.includes('<span id="live-text">connecting</span>')) pillOff.push(pth);
    }
    check("CF-6 every page as served, once an observation exists: the pill says 'as of HH:MM:SS UTC' in its text and its name, never 'connecting'", pillOff.length === 0, pillOff.join(", "));
  }
  { const t = await get("/timeline").then((r) => (typeof r.body === "string" ? r.body : ""));
    const condItems = [...t.matchAll(/<div class="tl-item([^"]*)"(?: id="record-INC-[0-9]+" tabindex="-1")?><div class="tl-date">[^<]*<\/div><div class="tl-body"><span class="tl-tag">condition record</g)].map((m) => m[1]);
    check("S4-7 /timeline as served: every condition-record tag is matched with its optional valid record anchor, and no condition record carries a severity class (" + condItems.length + " condition records on the page)",
      condItems.length === count(t, '<span class="tl-tag">condition record</span>') && condItems.every((c) => !/sev-/.test(c)) && !/ style="/.test(t.slice(t.indexOf("<main"), t.indexOf("</main>")))); }
  const kitFiles = [[fontSans, "font/woff2"], [fontMono, "font/woff2"]];
  let filesOk = true;
  for (const [pth, type] of kitFiles) { const r = await fetch(BASE + pth); filesOk = filesOk && r.status === 200 && r.headers.get("content-type") === type && /immutable/.test(r.headers.get("cache-control") || ""); await r.arrayBuffer(); }
  check("S40 the self-hosted fonts are served by content hash, immutable, with their type", filesOk, kitFiles.map((k) => k[0]).join(", "));
  const docs = await get("/docs");
  const docsHtml = typeof docs.body === "string" ? docs.body : "";
  check("S36 /docs prints no full wallet or identity and no /dashboard link", docs.status === 200 && !FULL_ID.test(docsHtml) && !/0x[0-9a-fA-F]{40}\b/.test(docsHtml) && !/href="\/dashboard"/.test(docsHtml));
  // Every endpoint /docs lists is served: up to 7.1.1 it listed GET /signals, which answered 404.
  const listed = [...docsHtml.matchAll(/<dt><code>GET (\/[^<\s]*)<\/code><\/dt>/g)].map((m) => m[1].replace(/&amp;/g, "&").replace(/\?key=0x…$/, "?key=0x" + "ab".repeat(32)));
  const notServed = [];
  for (const pth of listed) { const r = await fetch(BASE + pth); if (r.status !== 200) notServed.push(pth + " " + r.status); await r.arrayBuffer(); }
  check("S36b every GET endpoint /docs lists answers 200", listed.length >= 15 && notServed.length === 0, listed.length + " listed; " + notServed.join(", "));

  const home = await get("/");
  const front = typeof home.body === "string" ? home.body : "";
  // The full reading is served at /reading; the first screen is on both.
  const rp = await get("/reading"), html = typeof rp.body === "string" ? rp.body : "";
  check("S25 / and /reading are filled for readers without JavaScript once an observation exists, with live or stale snapshot state and an absolute observation clock", !o.observed_at || ([front, html].every((x) => /<div class="k-first-screen-card" id="panel" data-state="(?:live|stale)">/.test(x)
    && /<span id="obs-at">Observed \d\d:\d\d:\d\d\u00a0UTC<\/span>/.test(x)) && html.includes('<span id="status-value">' + String(o.status).toUpperCase() + "</span>")));
  // The reading panel has the status, reason and two input tiles; separate validator figures retain their own clocks.
  const cardHtml = html.slice(html.indexOf('id="panel"'), html.indexOf('<p class="bound">', html.indexOf('id="panel"')));
  // The card's second line says what status is made of in this observation (1.2): the seeds; one seed and the validators
  // standing in; validators alone; or, when validators were read and gave no reading, that status is unknown. The page
  // and /organism may be a round apart, so any of the endings the two rounds' modes allow is accepted.
  const hw = (await get("/health")).body.witnesses || {};
  check("S25b the reading-input tiles and separate validator figures for readers without JavaScript: all filled, count clocks and status basis retained; no 'nodes aligned'",
    !o.observed_at || panelNoJsOk(html, health, [wt, hw]), cardHtml.slice(0, 600));
  // W1 served twins (H54–H57 run the same expectations statically on the captures).
  { const b = belowPanel(html);
    check("S42 W1-2 /reading for readers without JavaScript once an observation exists: the served countdown and no value below the panel left 'reading'; script-only values marked",
      !o.observed_at || (/<span id="countdown">served \d\d:\d\d:\d\d UTC · not refreshing<\/span>/.test(html) && !html.includes(">first read in progress<") && !/>reading</.test(b) && / data-nojs>shown with JavaScript</.test(b)), (b.match(/>reading<|data-nojs/g) || []).length);
    check("S43 W1-3 served /docs says the /version commit need not be the running code", docsHtml.includes(W1.docs));
    check("S44 W1-1/2/6 the served /reading carries the new fine print, note and glossary, not the old ones", html.includes(W1.fine) && html.includes(W1.note) && html.includes(MN ? W1.glossaryMainnet : W1.glossary) && !html.includes(MN ? W1.glossary : W1.glossaryMainnet) && !html.includes("DNO counts ACTIVE and UNSTAKING rows")); }
  // W2 served twins (H60 to H63 and src/site-meta.test.mjs run the same expectations statically).
  { const pages = await Promise.all(SITE_ROUTES.map(async (r) => [r, await get(r, { Accept: "text/html" })]));
    const pageBad = pages.filter(([r, p]) => p.status !== 200 || typeof p.body !== "string" || !w2HeadOk(p.body, r));
    check("S45 W2-1 all 12 served pages carry one description, canonical and og:url on the public origin, og:title their own <title>, the share card and a large card", pages.length === 12 && pageBad.length === 0, pageBad.map(([r, p]) => r + ":" + p.status).join(", "));
    const head0 = typeof pages[0][1].body === "string" ? pages[0][1].body : "";
    const card = (head0.match(/<meta property="og:image" content="https:\/\/demos-oracle\.com(\/assets\/dno-share-[0-9a-f]{8}\.jpg)">/) || [])[1] || "/missing";
    const touch = (head0.match(/<link rel="apple-touch-icon" sizes="180x180" href="(\/assets\/dno-touch-icon-[0-9a-f]{8}\.png)">/) || [])[1] || "/missing";
    const cr = await fetch(BASE + card), tr = await fetch(BASE + touch);
    const cb = Buffer.from(await cr.arrayBuffer()), tb = Buffer.from(await tr.arrayBuffer());
    check("S46 W2-2/3 the share card and the touch icon the tags name are served: a JPEG and a PNG, cached as immutable, their bytes matching their hash",
      cr.status === 200 && cr.headers.get("content-type") === "image/jpeg" && /immutable/.test(cr.headers.get("cache-control") || "") && cb[0] === 0xff && cb[1] === 0xd8
      && card.includes("-" + createHash("sha256").update(cb).digest("hex").slice(0, 8) + ".")
      && tr.status === 200 && tr.headers.get("content-type") === "image/png" && touch.includes("-" + createHash("sha256").update(tb).digest("hex").slice(0, 8) + "."), card + " " + cr.status + " " + touch + " " + tr.status);
    const sm = await get("/sitemap.xml"), locs = [...String(sm.body).matchAll(/<loc>([^<]*)<\/loc>/g)].map((m) => m[1]);
    check("S47 W2-4 /sitemap.xml lists the 12 pages on the public origin, as XML, with no date", sm.status === 200 && /^application\/xml/.test(sm.headers.get("content-type") || "") && locs.length === 12 && SITE_ROUTES.every((r) => locs.includes(PUBLIC_ORIGIN + r)) && !/lastmod/.test(String(sm.body)), sm.status + " " + locs.length);
    const ir = await fetch(BASE + "/favicon.ico"), ib = Buffer.from(await ir.arrayBuffer()), ar = await fetch(BASE + "/apple-touch-icon.png");
    check("S48 W2-3 /favicon.ico is an ICO (one entry, a PNG inside) and /apple-touch-icon.png a PNG",
      ir.status === 200 && ir.headers.get("content-type") === "image/x-icon" && ib.length > 22 && ib.readUInt16LE(2) === 1 && ib.readUInt16LE(4) === 1 && ib.readUInt32LE(18) === 22 && ib.readUInt32BE(22) === 0x89504e47
      && ar.status === 200 && ar.headers.get("content-type") === "image/png", ir.status + " " + ar.status);
    const nfH = await get("/no-such-page-w2", { Accept: "text/html,application/xhtml+xml,*/*;q=0.8" }), nfJ = await get("/no-such-page-w2", { Accept: "application/json" }), nfA = await get("/no-such-page-w2");
    check("S49 W2-5 an address nothing serves: a browser gets a 404 page in the site shell, not for indexing; every other client the JSON it always had; both vary on Accept",
      nfH.status === 404 && /^text\/html/.test(nfH.headers.get("content-type") || "") && typeof nfH.body === "string" && nfH.body.includes("<h1>Page not found</h1>") && nfH.body.includes('<meta name="robots" content="noindex">') && nfH.body.includes('class="site-head"')
      && nfJ.status === 404 && nfJ.body && nfJ.body.error === "Not found. Try /docs for API documentation." && nfA.status === 404 && nfA.body && nfA.body.error === "Not found. Try /docs for API documentation."
      && /Accept/.test(nfH.headers.get("vary") || "") && /Accept/.test(nfJ.headers.get("vary") || ""), nfH.status + " " + nfJ.status + " " + nfA.status);
    const dH = await get("/dashboard", { Accept: "text/html,application/xhtml+xml,*/*;q=0.8" }), hJ = await get("/history");
    check("S50 W2-5 the fleet-only routes on the public listener answer exactly as an unknown address does, as a page and as JSON", dH.status === 404 && dH.body === nfH.body && hJ.status === 404 && JSON.stringify(hJ.body) === JSON.stringify(nfA.body), dH.status + " " + hJ.status);
    // Share-fix served twins (H64 to H68 run the same expectations statically).
    const ref = await get("/reference", { Accept: "text/html" }), about = await get("/about-demos", { Accept: "text/html" });
    const refBody = typeof ref.body === "string" ? ref.body : "", fxSec = refBody.slice(refBody.indexOf('id="fixnet"'), refBody.indexOf("Peer-listed identities</h2>"));
    // No section at all when no fixnet probe ran (the agent's own rule); when one ran, the sentence or a table with rows.
    check("S51 S1 served /reference: the fixnet section is absent, the one sentence, or a table with rows; never an empty table", ref.status === 200
      && (!refBody.includes('id="fixnet"') || (fxSec.includes('id="fixnet-empty"') ? !fxSec.includes("<table") : /<tbody><tr>/.test(fxSec))), fxSec.slice(0, 200));
    const aboutBody = typeof about.body === "string" ? about.body : "";
    check("S52 B1 served /about-demos uses the list's words and never says DNO counts UNSTAKING rows; every served page carries the independence line", about.status === 200 && aboutBody.includes(SF.listWords) && !SF.oldUnstaking.some((re) => re.test(aboutBody))
      && (!MN || /<b>Validator list\.<\/b> It comes from one source, the Demos team's public gateway\.[^<]*never agreed/.test(aboutBody))
      // On the locked homepage and /reading the design puts the line in the footer (H65).
      && pages.every(([r, p]) => typeof p.body === "string" && (r === "/" || r === "/reading" ? count(p.body, SF.indepLocked) === 1 : p.body.includes(SF.indep))));
    check("S53 L7 the JSON 404 is not kept by a cache either", nfJ.status === 404 && /no-store/.test(nfJ.headers.get("cache-control") || ""), nfJ.headers.get("cache-control"));
  }
  const mk = await fetch(BASE + "/assets/dno-mark-" + markSha.slice(0, 8) + ".jpg");
  const mkBytes = Buffer.from(await mk.arrayBuffer());
  check("S26 the mark asset is served byte-for-byte, cached", mk.status === 200 && mk.headers.get("content-type") === "image/jpeg" && /immutable/.test(mk.headers.get("cache-control") || "") && createHash("sha256").update(mkBytes).digest("hex") === markSha);
} catch (e) {
  check("S0 served layer reachable at " + BASE, false, e.message);
}

console.log("\n[" + TAG + "] " + passed + " passed, " + failed + " failed");
if (failed) process.exit(1);
