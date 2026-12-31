// tools/homepage-preview/readability-check.mjs — MAINNET-READABILITY-COVERAGE: the homepage's words on both networks, counted by the
// operator's rule (word-budget.mjs), and every open condition record in full view, on a desktop and on a phone.
// Offline: local port, made-up bodies (synthetic), headless Chromium, every other address refused. Exit code 0 only when every check passes.
//   node tools/homepage-preview/readability-check.mjs
import { createServer } from "node:http";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { chromium } from "playwright";
import { seriesFixture } from "./series-fixture.mjs";
import { kitAssets, SCENARIOS } from "./inputs.mjs";
import { networkPage, networkContext, networkProfile, MAINNET } from "../../src/networks.mjs";
import { homeNoJs } from "../../src/home-nojs.mjs";
import { nodeCases } from "../../src/node-cases.fixture.mjs";
import { countWords, openNarrative, ORDINARY_LIMIT } from "./word-budget.mjs";
const HERE = dirname(fileURLToPath(import.meta.url)), ROOT = join(HERE, "..", ".."), HOME = readFileSync(join(ROOT, "homepage.html"), "utf8"), ASSETS = kitAssets(ROOT), TESTNET = networkProfile(undefined), NAME = "MAINNET-READABILITY-COVERAGE ";
let passed = 0, failed = 0; const table = [];
const check = (n, c, d = "") => { c ? passed++ : failed++; console.log((c ? "  ok   " : "  FAIL ") + NAME + n + (c ? "" : " — " + (typeof d === "string" ? d : JSON.stringify(d)).slice(0, 600))); return !!c; };
const load = (f) => JSON.parse(readFileSync(join(HERE, "fixtures", f), "utf8")), iso = (t) => new Date(t).toISOString(), fmt = (n) => n.toLocaleString("en-US");

// ---- the made-up bodies of one case
const cases = await nodeCases(); await cases.answers(); const round = await cases.round(); await cases.close();
const LONG = { seeds: "Two public seeds reported their own heights, and those heights agree within the usual distance. DNO's sources do not establish how many independent operators are on the network, and one seed gave no usable answer in this round. This is a synthetic long-summary preview, not a live network observation.",
  standIn: "One public seed reported its own height, and validators that answer as listed stood in beside it. The compared heights agree, but DNO's sources do not establish how many independent operators are on the network. This is a synthetic long-summary preview, not a live network observation." };
const POOL = { basis: "gateway_list_and_block", admitted_at: { oldest: iso(round.at - 9e6), newest: iso(round.at - 7e6) }, member_at: { oldest: iso(round.at - 3e5), newest: iso(round.at - 2e5) }, qualified_at: { oldest: iso(round.at - 3e5), newest: iso(round.at - 2e5) } };
function bodies({ net, open, standIn, long }) {
  const files = SCENARIOS[standIn ? "seed_and_validators" : "seeds_only"], main = net === MAINNET, own = (b) => main ? JSON.parse(JSON.stringify(b).replaceAll("kyne-node3b", "mainnet-node4").replaceAll("kyne-", "mainnet-")) : b, o = own(load(files[0])), h = own(load(files[1]));
  let S = { height: o.agreement_detail.median_block };
  if (main) {
    const t = round.at, height = 38034; o.observed_at = o.last_updated = h.observed_at = h.last_updated = iso(t); o.agreement_detail.median_block = height; h.publicNodes.forEach((n) => { if (n.ok) n.block = height; });
    h.on_chain_validators = structuredClone(round.on_chain_validators); h.validator_watch = structuredClone(round.validator_watch);
    if (standIn) {   // without two seeds no block is confirmed, so there is no usable list, and DNO asks only the validators it keeps
      Object.assign(o.witnesses.validators, { list_agreed_at: null, pool: POOL });
      h.on_chain_validators = { state: "unavailable", active: null, observed_at: round.on_chain_validators.observed_at, latest_block: null }; h.validator_watch = { state: "unavailable", round_at: round.validator_watch.round_at, kept_pool: { state: "observed", read_at: round.validator_watch.round_at, kept: 8, no_answer: 1, answered_as_listed: 7, at_seed_height: 7, ...POOL } };
    }
    S = { active: 20, asListed: 19, height, network: "demos-mainnet", named: { steps: [[t - 4.6 * 864e5, 7], [t - 864e5, 19]], listedFrom: t - 5 * 36e5 } };
  }
  const at = Date.parse(o.observed_at), record = (n, to) => ({ id: "INC-" + (900000 + n), kind: "condition", status: to ? "resolved" : "active", severity: "info", startedAt: iso(at - n * 6e5), resolvedAt: to ? iso(to) : null, description: ["Synthetic preview: insufficient public visibility.", "Synthetic preview: only one public seed gave its own height, so the reading was unknown.", "Synthetic preview: no public seed has reported a new height for thirty minutes."][n % 3], affectedNodes: ["PUBLIC_NETWORK_VISIBILITY"] });
  o.active_incidents = 0; o.active_public_conditions = open; if (long) o.summary = LONG[standIn ? "standIn" : "seeds"];
  o.context = h.context = networkContext(net);
  return { net, S, at, organism: o, health: h, open: Array.from({ length: open }, (_, i) => record(i + 1)), closed: record(400, at - 390 * 6e5) };
}

// ---- one server for all cases: each page names its own in a header
const served = new Map(), seen = new Map(), refused = [];
const server = createServer((req, res) => {
  const u = new URL(req.url, "http://x"), d = served.get(req.headers["x-case"]), json = (b) => { res.writeHead(200, { "Content-Type": "application/json", "Cache-Control": "no-store" }); res.end(JSON.stringify(b)); }, said = (b) => { seen.get(req.headers["x-case"]).push([u.pathname, b.context]); json(b); };
  if (ASSETS[u.pathname]) { res.writeHead(200, { "Content-Type": ASSETS[u.pathname].type }); return res.end(ASSETS[u.pathname].b); }
  if (!d) { res.writeHead(404); return res.end(); }
  const series = (w) => seriesFixture(w, d.at, d.S), context = networkContext(d.net);
  if (u.pathname === "/") { const page = networkPage(HOME, "homepage.html", d.net).replace('id="seed-hosts" hidden', 'id="seed-hosts" hidden data-orgs="operator"'); res.writeHead(200, { "Content-Type": "text/html; charset=utf-8" });
    return res.end(homeNoJs(page, { organism: d.organism, health: d.health, hosts: JSON.parse(/data-hosts="([^"]*)"/.exec(page)[1].replace(/&quot;/g, '"')), orgs: true, mainnet: d.net === MAINNET, day: series("24h"), week: series("7d") })); }
  if (u.pathname === "/organism") return said(d.organism);
  if (u.pathname === "/health") return said(d.health);
  if (u.pathname === "/series" && d.hold) return;   // never answered: a control
  if (u.pathname === "/series") return said({ ...(d.net === MAINNET ? JSON.parse(JSON.stringify(series(u.searchParams.get("window"))).replaceAll("kyne-node3b", "mainnet-node4").replaceAll("kyne-", "mainnet-")) : series(u.searchParams.get("window"))), context });
  if (u.pathname === "/incidents") { const rows = u.searchParams.get("status") === "resolved" ? [d.closed] : d.open; return said({ context, incidents: rows, count: rows.length, total: rows.length, active: d.open.length, scope: "public" }); }
  res.writeHead(404); res.end();
});
await new Promise((r) => server.listen(0, "127.0.0.1", r));
const BASE = "http://127.0.0.1:" + server.address().port, browser = await chromium.launch({ executablePath: process.env.CHROME || undefined }); let serial = 0;
async function open(d, width) {
  const id = "c" + ++serial; served.set(id, d); seen.set(id, []);
  const c = await browser.newContext({ viewport: { width, height: width < 600 ? 844 : 900 }, reducedMotion: "reduce", extraHTTPHeaders: { "x-case": id } }), p = await c.newPage(); p.id = id; p.errors = []; p.on("pageerror", (e) => p.errors.push(e.message));
  await p.route("**/*", (r) => { const u = new URL(r.request().url()); if (/^https?:$/.test(u.protocol) && u.origin !== BASE) { refused.push(u.origin); return r.abort(); } return r.continue(); });
  await p.clock.install({ time: new Date(d.at + 5000) }); await p.goto(BASE + "/"); return p;
}

// ---- drawn: every graph has its marks, and every caption the values of this case's bodies. Nothing here waits for a fixed time.
function expected(d) {
  const main = d.net === MAINNET, h = d.health, hours = seriesFixture("24h", d.at, d.S).reading.buckets.slice(-48), read = Array.from({ length: 24 }, (_, i) => hours[2 * i].rounds + hours[2 * i + 1].rounds).filter(Boolean).length, week = seriesFixture("7d", d.at, d.S).validators.points.filter((x) => x.block), oc = h.on_chain_validators, answered = h.publicNodes.filter((n) => n.ok).length;
  return { main, text: { "g-h-big": "#" + fmt(d.organism.agreement_detail.median_block), "g-s-big": read + " / 24 hours with a reading", "g-l-big": answered + " / 3 answered", "g-s-say": "of " + fmt(hours.reduce((a, b) => a + b.rounds, 0)) + " readings", ...(main ? { "g-p-say": "to block " + fmt(week.at(-1).block), "g-p-big": "s / block", "g-age-big": oc.state === "unavailable" ? "Not available" : "d " } : { "g-p-big": "Not available", "g-age-big": "Not available" }), ...(oc.latest_block && oc.latest_block.named != null && main ? { "g-val-big": oc.latest_block.named + " in block · " + oc.active + " on gateway list" } : typeof oc.active === "number" ? { "g-val-big": String(oc.active) } : {}) },
    marks: { "#g-val svg path": 1, "#g-h svg path": 1, "#g-s svg rect[data-tone]": read, "#g-l > li": 3, "#map-svg .seed": 3, "#map-svg .stand": d.organism.witnesses.validators ? d.organism.witnesses.validators.counted : 0, "#cond-list > li": d.open.length, "#cond-closed > li": 1, ...(main ? { "#g-p svg path": 1, ...(oc.state === "unavailable" ? {} : { "#g-age-plot svg *": 4 }) } : {}) }, height: fmt(d.organism.agreement_detail.median_block), rests: d.organism.witnesses.validators ? "stood in for a missing seed" : null, summary: d.organism.summary };
}
const undrawn = (p, d) => p.evaluate((x) => {
  const t = (id) => (document.getElementById(id)?.textContent || "").replace(/\s+/g, " ").trim(), out = [];
  for (const [id, s] of Object.entries(x.text)) if (!t(id).includes(s)) out.push(id + ": " + t(id) + " (not " + s + ")");
  for (const [q, n] of Object.entries(x.marks)) { const k = document.querySelectorAll(q).length; if (k < n || n === 0 && k) out.push(q + ": " + k + " of " + n); }
  for (const id of ["g-val-say", "g-h-say", "g-p-say", "g-age", "g-s-say", "g-l-at", "g-val-at", "g-h-at", "g-p-at", "g-age-at", "g-s-at", "g-val-lim", "map-cap"]) if (!t(id) || /reading the record|^reading$/.test(t(id))) out.push(id + ": " + t(id));
  if (!t("map-alt").includes("Sampled height " + x.height)) out.push("map-alt: " + t("map-alt")); if (t("summary") !== x.summary) out.push("summary: " + t("summary")); if (x.rests && !t("fallback-disclosure").includes(x.rests)) out.push("fallback-disclosure");
  if (!/^next in \d+ s$/.test(t("countdown"))) out.push("countdown: " + t("countdown")); return out;
}, expected(d));
async function drawn(p, d, limit = 15000) { const end = Date.now() + limit; let left; do { left = await undrawn(p, d); if (!left.length) return []; await new Promise((r) => setTimeout(r, 40)); } while (Date.now() < end); return left; }

// ---- which network the page and its bodies say they are
const foreign = async (p, net) => {
  const said = await p.evaluate(() => ({ context: document.querySelector("[data-context]").dataset.context, text: document.body.innerText, seeds: [...document.querySelectorAll("#g-l > li")].map((n) => n.textContent).join(" ") })), main = net === MAINNET, out = [];
  if (said.context !== networkContext(net)) out.push("the page's context is " + said.context);
  if (main !== said.text.includes("XM33 runs validators on Demos mainnet.") || main === said.text.includes("XM33 runs a validator on the public Demos testnet.")) out.push("the page's own text names another network");
  if (main !== /mainnet-node2/.test(said.seeds) || main === /kyne-node2/.test(said.seeds)) out.push("the seeds are " + said.seeds.slice(0, 60));
  const paths = new Set(); for (const [path, c] of seen.get(p.id)) { paths.add(path); if (c !== networkContext(net)) out.push(path + " says " + c); }
  for (const path of ["/organism", "/health", "/series", "/incidents"]) if (!paths.has(path) && !(path === "/incidents" && !paths.size)) out.push(path + " was not read");
  return out;
};

// ---- an open record in full view: every line of it, on the screen, not covered, not cut
const unseen = (p, open) => p.evaluate((want) => {
  const flat = (s) => s.replace(/\s+/g, " ").trim().toLowerCase(), cards = [...document.querySelectorAll("#cond-list > li")], out = [], scroll = [scrollX, scrollY];
  if (cards.length !== want.length) out.push(cards.length + " cards for " + want.length + " open records");
  want.forEach((text, i) => { if (!cards.some((c) => flat(c.innerText) === flat(text))) out.push("record " + (i + 1) + " is not there word for word"); });
  for (const card of cards) {
    const who = (card.textContent.match(/INC-\d{6}/) || ["a card"])[0], say = (t) => { if (!out.includes(who + " " + t)) out.push(who + " " + t); };
    if (!card.checkVisibility({ checkOpacity: true, checkVisibilityCSS: true, contentVisibilityAuto: true })) { say("is not visible"); continue; }
    if (card.closest("details, [hidden], [aria-hidden=true], [inert]")) say("is in a closed or hidden part");
    const walk = document.createTreeWalker(card, NodeFilter.SHOW_TEXT); let node;
    while ((node = walk.nextNode())) { if (!node.textContent.trim()) continue;
      const e = node.parentElement, s = getComputedStyle(e), range = document.createRange(); range.selectNodeContents(node); scrollTo({ top: scrollY + range.getBoundingClientRect().top - innerHeight / 2, behavior: "instant" });   // the page only: scrollIntoView would also move a part that is cut off into view
      if (!e.checkVisibility({ checkOpacity: true, checkVisibilityCSS: true }) || parseFloat(s.fontSize) < 11 || /^rgba\(.*, 0\)$|^transparent$/.test(s.color)) { say("has a line that can't be read"); continue; }
      const rects = [...range.getClientRects()].filter((r) => r.width > 0 && r.height > 0); if (!rects.length) { say("has a line without a size"); continue; }
      for (const r of rects) {
        if (r.left < -.5 || r.right > innerWidth + .5) say("runs off the side");
        for (let a = e; a && a !== document.documentElement; a = a.parentElement) { const q = getComputedStyle(a), b = a.getBoundingClientRect(); if (a !== document.body && (q.overflowY !== "visible" && a.scrollHeight > a.clientHeight + 1 || q.overflowX !== "visible" && a.scrollWidth > a.clientWidth + 1)) say("is cut off"); if (q.clipPath !== "none" || q.maskImage !== "none") say("is clipped"); if (q.overflowY !== "visible" && a !== document.body && (r.top < b.top - 1 || r.bottom > b.bottom + 1) || q.overflowX !== "visible" && a !== document.body && (r.left < b.left - 1 || r.right > b.right + 1)) say("is cut off"); }
        const top = document.elementFromPoint((r.left + r.right) / 2, (r.top + r.bottom) / 2); if (r.top >= 0 && r.bottom <= innerHeight && !(top && card.contains(top))) say("is covered");
      } }
  }
  scrollTo(...scroll); return out;
}, open.map(openNarrative));

// ---- what must stay beside the numbers, visible with everything closed
const REQUIRED = (d) => { const main = d.net === MAINNET, stand = d.organism.witnesses.validators; return [
  ["identity: the full name", "body", /Demos Network Oracle/], ["identity: what DNO is", "main", /DNO is an independent, watch-only public observability layer\./], ["identity: who builds it", "body", /Built by XM33/], ["independence: not official", "body", /not an official Demos product\./],
  ["independence: the operator's own validators", "main", main ? /XM33 runs validators on Demos mainnet\./ : /XM33 runs a validator on the public Demos testnet\./], ["independence: who runs the seeds", "main", /All three configured public seeds are operated by one organization, Kynesys\./],
  ["uncertainty: what a count is not", "main", /Count B: validators that answered DNO as the key they published\. This is not who is in a shard, who is staking, or who is online\. DNO does not see consensus rounds\./], ["uncertainty: counts are not added", "main", /Populations are never added/], ["uncertainty: unread is not zero", "main", /never zero/],
  ["uncertainty: what DNO could not know about a closed record", "#cond-closed", /Why its reading changed\. From outside, different causes look the same\./], ["source: where the reading comes from", "#counts", /GET \/health · GET \/organism/i], ["source: never posted on chain", "main", /The reading itself is never posted on chain/], ["clock: the reading's own", "#obs-at", new RegExp(iso(d.at).slice(11, 19))], ["clock: count A's", "#hc-gw-clock", /Clock: .*\d\d:\d\d:\d\d UTC|not read/i], ["clock: count B's", "#hc-watch-clock", /Clock: .*\d\d:\d\d:\d\d UTC|not read/i],
  ["records: what a record is", "#records", /A record opens when DNO's own reading stays unknown, degraded or unstable/], ...(stand ? [["stand-ins are disclosed", "#fallback-disclosure", /public validators stood in for a missing seed in this reading\. DNO does not check who runs them\./]] : []),
  ...(d.open.length ? [["open records on the first screen", "#opening-conditions", new RegExp("^" + d.open.length + " condition records? reported open in this reading\\. (Oldest r|R)ecord dated .*this is a record of DNO's reading, not the start of an outage\\.$")]] : [])]; };
const missing = async (p, d) => { const out = []; for (const [name, q, re] of REQUIRED(d)) { const t = await p.evaluate((q) => { const e = document.querySelector(q); return e && e.checkVisibility({ checkOpacity: true, checkVisibilityCSS: true }) ? e.innerText.replace(/\s+/g, " ").trim() : null; }, q); if (t === null || !re.test(t)) out.push(name + ": " + String(t).slice(0, 120)); } return out; };

// ---- the cases
const FOLDS = [...HOME.slice(HOME.indexOf("<main"), HOME.indexOf("</main>")).matchAll(/<details\b[^>]*>/g)].map((m) => /\sopen\b/.test(m[0]));   // the design has one open, inside a closed one
const label = (x) => (x.net === MAINNET ? "mainnet" : "testnet") + ", " + x.open + " open, " + (x.standIn ? "validators in a seed's place" : "seeds only") + ", " + (x.long ? "long" : "normal") + " summary";
const all = []; for (const net of [TESTNET, MAINNET]) for (const open of [0, 1, 3]) for (const standIn of [false, true]) for (const long of [false, true]) all.push({ net, open, standIn, long });
async function one(x) {
  const d = bodies(x), at = {}, name = label(x);
  for (const width of [1440, 390]) {
    const p = await open(d, width), N = name + ", " + width + " px: ";
    try {
      const left = await drawn(p, d); check(N + "every graph and caption shows this case's values", !left.length, left);
      const f = await foreign(p, x.net); check(N + "the page and every body it read are " + (x.net === MAINNET ? "mainnet's" : "the testnet's"), !f.length, f);
      const w = at[width] = await countWords(p, d.open); table.push({ name, width, ...w });
      check(N + "ordinary copy is within " + fmt(ORDINARY_LIMIT) + " words", w.ordinary <= ORDINARY_LIMIT, w);
      check(N + d.open.length + " open record" + (d.open.length === 1 ? "" : "s") + " counted apart, exactly as many words as required", !w.problems.length && w.cards === d.open.length && w.open === d.open.reduce((a, r) => a + openNarrative(r).split(" ").length, 0) && w.preview === 0, w);
      const u = await unseen(p, d.open); check(N + "each open record is in full view", !u.length, u);
      const m = await missing(p, d); check(N + "identity, independence, uncertainty, sources and clocks are all visible", !m.length, m);
      const folds = await p.evaluate(() => [...document.querySelectorAll("main details")].map((n) => n.open)); check(N + "every disclosure is as the page is served, and no script failed", String(folds) === String(FOLDS) && !p.errors.length, { folds, errors: p.errors });
    } catch (e) { check(N + "completed", false, e.message); }
    await p.context().close();
  }
  if (at[1440] && at[390]) { const [a, b] = [at[1440], at[390]]; check(name + ": the same words on the desktop and on the phone, apart from the labels a wider graph has room for", a.ordinary - a.axis === b.ordinary - b.axis && a.open === b.open && a.assistive === b.assistive, { a, b }); }
}
await Promise.all(Array.from({ length: 4 }, async () => { while (all.length) await one(all.shift()); }));

// ---- controls: each of these must fail the named assertion, or change the count the named way
const CTRL = "control: ", base = (more) => bodies({ net: MAINNET, open: 0, standIn: false, long: false, ...more });
async function on(d, width, run) { const p = await open(d, width); try { const left = await drawn(p, d); if (check(CTRL + "its page is drawn (" + run.name + ")", !left.length, left)) await run(p, d); } catch (e) { check(CTRL + run.name + " completed", false, e.message); } await p.context().close(); }
const controls = [
  () => on(base(), 1440, async function budget(p, d) {
    const room = ORDINARY_LIMIT - (await countWords(p, d.open)).ordinary, add = (q, n) => p.evaluate(([q, n]) => { document.getElementById("ctl")?.remove(); const e = document.createElement("p"); e.id = "ctl"; e.textContent = Array(n).fill("word").join(" "); document.querySelector(q).append(e); }, [q, n]);
    check(CTRL + "its page starts within the budget", room > 0, room); if (room <= 0) return;
    await add("main", room); const full = await countWords(p, d.open); await add("main", room + 1); const over = await countWords(p, d.open);
    check(CTRL + "ordinary prose that fills the budget passes, and one word more fails it", full.ordinary === ORDINARY_LIMIT && over.ordinary === ORDINARY_LIMIT + 1, { full, over });
    await add("#records", room + 1); const intro = await countWords(p, d.open); check(CTRL + "prose put into the records section is ordinary and fails the budget", intro.ordinary === ORDINARY_LIMIT + 1 && intro.open === 0, intro);
    await p.evaluate(() => { document.getElementById("ctl").remove(); const e = document.createElement("div"); e.className = "preview-controls-box"; e.textContent = "Preview only"; document.querySelector("main").append(e); }); check(CTRL + "a preview's own controls are noticed, not counted in silence", (await countWords(p, d.open)).preview === 1);
  }),
  () => on(base({ open: 3 }), 1440, async function records(p, d) {
    const was = await countWords(p, d.open), one = "#cond-list > li:nth-child(2)", id = d.open[1].id, lines = d.open.map((r) => openNarrative(r).split(" ").length);
    check(CTRL + "three untouched records are in full view", !was.problems.length && !(await unseen(p, d.open)).length);
    const style = (css) => p.evaluate(([q, css]) => { document.querySelector(q).style.cssText = css; }, [one, css]), inner = (f, a) => p.evaluate(f, [one, a]);
    for (const [name, css] of [["not displayed", "display:none"], ["invisible", "visibility:hidden"], ["transparent", "opacity:0"], ["cut off at two lines", "max-height:3em;overflow:hidden"], ["left in a box that has to be scrolled", "max-height:3em;overflow:auto"], ["clipped to a point", "position:absolute;width:1px;height:1px;overflow:hidden"], ["clipped by a path", "clip-path:inset(50%)"], ["moved off the screen", "position:relative;left:-9999px"], ["in tiny type", "font-size:1px"]]) {
      await style(css); if (name === "in tiny type") await inner(([q]) => document.querySelectorAll(q + " *").forEach((e) => { e.style.fontSize = "1px"; })); const u = await unseen(p, d.open), w = await countWords(p, d.open);
      check(CTRL + "a record " + name + " fails, though the page has " + (w.total < was.total ? (was.total - w.total) + " words fewer" : "as many words"), u.some((x) => x.includes(id) || x.startsWith("record 2")), u);
      await style(""); if (name === "in tiny type") await inner(([q]) => document.querySelectorAll(q + " *").forEach((e) => { e.style.fontSize = ""; }));
    }
    check(CTRL + "restored, it is in full view again", !(await unseen(p, d.open)).length);
    await inner(([q]) => { const c = document.querySelector(q), f = document.createElement("details"); f.innerHTML = "<summary>Show</summary>"; c.before(f); f.append(c); }); const folded = await unseen(p, d.open), fw = await countWords(p, d.open); check(CTRL + "a record folded away fails, with fewer words", folded.length > 0 && fw.problems.length > 0 && fw.total < was.total, { folded, fw });
    await p.evaluate(() => { const f = document.querySelector("#cond-list > details"); f.replaceWith(f.lastElementChild); }); check(CTRL + "unfolded, it is in full view again", !(await unseen(p, d.open)).length);
    await p.evaluate(([q]) => { const e = document.createElement("div"); e.id = "ctl"; e.style.cssText = "position:absolute;inset:0;background:#000;z-index:9"; const c = document.querySelector(q); c.parentElement.style.position = "relative"; c.parentElement.append(e); e.outerHTML = e.outerHTML.replace("<div", "<li").replace("</div", "</li"); }, [one]); const cover = await unseen(p, d.open); check(CTRL + "a record under something else fails", cover.some((x) => /is covered/.test(x)), cover); await p.evaluate(() => { const e = document.getElementById("ctl"); e.parentElement.style.position = ""; e.remove(); });
    await inner(([q]) => { const c = document.querySelector(q); c.dataset.was = c.innerHTML; const t = [...c.querySelectorAll("*")].find((e) => !e.children.length && /DNO reads public answers/.test(e.textContent)); t.textContent = t.textContent.slice(0, 40) + "…"; }); const short = await countWords(p, d.open), su = await unseen(p, d.open); check(CTRL + "a shortened record fails, and what is left of it is ordinary copy", su.some((x) => x.startsWith("record 2")) && short.cards === 2 && short.open === was.open - lines[1] && short.ordinary > was.ordinary && short.total < was.total, { su, short });
    await inner(([q]) => { const c = document.querySelector(q); c.innerHTML = c.dataset.was; const e = document.createElement("p"); e.textContent = "One sentence more that no record asked for."; c.append(e); }); const extra = await countWords(p, d.open); check(CTRL + "prose added to a record's card takes the whole card out of the separate count", extra.cards === 2 && extra.ordinary === was.ordinary + lines[1] + 8 && extra.problems.length > 0, extra);
    await inner(([q]) => document.querySelector(q).remove()); const gone = await countWords(p, d.open), gu = await unseen(p, d.open); check(CTRL + "a record removed fails, with fewer words", gone.total < was.total && gone.problems.some((x) => x.startsWith("missing")) && gu.length > 0, { gone, gu });
  }),
  () => on(base({ open: 3 }), 390, async function wrapping(p, d) {
    const was = await countWords(p, d.open), high = () => p.evaluate(() => [...document.querySelectorAll("main p, main li")].reduce((a, e) => a + e.getBoundingClientRect().height, 0)), h = await high();
    await p.addStyleTag({ content: "main p, main li, main h2, main h3 { letter-spacing: .14em !important }" }); const now = await countWords(p, d.open), h2 = await high(); check(CTRL + "text that wraps into many more lines has the same count", h2 > h * 1.12 && now.total === was.total && now.ordinary === was.ordinary && now.open === was.open, { h, h2, was, now });
  }),
  async () => {   // more open records, and longer ones: the separate count rises by exactly their words, the ordinary one by none
    const three = base({ open: 3 }), four = base({ open: 4 }), long = base({ open: 3 }); long.open[0].description += " Synthetic preview: this record has eleven more words than before."; const n = (d) => d.open.reduce((a, r) => a + openNarrative(r).split(" ").length, 0), got = [];
    for (const d of [three, four, long]) await on(d, 1440, async function added(p, d) { got.push(await countWords(p, d.open)); const u = await unseen(p, d.open); check(CTRL + d.open.length + " records with " + n(d) + " words are in full view", !u.length, u); });
    const [a, b, c] = got; check(CTRL + "a fourth record and a longer record are reported in the separate count, word for word", got.length === 3 && b.open - a.open === n(four) - n(three) && c.open - a.open === n(long) - n(three) && n(long) > n(three) && a.ordinary === b.ordinary && a.ordinary === c.ordinary, got);
  },
  async () => {   // a testnet page can't pass as mainnet's, nor the other way round
    for (const [net, other] of [[TESTNET, MAINNET], [MAINNET, TESTNET]]) await on(bodies({ net, open: 0, standIn: false, long: false }), 1440, async function network(p) { const f = await foreign(p, other); check(CTRL + "a " + (net === MAINNET ? "mainnet" : "testnet") + " page called " + (other === MAINNET ? "mainnet" : "testnet") + " fails on its context, its text, its seeds and its bodies", ["context", "own text", "the seeds are", "/organism says", "/health says", "/series says"].every((t) => f.some((x) => x.includes(t))), f); });
  },
  async () => {   // counted too early: a page whose graphs have no data yet is reported as not drawn
    const d = base(); d.hold = true; const p = await open(d, 1440), left = await drawn(p, d, 1500); check(CTRL + "a page whose series never came is not taken for drawn", left.some((x) => x.startsWith("#g-h svg path")) || left.some((x) => x.startsWith("g-h-")), left); await p.context().close();
  } ];
await Promise.all(Array.from({ length: 4 }, async () => { while (controls.length) await controls.shift()(); }));
check("nothing was asked of any address but the local one", refused.length === 0, refused);
table.sort((a, b) => a.name.localeCompare(b.name) || b.width - a.width);
console.log("\nWORDS" + " ".repeat(65) + " width  ordinary  open records  total | in ordinary: axis labels, for screen readers only | limit " + fmt(ORDINARY_LIMIT));
for (const r of table) console.log("  " + r.name.padEnd(68) + String(r.width).padStart(6) + fmt(r.ordinary).padStart(10) + String(r.open).padStart(14) + fmt(r.total).padStart(7) + " |" + String(r.axis).padStart(5) + String(r.assistive).padStart(5) + " | " + (r.ordinary <= ORDINARY_LIMIT ? "within" : "OVER by " + (r.ordinary - ORDINARY_LIMIT)));
await browser.close(); server.close();
console.log("\n[READABILITY_CHECK] " + passed + " passed, " + failed + " failed");
process.exit(failed ? 1 : 0);
