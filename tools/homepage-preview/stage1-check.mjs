// Stage 1 browser acceptance. Fixture-only: no agent runtime, SDK, database or
// outbound requests. Run separately from check.mjs after an implementation exists.
//   node tools/homepage-preview/stage1-check.mjs
// Requires the package's Playwright dependency and Chromium (or CHROME).
import { createServer } from "node:http";
import { seriesFixture } from "./series-fixture.mjs";
import { readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { kitAssets } from "./inputs.mjs";
import { loadStage1Scenario, STAGE1_SCENARIOS } from "./stage1-fixtures.mjs";
import { fixturePage } from "./fixture-pages.mjs";
import { countWords } from "./word-budget.mjs";
const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..", "..");
const ASSETS = kitAssets(ROOT);
const VIEWS = [{ width: 1265, height: 720 }, { width: 768, height: 900 }, { width: 375, height: 844 }, { width: 320, height: 844 }];
const OPENING_CASES = STAGE1_SCENARIOS;
const ROUTES = ["/", "/reading", "/sources", "/methodology", "/criteria", "/reference", "/timeline", "/commerce", "/commerce/methodology", "/about-demos", "/agent", "/docs"];
const disclosure = () => current.organism.witnesses.validators.counted + " public validators stood in for a missing seed in this reading. DNO does not check who runs them. XM33, who builds DNO, runs a validator that can be one of them.";
// The first screen (state, reason, clocks, pause, disclosure, conditions) is on both pages, run by one script: every case of it runs on
// both. What only /reading holds (the six fields, the median, the witness rule's link, Refresh) is checked there.
const PAGES = ["/", "/reading"];
let PAGE = "/reading";
let current = loadStage1Scenario(ROOT, "seeds_only"), passed = 0, failed = 0, incomplete = 0;
let responseDelayMs = {};
const pendingResponses = new Set();
const results = [];
function check(name, condition, detail = "") {
  name = "[" + PAGE + "] " + name;
  const ok = !!condition; ok ? passed++ : failed++;
  results.push({ name, result: ok ? "PASS" : "FAIL", detail: String(detail).slice(0, 500) });
  console.log((ok ? "  ok   " : "  FAIL ") + name + (!ok && detail ? " — " + String(detail).slice(0, 300) : ""));
}
const server = createServer((req, res) => {
  const path = new URL(req.url, "http://127.0.0.1").pathname;
  if (ASSETS[path]) { res.writeHead(200, { "Content-Type": ASSETS[path].type }); return res.end(ASSETS[path].b); }
  if (path === "/series" && current.organism && Number.isFinite(Date.parse(current.organism.observed_at))) { res.writeHead(200, { "Content-Type": "application/json", "Cache-Control": "no-store" }); return res.end(JSON.stringify(seriesFixture(new URL(req.url, "http://127.0.0.1").searchParams.get("window") || "24h", Date.parse(current.organism.observed_at)))); }
  const key = { "/organism": "organism", "/health": "health", "/incidents": "incidents" }[path];
  if (key) {
    // Capture this request's bytes before an intentionally delayed response.
    const status = current.failures[key] || 200;
    const body = JSON.stringify(current.failures[key] ? { error: "Synthetic offline read failure" } : current[key]);
    const send = () => { if (!res.destroyed) { res.writeHead(status, { "Content-Type": "application/json", "Cache-Control": "no-store" }); res.end(body); } };
    if (responseDelayMs[key]) {
      const timer = setTimeout(() => { pendingResponses.delete(timer); send(); }, responseDelayMs[key]);
      pendingResponses.add(timer); return;
    }
    return send();
  }
  try {
    const html = fixturePage(ROOT, path, current, ASSETS, { noJs: true });
    if (html !== null) { res.writeHead(200, { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "no-store" }); return res.end(html); }
  } catch (error) { res.writeHead(500); return res.end("Offline renderer failed: " + error.message); }
  res.writeHead(404, { "Content-Type": "application/json" }); res.end('{"error":"Not supplied by fixture"}');
});

let browser;
const pages = [];
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
async function until(page, expression, timeout = 10000) {
  const start = Date.now();
  while (Date.now() - start < timeout) {
    if (await page.evaluate(expression)) return;
    await sleep(50); // Node time, independent of the paused browser clock.
  }
  throw new Error("Timed out waiting for fixture rendering");
}
async function untilRead(predicate, description, timeout = 10000) {
  const start = Date.now();
  while (Date.now() - start < timeout) {
    if (predicate()) return;
    await sleep(50);
  }
  throw new Error("Timed out waiting for " + description);
}
async function pageFor(name, viewport = VIEWS[0], { javaScriptEnabled = true, clockOffsetSeconds = 0, delayHealthMs = 0, waitForClient = true } = {}) {
  current = loadStage1Scenario(ROOT, name);
  responseDelayMs = delayHealthMs ? { health: delayHealthMs } : {};
  const fixture = structuredClone(current);
  const page = await browser.newPage({ viewport, javaScriptEnabled, reducedMotion: "reduce" }); pages.push(page);
  const external = [], errors = [], completedReads = {};
  page.on("pageerror", (e) => errors.push(e.message));
  page.on("response", (response) => {
    const url = new URL(response.url());
    if (url.origin !== BASE || !["/organism", "/health", "/incidents"].includes(url.pathname)) return;
    const marker = { status: response.status(), complete: response.status() >= 400, error: null };
    completedReads[url.pathname] = marker;
    // getJSON rejects HTTP failures from the status without consuming a body.
    // Chromium may cancel that unused body; it is still a completed failed read.
    if (marker.status < 400) response.finished().then((error) => { marker.error = error?.message || null; marker.complete = true; }, (error) => { marker.error = error.message; marker.complete = true; });
  });
  await page.route("**/*", (route) => {
    const u = new URL(route.request().url());
    if ((u.protocol === "http:" || u.protocol === "https:") && u.origin !== BASE) { external.push(u.origin); return route.abort(); }
    return route.continue();
  });
  if (javaScriptEnabled) {
    await page.clock.install({ time: new Date(fixture.clockAt + clockOffsetSeconds * 1000) });
    await page.clock.pauseAt(new Date(fixture.clockAt + clockOffsetSeconds * 1000 + 1000));
  }
  await page.goto(BASE + PAGE);
  if (javaScriptEnabled && waitForClient) {
    await until(page, () => !!document.getElementById("summary")?.dataset.text);
    // The summary and unavailable-date placeholder may render before the
    // separately fetched incident rows. A completed cycle is the UI boundary.
    await until(page, () => /^next in \d+ s$/.test(document.getElementById("countdown")?.textContent || ""));
  }
  return { page, fixture, external, errors, completedReads };
}
async function opening(page) {
  return page.evaluate(() => {
    const value = (id) => document.getElementById(id)?.textContent || "";
    const visible = (id) => { const e = document.getElementById(id); return !!e && !e.hidden && getComputedStyle(e).display !== "none" && e.getBoundingClientRect().height > 0; };
    const box = (id) => { const e = document.getElementById(id); if (!e) return null; const r = e.getBoundingClientRect(); return { top: r.top, bottom: r.bottom, width: r.width, height: r.height, visible: visible(id) }; };
    return { status: value("band-status"), summary: value("summary"), clock: value("obs-at"), live: value("live-text"),
      fallback: value("fallback-disclosure"), fallbackVisible: visible("fallback-disclosure"), conditions: value("opening-conditions"), conditionsVisible: visible("opening-conditions"),
      liveLabel: document.getElementById("live")?.getAttribute("aria-label") || "",
      witnessRule: (() => { const p = document.getElementById("ctx-witness-rule"); return p && !p.hidden ? p.querySelector("a")?.getAttribute("href") : null; })(),
      conditionLink: document.querySelector("#opening-conditions a")?.getAttribute("href") || null,
      state: box("band-status"), reason: box("summary"), time: box("obs-at"),
      width: document.documentElement.scrollWidth, viewport: window.innerWidth, height: window.innerHeight, now: Date.now(),
      menu: [...document.querySelectorAll('nav[aria-label="Primary"] a')].map((e) => ({ text: e.textContent.trim(), href: e.getAttribute("href") })),
      median: value("tile-median-v"), basis: value("seeds-line"), cardText: document.getElementById("panel")?.innerText || "", body: document.querySelector("main")?.innerText || "" };
  });
}
async function closeCase(c) {
  check("fixture has no page exception", c.errors.length === 0, c.errors.join("; "));
  check("fixture attempted no external HTTP", c.external.length === 0, c.external.join("; "));
  await c.page.close();
}
let BASE;
try {
  const { chromium } = await import("playwright");
  // A denied listener is a concrete incomplete run. Do not retry on another
  // interface, disable sandboxing or silently substitute a live website.
  await new Promise((resolve, reject) => { server.once("error", reject); server.listen(0, "127.0.0.1", resolve); });
  BASE = "http://127.0.0.1:" + server.address().port;
  browser = await chromium.launch({ executablePath: process.env.CHROME || undefined });
  console.log("[STAGE1] fixture presentation and opening positions");
  for (PAGE of PAGES) for (const name of OPENING_CASES) for (const viewport of VIEWS) {
    const c = await pageFor(name, viewport), s = await opening(c.page), tag = name + " " + viewport.width + "x" + viewport.height;
    check(tag + ": summary is the complete published sentence", s.summary === c.fixture.organism.summary, s.summary);
    check(tag + ": state, reason and clock fit first screen", [s.state, s.reason, s.time].every((r) => r && r.visible && r.top >= 0 && r.bottom <= viewport.height), JSON.stringify({ state: s.state, reason: s.reason, time: s.time }));
    check(tag + ": no page-wide horizontal overflow", s.width <= s.viewport, s.width + "/" + s.viewport);
    const o = c.fixture.organism;
    const fallback = ["seed_and_validators", "validators_only"].includes(o.witnesses?.mode)
      && typeof o.observed_at === "string" && o.observed_at.length > 0 && o.data_quality_reason !== "no_observation";
    check(tag + ": own-validator disclosure follows the displayed fallback reading", s.fallbackVisible === fallback && (!fallback || s.fallback === disclosure()), s.fallback);
    if (PAGE === "/reading") check(tag + ": fallback source basis reaches the witness rule", s.witnessRule === (fallback ? "/methodology#witnesses" : null), s.witnessRule);
    if (PAGE === "/reading") check(tag + ": API risk/confidence words preserved", ["risk", "confidence"].every((k) => s.body.includes(c.fixture.organism[k])));
    if (PAGE === "/reading" && (name === "insufficient" || name === "validators_null")) check(tag + ": no median invented", /not computed|not reported/.test(s.median), s.median);
    if (name === "no_observation") check(tag + ": no invented observation time", !/\d\d:\d\d:\d\d/.test(s.clock), s.clock);
    if (name === "invalid_timestamp") check(tag + ": invalid time is not a LIVE zero-age observation", !/\bLIVE\b/.test(s.live), s.live);
    if (name === "future_timestamp") check(tag + ": visitor-clock skew does not expire the published reading", /\bLIVE\b/.test(s.live) && s.fallbackVisible && s.fallback === disclosure(), s.live + " | " + s.fallback);
    if (name === "health_adjacent") check(tag + ": another round's reason is not on the card", !s.cardText.includes("Synthetic adjacent response"), s.cardText);
    await closeCase(c);
  }
  console.log("[STAGE1] separately timed condition details");
  console.log("[READABILITY] closed default text and prose size");
  for (PAGE of PAGES) for (const name of ["seeds_only", "seed_and_validators", "validators_only", "insufficient", "long_summary", "conditions_three"]) {
    const c = await pageFor(name);
    // Counted once the graphs are drawn. Before that the page holds about 90 words fewer, and the count depended on the machine's speed.
    // The phrase alone proves little, so the graphs' own marks have to be there too, and as many record cards as records are open.
    const open = PAGE === "/" ? current.incidents.incidents.filter((r) => r.status === "active") : [];
    await until(c.page, () => !document.querySelector("main").innerText.includes("reading the record"));
    if (PAGE === "/") { await until(c.page, () => ["#g-val svg path", "#g-h svg path", "#g-s svg rect[data-tone]", "#g-l > li", "#map-svg .seed"].every((q) => document.querySelector(q))); if (open.length) await c.page.locator("#cond-list > li").nth(open.length - 1).waitFor(); }
    const result = await c.page.evaluate(() => {
      const main = document.querySelector('main'), limits = main.querySelector('#limits .limits'), records = main.querySelector('#incidents');
      const paragraphs = [...main.querySelectorAll('.lead,.note,.limits li')].filter(n => n.getBoundingClientRect().height > 0);
      return { words: main.innerText.trim().split(/\s+/).length,
        small: paragraphs.filter(n => parseFloat(getComputedStyle(n).fontSize) < 16).map(n => n.id || n.className),
        limits: limits ? !limits.closest('details') : null, records: records ? !records.closest('details') : null,
        closed: [...main.querySelectorAll('details.fold')].every(n => !n.open) };
    });
    // The homepage is the locked design and may hold no more words than it does; the full reading, closed, keeps the budget it had below it.
    // Open condition records are counted apart (word-budget.mjs, the operator's rule of 30 Dec 2026). readability-check.mjs does both networks.
    const limit = PAGE === "/" ? 2123 : 1200;
    if (PAGE === "/") { const w = await countWords(c.page, open); result.words = w.ordinary; check(name + ": the words of " + open.length + " open condition records are counted apart, and nothing else is", !w.problems.length && w.cards === open.length && w.total === w.ordinary + w.open, JSON.stringify(w)); console.log("       " + name + ": " + w.ordinary + " ordinary words, " + w.open + " of open condition records, " + w.total + " in total"); }
    check(name + ': ' + (PAGE === "/" ? "the homepage holds no more words than the locked design, 2,123" : "the full reading, closed, is within the 1200-word fixture budget"), result.words <= limit, result.words);
    check(name + ': visible prose is at least16px and required limits/records remain outside folds', result.small.length === 0 && result.closed && (PAGE === "/" ? result.records === true : result.limits === true), JSON.stringify(result));
    await closeCase(c);
  }
  for (PAGE of PAGES) for (const name of ["conditions_one", "conditions_three", "conditions_failed", "conditions_mismatch", "conditions_resolved", "conditions_count_missing"]) {
    const c = await pageFor(name);
    if (name !== "conditions_count_missing") {
      // Failed HTTP status completes the failed read; successful responses wait
      // for their body. The initial unavailable placeholder is not read proof.
      await untilRead(() => c.completedReads["/incidents"]?.complete, "/incidents response completion for " + name);
      const read = c.completedReads["/incidents"];
      check(name + ": separately fetched details completed", !read.error && read.status === (name === "conditions_failed" ? 503 : 200), JSON.stringify(read));
      await until(c.page, () => /^next in \d+ s$/.test(document.getElementById("countdown")?.textContent || ""));
    } else check(name + ": omitted count does not trigger a records read", !c.completedReads["/incidents"]);
    const s = await opening(c.page), n = c.fixture.organism.active_public_conditions;
    if (n === undefined) check(name + ": missing count is not zero", !s.conditionsVisible || !/\b0\b/.test(s.conditions), s.conditions);
    else {
      check(name + ": published count remains visible", s.conditionsVisible && s.conditions.includes(String(n)), s.conditions);
      check(name + ": link remains a Timeline route", s.conditionLink?.startsWith("/timeline"), s.conditionLink);
      if (["conditions_failed", "conditions_mismatch", "conditions_resolved"].includes(name)) check(name + ": unavailable/mismatched detail supplies no oldest date", !/\bdated\s+\d|\boldest\s+(?:is\s+)?dated\s+\d/.test(s.conditions), s.conditions);
      else check(name + ": matching records have a dated link", /dated/i.test(s.conditions) && /#record-INC-90000[13]$/.test(s.conditionLink || ""), s.conditions + " " + s.conditionLink);
    }
    await closeCase(c);
  }
  console.log("[STAGE1] elapsed age, pause boundaries and failed reads");
  for (PAGE of PAGES) {
    const c = await pageFor("seed_and_validators");
    const receivedAt = await c.page.evaluate(() => Date.now());
    const publishedAge = c.fixture.organism.staleness_seconds * 1000;
    await c.page.locator("#btn-pause").click({ force: true });
    for (const seconds of [299, 300, 301, 401]) {
      const target = receivedAt + seconds * 1000 - publishedAge;
      const delta = target - await c.page.evaluate(() => Date.now());
      if (delta > 0) await c.page.clock.runFor(delta);
      const s = await opening(c.page);
      check("paused " + seconds + "s: never LIVE", !/\bLIVE\b/.test(s.live), s.live);
      check("paused " + seconds + "s: snapshot age is explicit", /paused|snapshot/i.test(s.live + " " + s.clock), s.live + " " + s.clock);
      check("paused " + seconds + "s: old snapshots are qualified", seconds <= 300 ? !/^Was\s/.test(s.status) : /^Was\s/i.test(s.status), s.status);
      check("paused " + seconds + "s: snapshot retains the own-validator disclosure", s.fallbackVisible && s.fallback === disclosure() && /snapshot/i.test(s.liveLabel), s.fallback + " | " + s.liveLabel);
    }
    const now = await c.page.evaluate(() => Date.now());
    current.organism.observed_at = new Date(now).toISOString(); current.organism.last_updated = current.organism.observed_at; current.organism.staleness_seconds = 0;
    current.health.observed_at = current.organism.observed_at; current.health.staleness_seconds = 0;
    await c.page.locator("#btn-pause").click({ force: true });
    await until(c.page, () => document.getElementById("btn-pause")?.textContent.trim() === "Pause data refresh" && /^next in \d+ s$/.test(document.getElementById("countdown")?.textContent || ""));
    check("Resume uses the new observation's clock", (await opening(c.page)).clock.includes(new Date(now).toISOString().slice(11, 19)));
    await closeCase(c);
  }
  for (PAGE of PAGES) {
    const c = await pageFor("seed_and_validators"), before = await opening(c.page);
    current.failures.organism = 503; current.failures.health = 503;
    await c.page.clock.runFor(21000);
    await until(c.page, () => /failed|snapshot|not read/i.test((document.getElementById("live-text")?.textContent || "") + " " + (document.getElementById("obs-at")?.textContent || "")));
    const after = await opening(c.page);
    check("failed refresh retains a qualified snapshot", /snapshot|failed/i.test(after.clock + " " + after.live), after.clock + " " + after.live);
    check("failed refresh never advertises LIVE", !/\bLIVE\b/.test(after.live), after.live);
    check("failed refresh does not replace the observation timestamp", after.clock.includes(c.fixture.organism.observed_at.slice(11, 19)) && before.clock.includes(c.fixture.organism.observed_at.slice(11, 19)));
    check("failed refresh retains the own-validator disclosure behind the snapshot", after.fallbackVisible && after.fallback === disclosure() && /snapshot/i.test(after.liveLabel), after.fallback + " | " + after.liveLabel);
    await closeCase(c);
  }
  console.log("[STAGE1] published age is independent of visitor clock skew");
  for (PAGE of PAGES) {
    let expected;
    for (const skew of [-60, -14, 0, 300]) {
      const c = await pageFor("seed_and_validators", VIEWS[0], { clockOffsetSeconds: skew });
      const before = await opening(c.page);
      const labels = (s) => ({ status: s.status, summary: s.summary, live: s.live, clock: s.clock, disclosure: s.fallback, disclosed: s.fallbackVisible });
      await c.page.clock.runFor(1000);
      const after = await opening(c.page), result = { initial: labels(before), elapsed: labels(after) };
      expected ||= result;
      check("visitor clock " + skew + "s: labels and disclosure match the same published reading", JSON.stringify(result) === JSON.stringify(expected), JSON.stringify(result));
      check("visitor clock " + skew + "s: published age advances with elapsed time", before.live === "LIVE · 12 s" && after.live === "LIVE · 13 s" && after.fallbackVisible && after.fallback === disclosure(), before.live + " -> " + after.live);
      await closeCase(c);
    }
  }
  console.log("[STAGE1] a paused page retains one complete observation");
  for (PAGE of PAGES) {
    const c = await pageFor("seeds_only"), before = await opening(c.page);
    const signature = (s) => JSON.stringify({ status: s.status, summary: s.summary, median: s.median, basis: s.basis, fallback: s.fallback, fallbackVisible: s.fallbackVisible });
    const firstOrganism = c.completedReads["/organism"], firstHealth = c.completedReads["/health"];
    const next = loadStage1Scenario(ROOT, "seed_and_validators");
    const nextAt = new Date(await c.page.evaluate(() => Date.now()) + 20000).toISOString();
    next.organism.observed_at = nextAt; next.organism.last_updated = nextAt; next.organism.staleness_seconds = 0;
    next.organism.summary = "Synthetic next-cycle reading: validators stood in while the paired health response was delayed.";
    next.health.observed_at = nextAt; next.health.last_updated = nextAt; next.health.staleness_seconds = 0;
    current = next; responseDelayMs.health = 4000;
    await c.page.clock.runFor(20000);
    await untilRead(() => c.completedReads["/organism"] !== firstOrganism && c.completedReads["/organism"]?.complete, "new organism response before the delayed health response");
    const during = await opening(c.page);
    check("delayed health: new organism does not partly replace the visible observation", signature(during) === signature(before) && during.clock.includes(c.fixture.organism.observed_at.slice(11, 19)), signature(during));
    check("delayed health: paired health response is still pending", c.completedReads["/health"] === firstHealth);
    await c.page.locator("#btn-pause").click({ force: true });
    await untilRead(() => c.completedReads["/health"] !== firstHealth && c.completedReads["/health"]?.complete, "four-second delayed health response");
    // Let the browser consume its completed response; Pause must invalidate the
    // entire in-flight observation, not just its remaining health assignment.
    await until(c.page, () => document.getElementById("panel")?.getAttribute("aria-busy") === "false");
    const after = await opening(c.page);
    check("pause during a partial read retains the complete previous observation", signature(after) === signature(before) && after.clock.includes(c.fixture.organism.observed_at.slice(11, 19)), signature(after));
    check("pause during a partial read is visibly a paused snapshot", /PAUSED/.test(after.live) && /snapshot/i.test(after.liveLabel), after.liveLabel);
    responseDelayMs = {};
    await closeCase(c);
  }
  console.log("[STAGE1] ST1-E1 served header remains intact before the first commit");
  for (PAGE of PAGES) {
    const c = await pageFor("seed_and_validators", VIEWS[0], { delayHealthMs: 4000, waitForClient: false });
    const before = await opening(c.page);
    check("ST1-E1 starts with the served absolute header", /as of \d\d:\d\d:\d\d UTC/.test(before.live) && before.liveLabel.includes("as of"), before.live + " | " + before.liveLabel);
    await c.page.clock.runFor(1000);
    const tick = await opening(c.page);
    check("ST1-E1 first timer tick preserves header text and accessible name", tick.live === before.live && tick.liveLabel === before.liveLabel);
    await c.page.locator("#btn-pause").click({ force: true });
    const paused = await opening(c.page);
    check("ST1-E1 Pause before the first commit preserves the served header", paused.live === before.live && paused.liveLabel === before.liveLabel && !/\bLIVE\b/.test(paused.live));
    await until(c.page, () => document.getElementById("panel")?.getAttribute("aria-busy") === "false");
    const canceled = await opening(c.page);
    check("ST1-E1 canceled first cohort retains the same complete served reading", canceled.live === before.live && canceled.liveLabel === before.liveLabel && canceled.summary === before.summary && canceled.clock === before.clock);
    responseDelayMs = {}; await closeCase(c);
  }
  console.log("[STAGE1] C1 one-hour sleep simulation with stopped performance clock");
  for (PAGE of PAGES) for (const kind of ["running", "paused", "failed"]) {
    const c = await pageFor("seed_and_validators");
    if (kind === "paused") await c.page.locator("#btn-pause").click({ force: true });
    await c.page.clock.setSystemTime(new Date(await c.page.evaluate(() => Date.now()) + 3600000));
    await c.page.clock.runFor(1000);
    let s = await opening(c.page);
    check("C1 " + kind + ": sleep ages the retained reading before another read", !/\bLIVE\b/.test(s.live) && /^Was\s/.test(s.status) && /h/.test(s.clock), s.live + " | " + s.clock + " | " + s.status);
    check("C1 " + kind + ": old fallback disclosure stays visible", s.fallbackVisible && s.fallback === disclosure());
    if (kind === "paused") check("C1 paused: stale snapshot is explicit", /no longer current/.test(s.liveLabel), s.liveLabel);
    if (kind === "failed") {
      current.failures.organism = 503; current.failures.health = 503;
      if (PAGE === "/reading") await c.page.locator("#btn-refresh").click({ force: true }); else await c.page.clock.runFor(21000);   // Refresh is on /reading
      await until(c.page, () => /READ FAILED/.test(document.getElementById("live-text")?.textContent || ""));
      s = await opening(c.page);
      check("C1 failed read after sleep retains an old qualified snapshot", /^Was\s/.test(s.status) && /h/.test(s.live) && !/\bLIVE\b/.test(s.live), s.live + " | " + s.status);
    }
    await closeCase(c);
  }
  console.log("[STAGE1] ST1-E2 time and zone remain one value on narrow screens");
  for (PAGE of PAGES) for (const width of [320, 375, 390]) for (const javaScriptEnabled of [false, true]) for (const name of ["conditions_one", "stale"]) {
    const c = await pageFor(name, { width, height: 844 }, { javaScriptEnabled });
    const value = await c.page.evaluate(() => {
      const e = document.getElementById("obs-at"), panel = document.getElementById("panel").getBoundingClientRect();
      const text = e.textContent, match = text.match(/\d\d:\d\d:\d\d\u00a0UTC/);
      if (!match) return { text, valid: false };
      const walker = document.createTreeWalker(e, NodeFilter.SHOW_TEXT); let node;
      while ((node = walker.nextNode())) if (node.textContent.includes(match[0])) break;
      if (!node) return { text, valid: false };
      const start = node.textContent.indexOf(match[0]), range = document.createRange();
      range.setStart(node, start); range.setEnd(node, start + 8); const time = range.getBoundingClientRect();
      range.setStart(node, start + 9); range.setEnd(node, start + 12); const zone = range.getBoundingClientRect();
      range.selectNodeContents(e); const rects = [...range.getClientRects()].filter(r => r.width > 0);
      return { text, valid: true, sameLine: Math.abs(time.top - zone.top) < 1, contained: rects.every(r => r.left >= panel.left && r.right <= panel.right), ageWhole: !text.includes("ago") || /\d+\u00a0(?:s|min|h)\u00a0ago/.test(text) };
    });
    check(`ST1-E2 ${name} ${width}px JS=${javaScriptEnabled}: time+UTC and age units stay together without clipping`, value.valid && value.sameLine && value.contained && value.ageWhole, JSON.stringify(value));
    await closeCase(c);
  }
  console.log("[STAGE1] condition links retain focus through updates and normal clicks");
  for (PAGE of PAGES) {
    const c = await pageFor("conditions_one");
    const link = c.page.locator("#opening-conditions a"), handle = await link.elementHandle();
    const href = await link.getAttribute("href");
    await link.focus();
    await c.page.clock.runFor(1000);
    check("condition timer tick preserves the focused link node", await handle.evaluate((node) => node.isConnected && node === document.activeElement));
    const firstRecords = c.completedReads["/incidents"];
    await c.page.clock.runFor(20000);
    await untilRead(() => c.completedReads["/incidents"] !== firstRecords && c.completedReads["/incidents"]?.complete, "condition details in a full refresh");
    await until(c.page, () => /^next in \d+ s$/.test(document.getElementById("countdown")?.textContent || ""));
    check("condition full refresh preserves the focused link node", await handle.evaluate((node) => node.isConnected && node === document.activeElement));
    check("condition full refresh preserves the dated destination", await link.getAttribute("href") === href && /^\/timeline#record-INC-/.test(href || ""), href);
    // A real primary click spans a timer tick, exposing replacement between
    // mousedown and mouseup without dispatching a synthetic click event.
    const position = await link.evaluate((node) => {
      node.scrollIntoView({ block: "center", behavior: "instant" });
      const box = node.getClientRects()[0]; return { x: box.x + box.width / 2, y: box.y + box.height / 2 };
    });
    await c.page.mouse.move(position.x, position.y);
    await c.page.mouse.down();
    await c.page.clock.runFor(1000);
    await c.page.mouse.up();
    await c.page.waitForURL(BASE + href);
    check("condition link normal click reaches its Timeline record", await c.page.locator(href.slice(href.indexOf("#"))).count() === 1, c.page.url());
    await closeCase(c);
  }
  console.log("[STAGE1] paused countdown can wrap without clipping");
  for (PAGE of PAGES) {
    const c = await pageFor("seed_and_validators", VIEWS[3]);
    await c.page.locator("#btn-pause").click({ force: true });
    await c.page.clock.runFor(401000 - c.fixture.organism.staleness_seconds * 1000);
    const wrap = await c.page.evaluate(() => {
      const node = document.getElementById("countdown"), panel = document.getElementById("panel"), range = document.createRange(); range.selectNodeContents(node);
      const b = panel.getBoundingClientRect(), rects = [...range.getClientRects()].filter((r) => r.width > 0 && r.height > 0);
      return { text: node.textContent, whitespace: getComputedStyle(node).whiteSpace, contained: rects.length > 0 && rects.every((r) => r.left >= b.left && r.right <= b.right) };
    });
    check("320px paused countdown wraps its long snapshot message", /Paused.*snapshot.*no longer current/.test(wrap.text) && wrap.whitespace === "normal" && wrap.contained, JSON.stringify(wrap));
    await closeCase(c);
  }
  console.log("[STAGE1] no-JavaScript and route coverage");
  for (PAGE of PAGES) for (const name of ["seeds_only", "seed_and_validators", "validators_only", "no_observation", "conditions_one"]) {
    const c = await pageFor(name, VIEWS[0], { javaScriptEnabled: false }), s = await opening(c.page);
    check(name + ": no-JS retains published summary", s.summary === c.fixture.organism.summary, s.summary);
    check(name + ": no-JS says it is not refreshing", /not refreshing|does not refresh/.test(s.body), s.clock);
    if (name !== "no_observation") check(name + ": no-JS observation time is absolute", s.clock.includes(c.fixture.organism.observed_at.slice(11, 19)) && !/\d+ s ago/.test(s.clock), s.clock);
    await closeCase(c);
  }
  {
    current = loadStage1Scenario(ROOT, "conditions_three");
    const page = await browser.newPage({ javaScriptEnabled: false }); pages.push(page);
    const external = [];
    await page.route("**/*", (route) => {
      const u = new URL(route.request().url());
      if ((u.protocol === "http:" || u.protocol === "https:") && u.origin !== BASE) { external.push(u.origin); return route.abort(); }
      return route.continue();
    });
    for (const route of ROUTES) {
      PAGE = route;
      await page.goto(BASE + route);
      const nav = await page.locator('nav[aria-label="Primary"] a').allTextContents();
      check("agreed navigation", JSON.stringify(nav.map((s) => s.trim())) === JSON.stringify(["Reading", "Timeline", "Methodology", "About Demos", "Developers"]), nav.join(", "));
    }
    await page.goto(BASE + "/timeline#record-INC-900003");
    check("condition link lands on an actual record anchor", await page.locator("#record-INC-900003").count() === 1);
    check("timeline record anchor is programmatically focusable", await page.locator("#record-INC-900003").getAttribute("tabindex") === "-1");
    check("route fixtures attempted no external HTTP", external.length === 0, external.join("; "));
    await page.close();
  }
} catch (error) {
  incomplete++; results.push({ name: "suite execution", result: "INCOMPLETE", detail: error.message });
  console.error("INCOMPLETE: " + error.message);
} finally {
  for (const timer of pendingResponses) clearTimeout(timer);
  for (const page of pages) if (!page.isClosed()) await page.close();
  if (browser) await browser.close();
  await new Promise((resolve) => server.close(resolve));
}
const reportArg = process.argv.find((arg) => arg.startsWith("--report="));
if (reportArg) writeFileSync(reportArg.slice(9), JSON.stringify({ suite: "stage1-check", passed, failed, incomplete, results, limitations: ["One Chromium engine only.", "/reference is drawn with made-up rows.", "No real participant, assistive-technology or field-performance result."] }, null, 2));
console.log(`[STAGE1] ${passed} passed, ${failed} failed, ${incomplete} incomplete`);
if (passed === 0 || failed || incomplete) process.exitCode = 1;
