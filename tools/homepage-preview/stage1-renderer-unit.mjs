// Offline checks of the real, bounded server renderers. No application import,
// database, wallet, network or browser. Layout and complete runtime routes need
// the separate browser/served checks.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";
import { createHash } from "node:crypto";
import vm from "node:vm";
import { kitAssets, STAGE1_SCENARIOS } from "./inputs.mjs";
import { loadStage1Scenario } from "./stage1-fixtures.mjs";
import { fixturePage } from "./fixture-pages.mjs";
import * as HOME_LOCK from "../../src/home-lock.mjs";

const root = join(dirname(fileURLToPath(import.meta.url)), "..", "..");
const home = readFileSync(join(root, "homepage.html"), "utf8"), readingMain = readFileSync(join(root, "reading.html"), "utf8");
const agent = readFileSync(join(root, "src", "agent.mjs"), "utf8");
const assets = kitAssets(root);
const escape = s => String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&#39;");
const contents = (html, id) => html.match(new RegExp('<[^>]+id="' + id + '"[^>]*>([\\s\\S]*?)</(?:p|span)>'))?.[1];
const bodyTag = html => html.match(/<body\b[^>]*>/)?.[0] || "";
const hasObservation = o => o.data_quality_reason !== "no_observation" && typeof o.observed_at === "string" && !!o.observed_at && Number.isFinite(Date.parse(o.observed_at));
const unknownObservationTime = o => o.data_quality_reason !== "no_observation" && typeof o.observed_at === "string" && !!o.observed_at && !Number.isFinite(Date.parse(o.observed_at));
const isStale = o => o.data_quality_reason === "stale" || hasObservation(o)
  && (!Number.isFinite(o.staleness_seconds) || o.staleness_seconds > 300);
const cardValue = (html, key) => html.match(new RegExp('<div data-card="' + key + '">[\\s\\S]*?<span class="val">([^<]*)</span>'))?.[1];
let passed = 0;
// The first screen is served on the homepage and on /reading; the six fields and Explain on /reading alone, where the homepage has none.
const PAGES = ["/", "/reading"];
const fullOnly = (page, html, id, want) => assert.equal(contents(html, id), page === "/reading" ? want : undefined, page + " " + id);
const check = (name, fn) => { fn(); passed++; console.log("  ok   " + name); };
const disclosureOf = (counted) => counted + " public validators stood in for a missing seed in this reading. DNO does not check who runs them. XM33, who builds DNO, runs a validator that can be one of them.", disclosure = disclosureOf(4);   // the fixture seed_and_validators counts four

for (const page of PAGES) for (const scenario of STAGE1_SCENARIOS) {
  const name = "[" + page + "] " + scenario, fx = loadStage1Scenario(root, scenario);
  const html = fixturePage(root, page, fx, assets, { noJs: true });
  check(name + ": served summary is exact and outside native Explain", () => {
    assert.equal(contents(html, "summary"), escape(fx.organism.summary));
    if (page === "/reading") assert(html.indexOf('id="summary"') < html.indexOf('<details class="explain"')); else assert(!html.includes('<details class="explain"'));
  });
  check(name + ": no-JS clock is absolute and says not refreshing", () => {
    const o = fx.organism;
    assert.equal(contents(html, "obs-at"), hasObservation(o) ? "Observed " + o.observed_at.slice(11,19) + "\u00a0UTC" : unknownObservationTime(o) ? "Observation time not reported" : "No observation time");
    assert.match(contents(html, "countdown"), /^served \d\d:\d\d:\d\d UTC · not refreshing$/);
    assert(!/LIVE[ ·]*\d/.test(html.slice(0, html.indexOf("<script"))));
  });
  check(name + ": operator disclosure follows this reading's basis", () => {
    const expected = typeof fx.organism.observed_at === "string" && !!fx.organism.observed_at && fx.organism.data_quality_reason !== "no_observation"
      && ["seed_and_validators", "validators_only"].includes(fx.organism.witnesses?.mode);
    assert.equal(contents(html, "fallback-disclosure"), expected ? disclosureOf(fx.organism.witnesses.validators.counted) : "");
  });
  if (page === "/reading") check(name + ": source context keeps a real witness-rule link visible only for a validator-fallback basis", () => {
    const opening = html.match(/<p class="seeds-cap" id="ctx-witness-rule"[^>]*>/)?.[0];
    assert(opening, "static witness-rule link marker missing");
    assert.equal(!opening.includes(" hidden"), ["seed_and_validators", "validators_only"].includes(fx.organism.witnesses?.mode));
    assert.equal(contents(html, "ctx-witness-rule"), '<a href="/methodology#witnesses">How validators stand in</a>');
  });
  check(name + ": served condition count has no invented record date", () => {
    const n = fx.organism.active_public_conditions;
    const actual = contents(html, "opening-conditions");
    assert.equal(actual, Number.isInteger(n) && n > 0 ? n + " condition record" + (n === 1 ? "" : "s") + ' reported open in this ' + (isStale(fx.organism) || !hasObservation(fx.organism) ? "snapshot" : "reading") + '. <a href="/timeline">Timeline</a>.' : "");
  });
  check(name + ": no-JS stale and invalid-time snapshots are marked for neutral lamp styling before hydration", () => {
    const neutral = isStale(fx.organism) || unknownObservationTime(fx.organism);
    assert.equal(bodyTag(html).includes('data-reading-snapshot="true"'), neutral);
    assert.equal(bodyTag(html).includes('data-health-snapshot="true"'), neutral, "SSR agreement is filled from the same canonical reading");
  });
  check(name + ": history wording labels the headline only; the summary and all six published field values remain raw", () => {
    const o = fx.organism, status = o.status || "unknown";
    assert.equal(contents(html, "band-status"), isStale(o) && status !== "unknown" ? "Was " + status : status);
    fullOnly(page, html, "status-value", status.toUpperCase());
    fullOnly(page, html, "x-status", status); fullOnly(page, html, "xw-status", status);
    if (page === "/reading") for (const [card, field] of [["trend", "trend"], ["risk", "risk"], ["confidence", "confidence"], ["data_quality", "data_quality"], ["reading_agreement", "agreement"]]) {
      assert.equal(cardValue(html, card), o[field]);
      assert(html.includes('<span data-whyv="' + card + '">' + o[field] + '</span>'));
    }
    assert.equal(contents(html, "summary"), escape(o.summary));
  });
}

for (const page of PAGES) for (const observedAt of ["not-an-observation-time", "2026-99-99T12:00:00Z", " "]) {
  check("[" + page + "] N1 " + JSON.stringify(observedAt) + ": a reported but invalid time is an age-unknown neutral snapshot, with COPY13 retained", () => {
    const fx = loadStage1Scenario(root, "seed_and_validators");
    Object.assign(fx.organism, { observed_at: observedAt, active_public_conditions: 1 });
    const html = fixturePage(root, page, fx, assets, { noJs: true });
    const header = html.match(/<a\b[^>]*\bid="live"[^>]*>/)?.[0];
    assert.equal(contents(html, "live-text"), "AGE UNKNOWN");
    assert.match(header, /data-state="unknown"/);
    assert.match(header, /aria-label="The public observation time is invalid; its age is unknown\."/);
    assert.equal(contents(html, "obs-at"), "Observation time not reported");
    assert.match(html, /<div class="k-first-screen-card" id="panel" data-state="unknown-age">/);
    assert.match(bodyTag(html), /data-reading-snapshot="true"/); assert.match(bodyTag(html), /data-health-snapshot="true"/);
    assert.equal(contents(html, "fallback-disclosure"), disclosure);
    assert.equal(contents(html, "summary"), escape(fx.organism.summary));
    fullOnly(page, html, "status-value", fx.organism.status.toUpperCase());
    assert.equal(contents(html, "band-status"), fx.organism.status);
    assert.equal(contents(html, "opening-conditions"), '1 condition record reported open in this snapshot. <a href="/timeline">Timeline</a>.');
  });
}
for (const page of PAGES) for (const [label, change] of [["missing time", { observed_at: undefined }], ["null time", { observed_at: null }], ["empty time", { observed_at: "" }],
  ["no observation with invalid text", { observed_at: "not-an-observation-time", data_quality_reason: "no_observation" }],
  ["no observation with a valid timestamp", { data_quality_reason: "no_observation" }]]) {
  check("[" + page + "] N1 " + label + ": no completed observation keeps the existing not-observed wording", () => {
    const fx = loadStage1Scenario(root, "seed_and_validators"); Object.assign(fx.organism, change);
    const html = fixturePage(root, page, fx, assets, { noJs: true });
    const header = html.match(/<a\b[^>]*\bid="live"[^>]*>/)?.[0];
    assert.equal(contents(html, "live-text"), "not observed");
    assert.match(header, /aria-label="not observed: no public observation has completed yet"/);
    assert.equal(contents(html, "obs-at"), "No observation time");
    assert.match(html, /<div class="k-first-screen-card" id="panel" data-state="no-observation">/);
    assert.equal(contents(html, "fallback-disclosure"), "");
    assert.equal(contents(html, "summary"), escape(fx.organism.summary));
  });
}
for (const page of PAGES) for (const age of [12, 301]) {
  check("[" + page + "] N1 valid timestamp at " + age + "s: absolute header and clock behavior stay unchanged", () => {
    const fx = loadStage1Scenario(root, "seed_and_validators"); fx.organism.staleness_seconds = age;
    const html = fixturePage(root, page, fx, assets, { noJs: true }), at = fx.organism.observed_at.slice(11,19);
    assert.equal(contents(html, "live-text"), "as of " + at + " UTC");
    assert.equal(contents(html, "obs-at"), "Observed " + at + "\u00a0UTC");
    assert.match(html, new RegExp('<div class="k-first-screen-card" id="panel" data-state="' + (age > 300 ? "stale" : "live") + '">'));
    assert.equal(bodyTag(html).includes('data-reading-snapshot="true"'), age > 300);
    assert.equal(bodyTag(html).includes('data-health-snapshot="true"'), age > 300);
    assert.equal(contents(html, "fallback-disclosure"), disclosure);
  });
}

for (const page of PAGES) for (const status of ["stable", "degraded", "unstable", "unknown"]) {
  check("[" + page + "] no-JS aged " + status + ": only non-unknown headlines are historical and raw status remains unchanged", () => {
    const fx = loadStage1Scenario(root, "seed_and_validators"); fx.organism.status = status; fx.organism.staleness_seconds = 301;
    const html = fixturePage(root, page, fx, assets, { noJs: true });
    assert.equal(contents(html, "band-status"), status === "unknown" ? "unknown" : "Was " + status);
    fullOnly(page, html, "status-value", status.toUpperCase());
    assert.equal(contents(html, "summary"), escape(fx.organism.summary));
  });
}

for (const page of PAGES) check("[" + page + "] summary escapes markup without losing source text", () => {
  const fx = loadStage1Scenario(root, "insufficient"); fx.organism.summary = '<img src=x onerror="bad()"> & explanation';
  assert.equal(contents(fixturePage(root, page, fx, assets, { noJs: true }), "summary"), escape(fx.organism.summary));
});

for (const route of ["/reading", "/sources", "/methodology", "/criteria", "/about-demos", "/agent", "/commerce", "/commerce/methodology", "/timeline", "/docs", "/reference"]) {
  check(route + ": actual shared shell has the five adopted destinations", () => {
    const html = fixturePage(root, route, loadStage1Scenario(root, "conditions_three"), assets);
    const nav = html.match(/<nav[^>]*aria-label="Primary"[\s\S]*?<\/nav>/)?.[0];
    assert(nav, "Primary navigation missing");
    const links = [...nav.matchAll(/<a[^>]*href="([^"]+)"[^>]*>([^<]+)<\/a>/g)].map(m => [m[1], m[2]]);
    assert.deepEqual(links, [["/", "Reading"], ["/timeline", "Timeline"], ["/methodology", "Methodology"], ["/about-demos", "About Demos"], ["/docs", "Developers"]]);
  });
}

check("condition Timeline links target stable, keyboard-focusable record anchors", () => {
  const fx = loadStage1Scenario(root, "conditions_three");
  const html = fixturePage(root, "/timeline", fx, assets);
  for (const row of fx.incidents.incidents) assert(html.includes('id="record-' + row.id + '" tabindex="-1"'));
});
check("record anchors accept zero-padded IDs and exclude arbitrary attribute text", () => {
  const declaration = agent.match(/function timelineRecordAnchor\(id\) \{[^\n]+\}/)?.[0];
  assert(declaration);
  const anchor = new Function(declaration + "\nreturn timelineRecordAnchor;")();
  assert.equal(anchor("INC-0009"), "record-INC-0009");
  for (const value of ['INC-1" onclick="bad()', "INC-x", null, 9]) assert.equal(anchor(value), null);
});

// Test the exact client opening function independently of browser geometry. Its
// separately timed inputs are controlled; the age algorithm has its own suite.
const start = home.indexOf("  function renderOpeningBasis() {");
const end = home.indexOf("  function renderConditions() {", start);
assert(start >= 0 && end > start);
const focusHelper = home.match(/function rebuildKeepingFocus\(host, build\) \{[\s\S]*?\n  \}/)?.[0];
assert(focusHelper, "bounded focus helper missing");
function clientOpening(fx, options = {}) {
  const nodes = new Map();
  const receiptClockReads = [];
  const document = { activeElement: null };
  class Node {
    constructor(attrs = {}) { Object.assign(this, attrs); this.parts = []; this.dataset = {}; this.parentNode = null; }
    get children() { return this.parts.filter(p => p instanceof Node); }
    get firstElementChild() { return this.children[0] || null; }
    get firstChild() { return this.parts[0] || null; }
    get isConnected() { return !!this.root || !!this.parentNode?.isConnected; }
    contains(node) { return this === node || this.children.some(n => n.contains(node)); }
    matches(selector) { return selector === "a[href]" && this.tag === "a" && this.href != null; }
    querySelector(selector) {
      const href = selector.match(/^a\[href="([^"]*)"\]$/)?.[1];
      return this.children.flatMap(n => [n, n.querySelector(selector)]).find(n => n && n.tag === "a" && (selector === "a" || n.href === href)) || null;
    }
    append(...values) { for (const value of values) { if (value instanceof Node) value.parentNode = this; this.parts.push(value); } }
    replaceChildren(...values) {
      for (const child of this.children) {
        if (document.activeElement && child.contains(document.activeElement)) document.activeElement = null;
        child.parentNode = null;
      }
      this.parts = []; this.append(...values);
    }
    setAttribute(key, value) { this[key] = String(value); }
    getAttribute(key) { return this[key] ?? null; }
    focus() { document.activeElement = this; }
    get textContent() { return this.parts.map(p => typeof p === "string" ? p : p.textContent).join(""); }
    set textContent(value) { this.replaceChildren(String(value)); }
  }
  const get = id => { if (!nodes.has(id)) nodes.set(id, new Node({ root: true })); return nodes.get(id); };
  const at = Date.parse(fx.organism.observed_at), receipt = 1000000;
  const reads = { organism: { data: fx.organism, at: receipt, error: options.organismError || null },
    incidents: { data: fx.incidents, at: options.incidentReceipt ?? receipt + 1, error: fx.failures.incidents ? "failed" : null } };
  const context = { reads, HOME_LOCK, MAINNET: false, paused: !!options.paused, $: get, document, CSS: { escape: value => value },
    parseTime: value => typeof value === "string" && Number.isFinite(Date.parse(value)) ? Date.parse(value) : null,
    observationAge: () => Object.hasOwn(options, "ageMs") ? options.ageMs : Number.isFinite(at) ? fx.organism.staleness_seconds * 1000 : null,
    activeRows: () => ({ conditions: fx.incidents.incidents.filter(r => r.kind === "condition" && r.status === "active") }),
    setText: (node, text) => { node.textContent = text; },
    stamp: value => new Date(value).toISOString(), clock: value => { receiptClockReads.push(value); return new Date(value).toISOString(); },
    el: (tag, attrs = {}) => { const n = new Node({ tag, ...attrs }); n.textContent = attrs.text || ""; return n; } };
  let servedLink;
  if (options.servedLinkFocused) {
    servedLink = new Node({ tag: "a", href: "/timeline" }); servedLink.textContent = "Timeline";
    get("opening-conditions").append("1 condition record open. ", servedLink, "."); servedLink.focus();
  }
  vm.runInNewContext(focusHelper + "\n" + home.slice(start, end) + "\nrenderOpeningBasis();", context, { timeout: 1000 });
  return { disclosure: get("fallback-disclosure"), conditions: get("opening-conditions"), reads, document, context, servedLink, receiptClockReads,
    render: () => vm.runInNewContext("renderOpeningBasis();", context, { timeout: 1000 }) };
}
for (const name of ["seeds_only", "seed_and_validators", "validators_only", "insufficient", "stale", "no_observation", "invalid_timestamp", "future_timestamp"]) {
  check(name + ": client disclosure follows the displayed snapshot's basis", () => {
    const result = clientOpening(loadStage1Scenario(root, name)).disclosure;
    const fx = loadStage1Scenario(root, name);
    const expected = typeof fx.organism.observed_at === "string" && !!fx.organism.observed_at && fx.organism.data_quality_reason !== "no_observation"
      && ["seed_and_validators", "validators_only"].includes(fx.organism.witnesses?.mode);
    assert.equal(!result.hidden, expected); assert.equal(result.textContent, expected ? disclosureOf(fx.organism.witnesses.validators.counted) : "");
  });
}
for (const [label, options] of [["paused", { paused: true }], ["failed organism read", { organismError: "failed" }], ["stale snapshot", { ageMs: 301000 }], ["age unknown", { ageMs: null }]]) {
  check(label + ": client retains the exact operator-possibility disclosure for a displayed validator-based snapshot", () => {
    const result = clientOpening(loadStage1Scenario(root, "seed_and_validators"), options).disclosure;
    assert.equal(result.hidden, false); assert.equal(result.textContent, disclosure);
  });
}
for (const [label, change] of [["missing observation time", { observed_at: undefined }], ["null observation time", { observed_at: null }], ["empty observation time", { observed_at: "" }],
  ["no completed observation", { data_quality_reason: "no_observation" }]]) {
  check(label + ": client hides fallback disclosure even if an inconsistent payload carries a fallback mode", () => {
    const fx = loadStage1Scenario(root, "seed_and_validators"); Object.assign(fx.organism, change);
    const result = clientOpening(fx).disclosure;
    assert.equal(result.hidden, true); assert.equal(result.textContent, "");
  });
}
for (const name of ["conditions_one", "conditions_three", "conditions_failed", "conditions_mismatch", "conditions_resolved", "conditions_count_missing"]) {
  check(name + ": client keeps the published count and limits record dates", () => {
    const fx = loadStage1Scenario(root, name), result = clientOpening(fx).conditions;
    const n = fx.organism.active_public_conditions;
    assert.equal(result.hidden, n == null);
    if (n == null) return;
    assert.match(result.textContent, new RegExp("^" + n + " condition records? reported open"));
    const dated = ["conditions_one", "conditions_three"].includes(name);
    assert.equal(/record dated/i.test(result.textContent), dated);
    const link = result.parts.find(p => p && p.tag === "a");
    assert.equal(link.href, dated ? "/timeline#record-INC-" + (name === "conditions_three" ? "900003" : "900001") : "/timeline");
  });
}
for (const [label, options] of [["paused", { paused: true }], ["failed organism read", { organismError: "failed" }], ["stale snapshot", { ageMs: 301000 }], ["older record response", { incidentReceipt: 999999 }]]) {
  check(label + ": count remains but record date is not attached", () => {
    const result = clientOpening(loadStage1Scenario(root, "conditions_one"), options).conditions;
    assert.match(result.textContent, /^1 condition record reported open/);
    assert(!/record dated/i.test(result.textContent));
  });
}
check("record dated after the observation is not attached", () => {
  const fx = loadStage1Scenario(root, "conditions_one"); fx.incidents.incidents[0].startedAt = new Date(Date.parse(fx.organism.observed_at) + 1).toISOString();
  assert(!/record dated/i.test(clientOpening(fx).conditions.textContent));
});
check("duplicate record IDs do not satisfy the published record count", () => {
  const fx = loadStage1Scenario(root, "conditions_three"); fx.incidents.incidents[1].id = fx.incidents.incidents[0].id;
  assert(!/record dated/i.test(clientOpening(fx).conditions.textContent));
});
check("dated condition context distinguishes the incidents response without inventing a visitor receipt clock", () => {
  const view = clientOpening(loadStage1Scenario(root, "conditions_three"), { incidentReceipt: Date.UTC(2100, 0, 1) });
  assert.match(view.conditions.textContent, /Oldest record dated/);
  assert.match(view.conditions.textContent, /\/incidents|separate/i);
  assert.doesNotMatch(view.conditions.textContent, /Details read \d|2100|outage started/i);
  assert.deepEqual(view.receiptClockReads, []);
});
check("the witness-rule destination is an existing substantive methodology anchor", () => {
  assert(readFileSync(join(root, "methodology.html"), "utf8").includes('<section id="witnesses">'));
});
const sourceContextStart = home.indexOf("  function renderSourceContext(o) {");
const sourceContextEnd = home.indexOf("  function renderWhy(o) {", sourceContextStart);
assert(sourceContextStart >= 0 && sourceContextEnd > sourceContextStart);
check("repeated source-context updates preserve the static witness link while updating the full count qualification", () => {
  const caption = { textContent: "", hidden: true }, anchor = { href: "/methodology#witnesses", textContent: "How validators stand in" };
  const witness = { parts: [anchor], hidden: true, get textContent() { return this.parts.map(p => typeof p === "string" ? p : p.textContent).join(""); }, set textContent(value) { this.parts = [String(value)]; } };
  const render = new Function("$", "isNum", "fmtInt", "setText", "ON_READING", home.slice(sourceContextStart, sourceContextEnd) + "\nreturn renderSourceContext;")(
    id => id === "ctx-cap" ? caption : id === "ctx-witness-rule" ? witness : assert.fail("unexpected source-context node: " + id),
    n => typeof n === "number" && Number.isFinite(n), n => n.toLocaleString("en-US"), (node, text) => { node.textContent = text; }, true);
  for (const [mode, counted, read, visible, text] of [
    ["seed_and_validators", 2, 4, true, "4 validators were read; 2 were counted for this reading. The validators counted here are not the total validator population."],
    ["validators_only", 1, 1, true, "1 validator was read; 1 was counted for this reading. The validators counted here are not the total validator population."],
    ["seeds_only", 0, 0, false, ""], ["insufficient", 0, 0, false, ""],
    ["validators_only", 3, 5, true, "5 validators were read; 3 were counted for this reading. The validators counted here are not the total validator population."]
  ]) {
    render({ witnesses: { mode, validators: { counted, read } } });
    assert.equal(witness.parts[0], anchor); assert.equal(anchor.href, "/methodology#witnesses"); assert.equal(anchor.textContent, "How validators stand in");
    assert.equal(witness.hidden, !visible);
    assert.equal(caption.hidden, counted === 0);
    assert.equal(caption.textContent, text);
  }
});
const findLink = node => node.tag === "a" ? node : node.children.map(findLink).find(Boolean);
check("the first client opening render reuses the served Timeline link and restores its focus", () => {
  const view = clientOpening(loadStage1Scenario(root, "conditions_one"), { servedLinkFocused: true });
  assert.equal(findLink(view.conditions), view.servedLink);
  assert.equal(view.document.activeElement, view.servedLink);
  assert.equal(view.servedLink.isConnected, true);
});
check("repeated opening renders retain the actual focused Timeline link node", () => {
  const view = clientOpening(loadStage1Scenario(root, "conditions_one"));
  const link = findLink(view.conditions);
  assert(link); link.focus();
  for (let i = 0; i < 5; i++) {
    view.render();
    assert.equal(findLink(view.conditions), link, "unchanged render replaced the link node");
    assert.equal(view.document.activeElement, link, "unchanged render lost link focus");
    assert.equal(link.isConnected, true, "focused link was detached");
  }
});
check("condition details can change to snapshot context while preserving the focused Timeline link node", () => {
  const view = clientOpening(loadStage1Scenario(root, "conditions_one"));
  const link = findLink(view.conditions);
  assert.match(link.href, /^\/timeline#record-INC-/); link.focus();
  view.context.paused = true; view.render();
  assert.equal(findLink(view.conditions), link);
  assert.equal(view.document.activeElement, link); assert.equal(link.isConnected, true);
  assert.equal(link.href, "/timeline");
  assert.match(view.conditions.textContent, /this snapshot/);
  assert.doesNotMatch(view.conditions.textContent, /record dated/i);
  view.context.paused = false; view.render();
  assert.equal(findLink(view.conditions), link); assert.equal(view.document.activeElement, link);
  assert.match(link.href, /^\/timeline#record-INC-/);
});
console.log(`\nSTAGE1_RENDERER_UNIT: ${passed} passed, 0 failed`);
for (const [name, data] of [["homepage.html", home], ["reading.html", readingMain], ["src/agent.mjs", agent]]) console.log(name + " sha256 " + createHash("sha256").update(data).digest("hex"));
