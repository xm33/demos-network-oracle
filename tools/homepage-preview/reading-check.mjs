// tools/homepage-preview/reading-check.mjs — the homepage and /reading side by side in a browser: what each holds, the way between them,
// every word they show with all sections open, and what they draw when a listed validator stops answering, comes back or lags.
// Offline: local port, made-up bodies (synthetic), headless Chromium. Exit code 0 only when every check passes.
//   node tools/homepage-preview/reading-check.mjs
import { createServer } from "node:http";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { chromium } from "playwright";
import { seriesFixture } from "./series-fixture.mjs";
import { homeDocument, fixturePage } from "./fixture-pages.mjs";
import { loadStage1Scenario } from "./stage1-fixtures.mjs";
import { kitAssets, SCENARIOS } from "./inputs.mjs";
import { networkPage, networkContext, networkProfile, MAINNET } from "../../src/networks.mjs";
import { homeNoJs } from "../../src/home-nojs.mjs";
import { MOVED_ANCHORS } from "../../src/reading-page.mjs";
import { publicLanguageHit } from "../../src/banned-public-language.mjs";
import { nodeCases, PROVENANCE } from "../../src/node-cases.fixture.mjs";
const HERE = dirname(fileURLToPath(import.meta.url)), ROOT = join(HERE, "..", ".."), TESTNET = networkProfile(undefined), ASSETS = kitAssets(ROOT);
const load = (f) => JSON.parse(readFileSync(join(HERE, "fixtures", f), "utf8")), PAGES = ["/", "/reading"], FILE = { "/": "homepage.html", "/reading": "reading.html" };
let passed = 0, failed = 0, net = TESTNET, O = null, HL = null, S = {}, down = false;
const check = (n, c, d = "") => { c ? passed++ : failed++; console.log((c ? "  ok   " : "  FAIL ") + n + (c ? "" : " — " + String(typeof d === "string" ? d : JSON.stringify(d)).slice(0, 500))); };
// The other pages the agent serves to people: each from the agent's own code or file, as fixture-pages.mjs builds it.
const OTHER = ["/sources", "/methodology", "/criteria", "/reference", "/timeline", "/commerce", "/commerce/methodology", "/about-demos", "/agent", "/docs", "/404"];
const mainnetNames = (b) => net === MAINNET ? JSON.parse(JSON.stringify(b).replaceAll("kyne-node3b", "mainnet-node4").replaceAll("kyne-", "mainnet-")) : b;
const at = () => Date.parse(O.observed_at);
const page = (path) => { const html = networkPage(homeDocument(ROOT, path), FILE[path], net);
  return homeNoJs(html.replace('id="seed-hosts" hidden', 'id="seed-hosts" hidden data-orgs="operator"'), { organism: mainnetNames(O), health: mainnetNames(HL), hosts: JSON.parse(/data-hosts="([^"]*)"/.exec(networkPage(homeDocument(ROOT, "/"), FILE["/"], net))[1].replace(/&quot;/g, '"')), orgs: true, mainnet: net === MAINNET, day: seriesFixture("24h", at(), S), week: seriesFixture("7d", at(), S) }); };
const server = createServer((req, res) => {
  const u = new URL(req.url, "http://x"), json = (code, b) => { res.writeHead(code, { "Content-Type": "application/json", "Cache-Control": "no-store" }); res.end(JSON.stringify(b)); };
  if (FILE[u.pathname]) { res.writeHead(200, { "Content-Type": "text/html; charset=utf-8" }); return res.end(page(u.pathname)); }
  if (OTHER.includes(u.pathname)) { res.writeHead(200, { "Content-Type": "text/html; charset=utf-8" }); return res.end(fixturePage(ROOT, u.pathname, { ...loadStage1Scenario(ROOT, "conditions_three"), storeClosed: u.searchParams.has("closed") }, ASSETS, { network: net })); }
  if (ASSETS[u.pathname]) { res.writeHead(200, { "Content-Type": ASSETS[u.pathname].type }); return res.end(ASSETS[u.pathname].b); }
  if (down) return json(503, { error: "unavailable" });
  if (u.pathname === "/organism") return json(200, { ...mainnetNames(O), context: networkContext(net) });
  if (u.pathname === "/health") return json(200, { ...mainnetNames(HL), context: networkContext(net) });
  if (u.pathname === "/series") return json(200, { ...mainnetNames(seriesFixture(u.searchParams.get("window"), at(), S)), context: networkContext(net) });
  res.writeHead(404); res.end();
});
await new Promise((r) => server.listen(0, "127.0.0.1", r));
const BASE = "http://127.0.0.1:" + server.address().port, browser = await chromium.launch({ executablePath: process.env.CHROME || undefined });
async function open(path, o = {}) {
  const c = await browser.newContext({ viewport: { width: o.width || 1280, height: 900 }, javaScriptEnabled: o.js !== false, reducedMotion: "reduce" }), p = await c.newPage();
  p.errors = []; p.on("pageerror", (e) => p.errors.push(e.message));
  if (o.js !== false) await p.clock.install({ time: new Date(at() + 5000) });
  await p.goto(BASE + path); await p.waitForTimeout(o.js === false ? 100 : 700); return p;
}
const T = (p, id) => p.locator("#" + id).evaluate((n) => n.textContent.replace(/\s+/g, " ").trim());
async function run(name, path, f, o) { const p = await open(path, o); try { await f(p); check(name + ": no script error", !p.errors.length, p.errors.join()); } catch (e) { check(name + ": completed", false, e.message); } await p.context().close(); }
// The orbit in words leaves out the last sentence about the kept validators; the caption beside it and the table say it.
const brief = (t) => t.replace(" They are not the list, and their answers renew nothing.", "");
const next = async (p) => { await p.clock.fastForward(21000); await p.waitForTimeout(500); };
const testnet = (name) => { net = TESTNET; O = load(SCENARIOS[name][0]); HL = load(SCENARIOS[name][1]); S = { height: O.agreement_detail && O.agreement_detail.median_block }; };
// The made-up mainnet: the recorded bodies under its names, with the lists and the watch a round of node-cases.fixture.mjs gives.
function mainnet(r) {
  net = MAINNET; O = load("organism-seeds_only.json"); HL = load("health-seeds_only.json"); if (r) put(r);
  const t = at(); S = { active: 20, asListed: 19, height: 38034, network: "demos-mainnet", named: { steps: [[t - 4.6 * 86400000, 7], [t - 86400000, 19]], listedFrom: t - 5 * 3600000 } };
}
const put = (r, observedAt = r.at) => { O = structuredClone(O); HL = structuredClone(HL); O.observed_at = HL.observed_at = new Date(observedAt).toISOString(); HL.on_chain_validators = r.on_chain_validators; HL.validator_watch = r.validator_watch; };

// Every word a page shows or gives to a screen reader, with all sections open: text, names of controls and drawings, tips, placeholders.
// raw: on the pages that document the API, a field name, a field's value or an example set as code is a name, not DNO's word about a node; it
// reads as "field".
const words = (p, raw = false) => p.evaluate((raw) => {
  document.querySelectorAll("details").forEach((d) => { d.open = true; });
  const menu = document.getElementById("menu-btn"); if (menu && menu.getAttribute("aria-expanded") === "false" && menu.offsetWidth) menu.click();
  const out = [document.title], block = new Set(["inline", "inline-block", "contents"]);
  const walk = (n) => {
    if (n.nodeType === 3) return n.textContent;
    if (n.nodeType !== 1 || ["SCRIPT", "STYLE", "NOSCRIPT", "TEMPLATE"].includes(n.tagName)) return "";
    for (const a of ["aria-label", "title", "alt", "placeholder"]) if (n.getAttribute(a)) out.push(n.getAttribute(a));
    if (n.hidden || getComputedStyle(n).display === "none") return "";
    if (raw && n.matches("code, pre, .val")) return "field";
    const t = [...n.childNodes].map(walk).join(""); return block.has(getComputedStyle(n).display) || n.namespaceURI.endsWith("svg") && n.tagName !== "text" ? t : "\n" + t + "\n";
  };
  out.push(...walk(document.body).split("\n")); return out.map((s) => s.replace(/\s+/g, " ").trim()).filter(Boolean);
}, raw);
// Never on a page, about a validator or a node: these words. The sentences below use one of them to say what DNO does not know; each is
// allowed word for word, and a new one has to be added here to pass.
const NEVER = /\b(proof that|proves|proven|safe|unsafe|safely|healthy|unhealthy|online|offline|down|up and running|flag set|flag not set|pass|passed|fail(?:s|ed)? the)\b/i;
// The pages of prose also say that a height passed another and that a probe failed: there only the words for a node's or a network's state count.
const NEVER_PROSE = /\b(proof that|proves|proven|safe|unsafe|safely|healthy|unhealthy|online|offline|down|up and running|(?<!peerlist presence )flag (?:not )?set)\b/i;
const DENIALS = JSON.parse(readFileSync(join(HERE, "wording-exemptions.json"), "utf8"));
const DECISION = /^(Satisfied|Not satisfied|Could not evaluate)$/;
const seen = new Set(), scan = async (p, where, { least = 100, raw = false } = {}) => {
  const all = await words(p, raw), never = raw ? NEVER_PROSE : NEVER, bad = [], sentence = (t) => t.split(/(?<=[.!?])\s+/);
  for (const t of all) for (const s of sentence(t)) { if (!never.test(s) && !publicLanguageHit(s)) continue; const e = DENIALS.find((d) => s.includes(d)); if (e) seen.add(e); if (!e || never.test(s.split(e).join("")) || publicLanguageHit(s.split(e).join(""))) bad.push(s); }
  check("LOCK-PUBLIC-WORDING " + where + ": every word with all sections open (" + all.join(" ").split(/\s+/).length + " words) keeps to the public wording", all.length > least && bad.length === 0, [...new Set(bad)]);
  const dec = await p.$$eval("[data-decision], .decision-word", (x) => x.map((n) => n.textContent.trim())); check("LOCK-PUBLIC-WORDING " + where + ": decision words, where there are any, are the three allowed", dec.every((d) => DECISION.test(d)), dec);
};
try {
  const c = await nodeCases(); await c.answers(); const before = await c.round();
  console.log("[READING_CHECK] wording, both pages, both networks, readable and not");
  for (const path of PAGES) {
    for (const name of Object.keys(SCENARIOS)) { testnet(name); await run("wording " + path + " testnet " + name, path, (p) => scan(p, path + " testnet, " + name)); }
    testnet("seeds_only"); down = true; await run("wording " + path + " nothing read", path, (p) => scan(p, path + " testnet, nothing could be read")); down = false;
    testnet("seeds_only"); await run("wording " + path + " without JavaScript", path, async (p) => { const t = (await p.content()).replace(/<!--[\s\S]*?-->|<(script|style)\b[\s\S]*?<\/\1>/g, "").replace(/<[^>]+>/g, " ").replace(/\s+/g, " "); const s = DENIALS.reduce((a, d) => a.split(d).join(" "), t).split(/(?<=[.!?])\s+/).filter((x) => NEVER.test(x)); for (const d of DENIALS) if (t.includes(d)) seen.add(d); check("LOCK-PUBLIC-WORDING " + path + " as served without JavaScript", s.length === 0, s); }, { js: false });
    mainnet(before); await run("wording " + path + " mainnet", path, (p) => scan(p, path + " mainnet"), {});
    mainnet(before); await run("wording " + path + " mainnet phone", path, (p) => scan(p, path + " mainnet at 390 px"), { width: 390 });
  }
  for (const path of OTHER) for (const n of [TESTNET, MAINNET]) {
    testnet("seeds_only"); net = n; const name = path + (n === MAINNET ? " mainnet" : " testnet");
    await run("wording " + name, path, (p) => scan(p, name, { least: path === "/404" ? 10 : 30, raw: true }));
    if (path === "/reference") { await run("wording " + name + " store closed", path + "?closed", (p) => scan(p, name + ", store closed", { least: 10, raw: true }));
      await run("REFERENCE-PEERLIST-WORDING " + name, path, async (p) => { const rows = await p.$$eval("#peer-listed tbody tr", (x) => x.map((r) => r.children[1].textContent)); check("REFERENCE-PEERLIST-WORDING " + name + ": flag true, flag false, and not in the latest crawl each have their words; 'online' and 'dialed' describe no row", JSON.stringify(rows) === JSON.stringify(["peerlist presence flag set", "peerlist presence flag not set", "not listed in the latest crawl"]) && /Not dialed\./.test(await p.textContent("#peer-listed")), rows); }); }
  }
  check("LOCK-PUBLIC-WORDING no allowed sentence is left over: each is on a page", DENIALS.every((d) => seen.has(d)), DENIALS.filter((d) => !seen.has(d)));

  console.log("[READING_CHECK] what each page holds, and the way between them");
  mainnet(before);
  await run("LOCK-SECTION-ORDER", "/", async (p) => {
    const q = await p.evaluate(() => { const top = [...document.querySelectorAll("main section")].filter((n) => !n.parentElement.closest("section")).map((n) => n.id), a = document.getElementById("about-demos"), main = document.querySelector("main"), foot = document.querySelector("footer"); let n = a, after = []; while (n !== document.body) { for (let s = n.nextElementSibling; s; s = s.nextElementSibling) if (s !== foot && !["SCRIPT", "STYLE"].includes(s.tagName) && s.checkVisibility()) after.push(s.outerHTML.slice(0, 80)); n = n.parentElement; }
      return { top, after, gap: Math.round(foot.getBoundingClientRect().top - a.getBoundingClientRect().bottom) }; });
    check("LOCK-SECTION-ORDER on the drawn homepage New to Demos is last and the footer follows it directly", q.top.at(-1) === "about-demos" && q.top.length === 8 && q.after.length === 0 && q.gap >= 0 && q.gap <= 90, q);
    await p.click("#to-reading"); await p.waitForTimeout(700); check("the link under New to Demos opens /reading", new URL(p.url()).pathname === "/reading" && (await T(p, "cycle-title")) === "The full reading, field by field", p.url());
  });
  for (const a of MOVED_ANCHORS) { const p = await open("/#" + a); await p.waitForTimeout(150); const u = new URL(p.url()), y = await p.evaluate((id) => { const n = document.getElementById(id); return !!n && n.checkVisibility(); }, a); check("LEGACY-FRAGMENT-PARITY an old link /#" + a + " arrives at its section on /reading", u.pathname === "/reading" && u.hash === "#" + a && y, p.url()); await p.context().close(); }
  await run("LEGACY-FRAGMENT-PARITY no JavaScript", "/#limits", async (p) => { const u = new URL(p.url()), seen = await p.locator("#to-reading").isVisible(), words = await T(p, "to-reading"); await p.click("#to-reading"); check("LEGACY-FRAGMENT-PARITY without JavaScript an old link stays on the homepage (a server never sees the fragment), and one plain link there leads to /reading", u.pathname === "/" && seen && /full reading/i.test(words) && new URL(p.url()).pathname === "/reading", [u.href, words, p.url()]); }, { js: false });
  for (const net2 of ["testnet", "mainnet"]) for (const js of [true, false]) await run("SUBPAGE-SAFEGUARD-PARITY tables " + net2 + (js ? "" : ", no JavaScript"), "/reading", async (p) => {
    const rows = (q, id) => q.$$eval("table#" + id + " tbody tr, #" + id + " tbody tr, tbody#" + id + " tr", (x) => x.map((r) => [...r.children].map((c) => c.textContent.trim()))), ids = ["tb-orbit", "n-val", "n-h", "n-p", "n-age", "n-s", "n-l"];
    const h = await open("/", { js }), bad = []; for (const id of ids) { const a = await rows(h, id), b = await rows(p, id); if ((!b.length && !(net2 === "testnet" && (id === "n-p" || id === "n-age"))) || JSON.stringify(a) !== JSON.stringify(b)) bad.push([id, a.length, b.length]); } await h.context().close();
    check("SUBPAGE-SAFEGUARD-PARITY " + net2 + (js ? "" : ", without JavaScript") + ": the seven tables have the same rows on /reading as on the homepage", bad.length === 0, bad);
  }, { js, ...(net2 === "testnet" ? (testnet("seeds_only"), {}) : (mainnet(before), {})) });

  console.log("[READING_CHECK] a listed validator that stops, returns or lags, on the drawn page (provenance: " + PROVENANCE + ")");
  const dots = (p) => p.$$eval("#map-svg .vdot", (x) => x.reduce((a, d) => { a[d.dataset.k] = (a[d.dataset.k] || 0) + Number(d.dataset.n || 1); return a; }, {}));
  const cells = (p) => p.$$eval("#dot-groups .k-vdot", (x) => x.map((n) => n.getAttribute("aria-label").replace(/,.*/, "")).reduce((a, k) => { a[k] = (a[k] || 0) + 1; return a; }, {}));
  const all = async (p) => (await words(p)).join("\n"), untimed = (s) => s.replace(/\d\d:\d\d(:\d\d)?|\b\d+ (s|min|h)\b/g, "TIME"), clock = (r) => new Date(r.at).toISOString().slice(11, 19);
  await c.refuses(); const refused = await c.round();
  const twin = await nodeCases(); await twin.answers(); await twin.round(); await twin.silent(); const silent = await twin.round({ wait: 3000 }); await twin.close();
  const own = c.node.key; c.node.key = "0x" + "9".repeat(64); await c.answers(); const other = await c.round(); c.node.key = own; const back = await c.round();
  c.node.height = () => c.world.height - 400; const lag = await c.round(); await c.close();
  mainnet(before);
  await run("NO-ANSWER-REJECT", "/", async (p) => {
    check("NO-ANSWER-REJECT start: 20 dots in the answered group", (await dots(p)).self === 20 && (await T(p, "ho-cnt-self")) === "20", await dots(p));
    put(refused); await next(p); const d = await dots(p), q = await cells(p);
    check("NO-ANSWER-REJECT in the next round its dot has left the answered group and stands under No usable answer", d.self === 19 && d.silent === 1 && q["Answered as listed"] === 19 && q["No usable answer"] === 1 && (await T(p, "ho-cnt-self")) === "19" && (await T(p, "ho-cnt-silent")) === "1", [d, q]);
    check("NO-ANSWER-REJECT the list still counts it, on its own clock", (await T(p, "hc-gw")) === "20" && (await T(p, "hc-gw-clock")).includes(clock(refused)), [await T(p, "hc-gw"), await T(p, "hc-gw-clock")]);
    await scan(p, "/ with one validator that gives no answer");
  });
  mainnet(before);
  await run("NO-ANSWER-REJECT /reading", "/reading", async (p) => {
    const bars = () => p.$$eval("#g-f > li", (x) => Object.fromEntries(x.map((n) => { const m = n.textContent.replace(/\s+/g, " ").trim().match(/^(.*?) ?(\d+)$/); return m ? [m[1], Number(m[2])] : [n.textContent, null]; }))), b0 = await bars();
    put(refused); await next(p); const b = await bars();
    check("NO-ANSWER-REJECT on /reading the bars move with it: 20 listed, 19 answered as listed, 1 without a usable answer", b0["Answered as listed"] === 20 && b["Listed ACTIVE"] === 20 && b["Answered as listed"] === 19 && b["No usable answer"] === 1, [b0, b]);
  });
  for (const path of PAGES) {
    const say = async (r) => { mainnet(before); const p = await open(path); put(r); await next(p); const t = untimed(await all(p)), svg = path === "/" ? await dots(p) : null; await p.context().close(); return [t, JSON.stringify(svg)]; };
    const a = await say(refused), b = await say(silent), la = a[0].split("\n"), lb = b[0].split("\n");
    check("DIAL-OUTCOME-SPLIT " + path + ": after a refusal and after three seconds of silence the whole page reads the same, word for word", a[0].length > 3000 && a[0] === b[0] && a[1] === b[1], la.filter((x, i) => x !== lb[i]).slice(0, 4));
  }
  mainnet(before);
  await run("REJOIN-NO-STALE-DOT", "/", async (p) => {
    const same = async () => { const d = await dots(p); return d.self === 19 && !(d.self > 19); }, round = async () => await T(p, "hc-watch-clock");
    put(refused); await next(p); const gone = await same(), t = await round();
    put(before); await next(p); check("REJOIN-NO-STALE-DOT an earlier answer that a cache hands out again does not bring the dot back, nor its clock", gone && await same() && (await round()) === t, [await dots(p), await round(), t]);
    down = true; await next(p); check("REJOIN-NO-STALE-DOT a read that fails does not either: what is kept is the last round, without the dot", await same(), await dots(p)); down = false;
    put(other); await next(p); check("REJOIN-NO-STALE-DOT an answer with another key stands under Another key", (await dots(p)).self === 19 && (await dots(p)).other === 1, await dots(p));
    put(back); await next(p); check("REJOIN-NO-STALE-DOT its own key in a new round brings it back, with that round's time", (await dots(p)).self === 20 && !(await dots(p)).other && (await round()).includes(clock(back)), [await dots(p), await round()]);
  });
  // The public observation, the list read and the watch round have three clocks. Each is moved here on its own.
  for (const path of PAGES) {
    mainnet(before); const t = refused.at + 5000, id = path === "/" ? { n: "ho-cnt-self", at: "hc-watch-clock", listAt: "hc-gw-clock" } : { n: "vn-answered", at: "x-at-check", listAt: "x-at-list" };
    put(refused, t);
    await run("HEALTH-COMPONENT-CLOCK-NONREGRESSION " + path, path, async (p) => {
      const N = "HEALTH-COMPONENT-CLOCK-NONREGRESSION " + path + ": ", kept = () => p.evaluate((ids) => { const t = (id) => document.getElementById(id).textContent.replace(/\s+/g, " "), time = (id) => (t(id).match(/\d\d:\d\d:\d\d/) || [""])[0]; return { watch: time(ids.at), self: parseInt(t(ids.n), 10), list: time(ids.listAt), observed: time("obs-at"), old: /validator list is old|more than 5 minutes older than this observation/.test(document.querySelector("main").textContent) }; }, id),
        hms = (t) => new Date(t).toISOString().slice(11, 19), is = (k, watch, list, seen) => k.watch === hms(watch.validator_watch.round_at) && k.self === watch.validator_watch.answered_as_listed && k.list === hms(list.on_chain_validators.observed_at) && k.observed === hms(seen);
      const mix = (list, watch, seen) => put({ ...watch, on_chain_validators: list.on_chain_validators }, seen);
      const first = await kept(); check(N + "it starts with the round in which one validator gave no answer", is(first, refused, refused, t), first);
      put(before, t); await next(p); check(N + "the same observation with an earlier round and list takes nothing back", is(await kept(), refused, refused, t), await kept());
      put(before, t + 1000); await next(p); check(N + "a later observation with an earlier round and list is taken for the seeds, and the later round and list stay", is(await kept(), refused, refused, t + 1000), await kept());
      mix(back, before, t + 1000); await next(p); check(N + "a later list with an earlier round: the list is taken, the round stays", is(await kept(), refused, back, t + 1000), await kept());
      mix(before, back, t + 1000); await next(p); check(N + "a later round with an earlier list: the round is taken, the list stays, and the validator that answers again counts again", is(await kept(), back, back, t + 1000), await kept());
      put(before, t - 1000); await next(p); check(N + "an earlier observation takes nothing back", is(await kept(), back, back, t + 1000), await kept());
      put({ on_chain_validators: { state: "pending", observed_at: null }, validator_watch: { state: "pending", round_at: null } }, t + 1000); await next(p); check(N + "the same observation from before the first round takes nothing back", is(await kept(), back, back, t + 1000), await kept());
      put(before, Date.parse(back.validator_watch.round_at) + 400000); await next(p);
      const old = await kept(); check(N + "what is kept keeps its own age: 400 s later the page says that the list or the round is old", old.watch === hms(back.validator_watch.round_at) && old.old && !first.old, old);
    });
  }
  // READING-H24-BOUNDARY: every state of DAHR, of the own posts, of a failed read, and without JavaScript.
  const visible = (p) => p.evaluate(() => { const w = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT); let n; while ((n = w.nextNode())) if (/is never posted on chain/.test(n.textContent)) { const e = n.parentElement; if (e.checkVisibility({ checkOpacity: true, checkVisibilityCSS: true }) && e.getBoundingClientRect().height > 0) return true; } return false; });
  for (const path of PAGES) {
    const states = { "DAHR available": { attestation: { available: true, last_count: 2, last_ok_at: null } }, "DAHR not available": { attestation: { available: false, last_count: 0, last_ok_at: null } }, "no attestation field": { attestation: undefined }, "own posts not disabled": { on_chain_publication: "unavailable" }, "/health not read": null };
    for (const [name, x] of Object.entries(states)) { mainnet(back); if (x) Object.assign(HL, x); else down = true; const p = await open(path), dahr = path === "/reading" ? await p.evaluate(() => { const b = document.getElementById("dahr-block"); return b.hidden ? null : b.textContent.replace(/\s+/g, " ").trim(); }) : undefined;
      check("READING-H24-BOUNDARY " + path + ", " + name + ": the reading is said never to be posted", await visible(p));
      if (path === "/reading") check("READING-H24-BOUNDARY " + path + ", " + name + ": DAHR is said on its own, only as it was read", name === "DAHR available" ? /DAHR was attempted/.test(dahr) : name === "DAHR not available" ? /^DAHR attestation unavailable/.test(dahr) : name === "own posts not disabled" ? dahr === null || /on_chain_publication unavailable/.test(dahr) : dahr === null, dahr);
      down = false; await p.context().close(); }
    mainnet(back); const p = await open(path, { js: false }); check("READING-H24-BOUNDARY " + path + ", without JavaScript: the reading is said never to be posted", await visible(p)); await p.context().close();
  }
  // What the reading rests on, drawn: the same words in the strip, the sentence, the orbit's centre, its text and its table; one hollow mark
  // for each validator in a seed's place; and the page as served says the same before a script runs.
  const MODES = { seeds_only: ["2 seeds", 0], seed_and_validators: ["1 seed + 4 public validators", 4], validators_only: ["5 public validators", 5], insufficient: ["no reading", 0] };
  const POOL = { basis: "gateway_list_and_block", admitted_at: { oldest: "2026-12-29T01:00:00.000Z", newest: "2026-12-29T02:00:00.000Z" }, member_at: { oldest: "2026-12-29T03:00:00.000Z", newest: "2026-12-29T04:00:00.000Z" }, qualified_at: { oldest: "2026-12-29T03:30:00.000Z", newest: "2026-12-29T04:10:00.000Z" } };
  const placed = (name, main) => { testnet(name); if (!main) return; const w = O.witnesses, d = O.agreement_detail, nodes = HL.publicNodes, status = O.status, reason = O.status_reason; mainnet(before); O.status = status; O.status_reason = reason; O.agreement_detail = d; HL.publicNodes = nodes; O.witnesses = structuredClone(w); if (MODES[name][1]) { O.witnesses.validators.list_agreed_at = null; O.witnesses.validators.pool = POOL; } };
  const says = (p) => p.evaluate(() => { const t = (id) => { const n = document.getElementById(id); return n && n.textContent.replace(/\s+/g, " ").trim(); }, row = document.querySelector("#tb-orbit tr"), core = document.querySelector("#map-svg [data-sub]");
    return { strip: t("hero-rests"), sentence: t("hero-sentence"), alt: t("map-alt"), row: [...row.children].map((c) => c.textContent), centre: core && core.textContent, marks: document.querySelectorAll("#map-svg .stand").length, legend: document.getElementById("ho-stand") ? !document.getElementById("ho-stand").hidden && t("ho-cnt-stand") : null, line: t("fallback-disclosure"), detail: t("branch-standins") }; });
  for (const main of [false, true]) for (const [name, [words, n]] of Object.entries(MODES)) for (const path of PAGES) { const where = path + (main ? " mainnet, " : " testnet, ") + name;
    placed(name, main); await run("ORBIT-SOURCE-MODE " + where, path, async (p) => {
      const j = await says(p), q = await open(path, { js: false }), s = await says(q), line = words === "no reading" ? "No reading this time." : "Rests on " + words + "."; await q.context().close();
      check("ORBIT-SOURCE-MODE " + where + ": strip and table say " + words + (path === "/" ? ", and so do the orbit's text" + (n ? ", its centre, " + n + " hollow marks, the legend and the sentence" : "; no mark and no legend for a stand-in") : ""), j.strip === line && j.row[0] === "This reading rests on" && j.row[1] === words && (path !== "/" || j.alt.includes(n || name === "seeds_only" ? "It rests on " + words + "." : "No height in this observation.") && j.marks === n && j.legend === (n ? String(n) : false) && j.sentence.includes("rests on " + words) === n > 0 && (!n || j.centre === words.toUpperCase())), j);
      check("ORBIT-SOURCE-MODE " + where + ": the page as served says the same without JavaScript", s.strip === j.strip && s.row[1] === j.row[1] && s.alt === j.alt && s.legend === j.legend && s.sentence === j.sentence && s.detail === j.detail, [s, j]);
      check("FALLBACK-DISCLOSURE-PARITY " + where + ": " + (n ? n + " stood in on the page, as in /organism" + (path === "/reading" ? ", with each clock apart" : "") : "nothing is said about stand-ins"), n ? j.line.startsWith(n + " public validators stood in for a missing seed in this reading. DNO does not check who runs them.") && (path === "/" || j.detail.includes(n + " counted.") && (!main || ["Kept since:", "Last named by a block two seeds returned:", "Last answered as listed at the seeds' height:"].every((x) => j.detail.includes(x)))) : j.line === "" && !j.detail, [j.line, j.detail]);
    }); }
  mainnet(before); HL.on_chain_validators = { state: "unavailable", active: null, observed_at: HL.on_chain_validators.observed_at, latest_block: null }; HL.validator_watch = { state: "unavailable", round_at: HL.validator_watch.round_at, kept_pool: { state: "observed", read_at: HL.validator_watch.round_at, kept: 8, no_answer: 1, answered_as_listed: 7, at_seed_height: 7, ...POOL } };
  for (const path of PAGES) await run("kept validators " + path, path, async (p) => { const row = (await p.$$eval("#tb-orbit tr", (x) => x.map((r) => [...r.children].map((c) => c.textContent)))).at(-1), cap = path === "/" ? await T(p, "map-cap") : row[1], alt = path === "/" ? await T(p, "map-alt") : brief(row[1]);
    check("QUALIFIED-CANDIDATE-RETENTION " + path + ": without a usable list the page says what the kept validators answered, and that they are not the list", row[0] === "Kept validators" && /^No validator list can be used right now\. DNO asked the 8 validators it keeps: 7 answered as listed, .* They are not the list, and their answers renew nothing\.$/.test(row[1]) && cap.includes(row[1]) && alt.includes(brief(row[1])) && (path === "/reading" || await p.locator("#map-svg .vdot").count() === 0), [row, cap, alt]); });
  // R8-ORBIT-CENTRE-COHORT, drawn: /organism and /health are a minute apart and count the seeds differently. The centre is /organism's
  // alone; each seed's mark, label and row is /health's, with /health's time.
  {
    const seen = (n) => (x, i) => i < n ? { ...x, ok: true, block: 14611, height_source: "self", latencyMs: 90 + i } : { ...x, ok: false, block: null, latencyMs: null }, wit = (mode, own, counted) => ({ mode, counted: own + (counted || 0), public_seeds: { configured: 3, answered: own, own_height: own }, validators: counted ? { read: 8, own_height: counted, counted, list_agreed_at: null, pool: POOL } : null });
    const drawn = (p) => p.evaluate(() => { const q = (s) => { const n = document.querySelector("#map-svg [" + s + "]"); return n && n.textContent; }, rows = [...document.querySelectorAll("#tb-orbit tr")].map((r) => [...r.children].map((c) => c.textContent));
      return { value: q("data-core"), sub: q("data-sub"), tone: document.querySelector("#map-svg [data-sub]").dataset.tone, clock: q("data-clock"), marks: [...document.querySelectorAll("#map-svg .seed")].map((n) => n.dataset.on), labels: [...document.querySelectorAll("#map-svg [data-ms]")].map((n) => n.textContent), alt: document.getElementById("map-alt").textContent, rests: rows[0], seeds: rows.filter((r) => /^Public seed/.test(r[0])) }; });
    const cases = [["three seeds in the reading, one in a later /health", wit("seeds_only", 3), 1, "3 / 3 SEEDS ALIGNED", "ok"], ["two seeds in the reading, three in a later /health", wit("seeds_only", 2), 3, "2 / 3 SEEDS GAVE A HEIGHT", "warn"], ["one seed and seven validators, three seeds in a later /health", wit("seed_and_validators", 1, 7), 3, "1 SEED + 7 PUBLIC VALIDATORS", "warn"],
      ["eight validators and no seed, three seeds in a later /health", wit("validators_only", 0, 8), 3, "8 PUBLIC VALIDATORS", "warn"], ["a reading that does not say what it rests on, three seeds in a later /health", undefined, 3, "SOURCE BASIS NOT REPORTED", "warn"]];
    for (const [name, w, n, sub, tone] of cases) {
      const N = "R8-ORBIT-CENTRE-COHORT " + name + ": "; mainnet(before); O.witnesses = w; const own = w ? w.public_seeds.own_height : 3; O.agreement_detail = { ...O.agreement_detail, aligned_nodes: Math.max(own, 2), total_nodes: Math.max(own, 2) };
      const t = at(), hms = (x) => new Date(x).toISOString().slice(0, 19).replace("T", " ") + " UTC", hm = (x) => new Date(x).toISOString().slice(11, 16) + " UTC", tall = O.agreement_detail.median_block.toLocaleString("en-US"), full = HL.publicNodes.slice(0, 3); HL.observed_at = new Date(t + 60000).toISOString(); HL.publicNodes = full.map(seen(n));
      await run(N + "the page", "/", async (p) => {
        const d = await drawn(p); check(N + "height, caption, tone and clock in the centre are the reading's", d.value === tall && d.sub === sub && d.tone === tone && d.clock === hms(t), d);
        check(N + "the seeds' marks, labels and rows are /health's, each row with /health's time", d.marks.filter((x) => x === "true").length === n && d.labels.filter((x) => x === "no answer").length === 3 - n && d.seeds.length === 3 && d.seeds.filter((r) => r[1] === "no answer").length === 3 - n && d.seeds.every((r) => r[2] === hm(t + 60000)) && (!w || d.rests[2] === hm(t)) && d.alt.includes("Public seeds, " + hms(t + 60000) + ": " + n + " of 3 answered"), d);
        await p.focus("#map-svg"); await p.keyboard.press("Home"); const say = await T(p, "map-say"); check(N + "a seed read with the keyboard gives /health's time", say.includes(hm(t + 60000)) && !say.includes(hm(t)), say);
        const q = await open("/", { js: false }), s = await T(q, "map-alt"); await q.context().close(); check(N + "the page as served says the same without JavaScript", s === d.alt, [s, d.alt]);
        O = structuredClone(O); O.observed_at = new Date(t + 120000).toISOString(); O.agreement_detail.median_block += 12; await next(p); const e = await drawn(p);
        check(N + "a later reading moves the centre's height and clock together, and no seed's", e.value === O.agreement_detail.median_block.toLocaleString("en-US") && e.clock === hms(t + 120000) && e.sub === sub && e.seeds.every((r) => r[2] === hm(t + 60000)), e);
      });
    }
  }
  // R8-KEPT-POOL-CLOCK, drawn: what the kept validators answered has one time, read_at. No later time around it makes it current or takes
  // it back. The pages say it in the orbit's table (both), its caption and text (homepage) and the watch's caption (/reading).
  {
    const iso = (t) => new Date(t).toISOString(), hms = (t) => iso(t).slice(11, 19) + " UTC", N0 = "R8-KEPT-POOL-CLOCK ", OLD = /is no longer current\.$/;
    const pool = (n, readAt, x = {}) => ({ state: "observed", read_at: typeof readAt === "number" ? iso(readAt) : readAt, kept: 8, no_answer: 8 - n, answered_as_listed: n, at_seed_height: n, ...POOL, ...x });
    const body = (seen, roundAt, kept, state = "no_agreed_list") => put({ on_chain_validators: { state: "not_agreed", active: null, observed_at: iso(roundAt === null ? seen : roundAt), latest_block: null }, validator_watch: { state, round_at: roundAt === null ? null : iso(roundAt), kept_pool: kept } }, seen);
    const line = async (p, path) => { const rows = await p.$$eval("#tb-orbit tr", (x) => x.map((r) => [...r.children].map((c) => c.textContent))), k = rows.find((r) => r[0] === "Kept validators"), t = k ? k[1] : null, also = path === "/" ? [await T(p, "map-cap"), await T(p, "map-alt")] : [await T(p, "vw-cap")]; return { t, at: k && k[2], everywhere: t !== null && also[0].includes(t) && also.slice(1).every((x) => x.includes(brief(t)) && !/renew nothing/.test(x)), also }; };
    const says = (n, t) => "No validator list can be used right now. DNO asked the 8 validators it keeps: " + n + " answered as listed, " + t + ". They are not the list, and their answers renew nothing.";
    for (const path of PAGES) {
      const N = N0 + path + ": ", t = before.at + 600000; mainnet(before); body(t, t - 10000, pool(7, t - 10000));
      await run(N + "a pool that is read again and again", path, async (p) => {
        const a = await line(p, path); check(N + "a current answer, with its own time, while the watch has no agreed list", a.t === says(7, hms(t - 10000)) && a.everywhere, a);
        body(t + 20000, t - 70000, pool(3, t - 70000)); await next(p); const b = await line(p, path); check(N + "an older answer in a later body does not replace the newer one, nor its time", b.t === a.t && b.everywhere, b);
        body(t + 40000, t + 35000, pool(3, t - 70000)); await next(p); const c = await line(p, path); check(N + "nor inside a watch with a later round time", c.t === a.t && c.everywhere, c);
        body(t + 60000, t + 55000, pool(5, t + 55000)); await next(p); const d = await line(p, path); check(N + "a later answer replaces it, with its own time", d.t === says(5, hms(t + 55000)) && d.everywhere, d);
        body(t + 80000, null, pool(4, t + 75000), "unavailable"); await next(p); const e = await line(p, path); check(N + "a valid later answer stands while the outer watch is unavailable and gives no time", e.t === says(4, hms(t + 75000)) && e.everywhere, e);
        put({ on_chain_validators: before.on_chain_validators, validator_watch: { ...before.validator_watch, round_at: iso(t + 95000), kept_pool: null } }, t + 100000); await next(p); const f = await line(p, path); check(N + "when a list is back, no earlier answer of the pool is kept beside it", f.t === null && (path === "/reading" || (await dots(p)).self === before.validator_watch.answered_as_listed), f);
      });
      // R10-POOL-MERGE-ORDER, drawn: body, watch and pool each arrive with a time of their own. The later pool is shown, whichever watch is kept.
      const M = "R10-POOL-MERGE-ORDER " + path + ": "; mainnet(before); body(t, t - 10000, pool(7, t - 20000));
      await run(M + "pools that come with the other watch", path, async (p) => {
        const a = await line(p, path); check(M + "a pool with an earlier time than its watch is shown with its own", a.t === says(7, hms(t - 20000)) && a.everywhere, a);
        body(t + 20000, t - 15000, pool(5, t + 10000)); await next(p); const b = await line(p, path); check(M + "a later body with an earlier watch and a later pool: the later pool is shown", b.t === says(5, hms(t + 10000)) && b.everywhere, b);
        body(t + 12000, t + 15000, pool(3, t + 5000)); await next(p); const c = await line(p, path); check(M + "an earlier body with a later watch and an earlier pool: the later pool stays, with its time", c.t === b.t && c.everywhere, c);
        put({ on_chain_validators: { ...before.on_chain_validators, observed_at: iso(t + 50000) }, validator_watch: { ...before.validator_watch, round_at: iso(t + 50000), kept_pool: null } }, t + 55000); await next(p); const d = await line(p, path); check(M + "a later watch with a usable list and no pool takes the pool away", d.t === null && (path === "/reading" || (await dots(p)).self === before.validator_watch.answered_as_listed), d);
        body(t + 70000, t + 40000, pool(6, t + 40000)); await next(p); const e = await line(p, path); check(M + "and an earlier watch in a later body does not bring one back", e.t === null, e);
      });
      mainnet(before); body(t, t - 5000, pool(7, t - 400000)); await run(N + "an expired time in a fresh body", path, async (p) => { const a = await line(p, path), q = await open(path, { js: false }), s = await q.$$eval("#tb-orbit tr", (x) => x.map((r) => [...r.children].map((c) => c.textContent)).find((r) => r[0] === "Kept validators")); await q.context().close();
        check(N + "an expired time in a fresh body: no answer is shown as current, and the time said is its own", OLD.test(a.t) && !/answered as listed/.test(a.t) && a.t.includes(hms(t - 400000)) && a.everywhere, a); check(N + "an expired time in a fresh body: the page as served says the same without JavaScript", s[1] === a.t, [s, a.t]); });
      mainnet(before); body(t, t - 285000, pool(7, t - 285000)); if (path === "/") await run(N + "a time that runs out on the page", path, async (p) => { const a = await line(p, path); await p.clock.runFor(16000); await p.waitForTimeout(100); const b = await line(p, path); check(N + "it runs out on the open page, before another body arrives", a.t === says(7, hms(t - 285000)) && OLD.test(b.t) && b.everywhere, [a, b]); });
      for (const bad of [null, "soon"]) { mainnet(before); body(t, t - 5000, pool(7, bad)); await run(N + "read_at " + bad, path, async (p) => { const a = await line(p, path); check(N + "read_at " + bad + ": the time is said to be missing, and no other clock stands in its place", a.t === says(7, "time not reported") && a.at === "time not reported" && a.everywhere, a); }); }
      const texts = []; for (const [name, kept] of [["not read", null], ["observed zero", pool(0, t - 5000)], ["empty", pool(0, t - 5000, { state: "empty", kept: 0 })], ["stale", pool(0, t - 400000, { state: "stale", answered_as_listed: null })], ["a fault of DNO's own", pool(0, t - 5000, { state: "read_fault", answered_as_listed: null })]]) { mainnet(before); body(t, t - 5000, kept); const p = await open(path), a = await line(p, path); texts.push(a.t === null && path === "/" ? a.also[0] : a.t); await p.context().close(); }
      check(N + "not read, observed zero, empty, stale and a fault of DNO's own are five different statements", new Set(texts).size === 5 && (texts[0] === null || /not read right now\. That is not zero\./.test(texts[0])) && /: 0 answered as listed/.test(texts[1]) && /keeps no validator to ask\.$/.test(texts[2]) && OLD.test(texts[3]) && /is not known\.$/.test(texts[4]), texts);
    }
  }
  // The orbit in words. It follows the reading, not the clock: a page that only gets older says nothing again.
  placed("seed_and_validators", true);
  await run("ORBIT-TEXT-ALT", "/", async (p) => {
    const alt = () => T(p, "map-alt"), a = await alt(); await p.evaluate(() => { window.__n = 0; new MutationObserver((m) => { window.__n += m.length; }).observe(document.getElementById("map-alt"), { childList: true, characterData: true, subtree: true }); });
    await p.clock.runFor(15000); check("ORBIT-TEXT-ALT fifteen seconds of a running clock change nothing in it, and it is no live region", (await alt()) === a && (await p.evaluate(() => window.__n)) === 0 && (await p.evaluate(() => !document.getElementById("map-alt").closest("[aria-live]"))), a);
    check("ORBIT-TEXT-ALT the drawing is described by it, takes the keyboard, and its own parts are hidden from a screen reader", await p.evaluate(() => { const s = document.getElementById("map-svg"), n = document.getElementById("map-alt"), q = n.getBoundingClientRect(); return s.getAttribute("aria-describedby") === "map-alt" && s.tabIndex === 0 && /arrow keys/.test(s.getAttribute("aria-label")) && s.querySelector("svg").getAttribute("aria-hidden") === "true" && n.checkVisibility() && q.width <= 1.5 && q.height <= 1.5; }));
    await p.focus("#map-svg"); const said = new Set(); for (let i = 0; i < 9; i++) { await p.keyboard.press("ArrowRight"); said.add(await T(p, "map-say")); } check("ORBIT-SOURCE-MODE a stand-in's mark can be read with the keyboard, without a name, number, key or address", [...said].some((t) => /seed's place/.test(t)) && ![...said].some((t) => /0x|:\d{5}|validator \d/i.test(t)), [...said]);
    await p.click("#btn-pause"); await p.waitForTimeout(100); check("ORBIT-TEXT-ALT paused: it says first that it is a snapshot", (await alt()) === "Snapshot. Updates are paused. " + a, await alt());
    await p.click("#btn-pause"); await next(p); check("ORBIT-TEXT-ALT resumed: the word is gone again", (await alt()) === a, await alt());
    down = true; await next(p); check("ORBIT-TEXT-ALT a read that failed: the kept values are called a snapshot", (await alt()).startsWith("Snapshot. The latest read failed. "), await alt()); down = false;
  });
  mainnet(before); O.data_quality_reason = HL.data_quality_reason = "stale"; await run("ORBIT-TEXT-ALT stale", "/", async (p) => check("ORBIT-TEXT-ALT an old reading: said first", (await T(p, "map-alt")).startsWith("Snapshot. It is no longer current. "), await T(p, "map-alt")));
  mainnet(back);
  await run("SEED-HEIGHT-LAG", "/", async (p) => {
    put(lag); await next(p); const a = await T(p, "hc-gw"), b = await T(p, "hc-watch"), text = (await p.$$eval("#counts .k-count-card", (x) => x.slice(0, 2).map((n) => n.textContent))).join("\n");
    check("SEED-HEIGHT-LAG card A says 20 and card B 19; the orbit still shows 20 that answered as listed", a === "20" && b === "19" && (await dots(p)).self === 20, [a, b, await dots(p)]);
    check("SEED-HEIGHT-LAG each card has its own clock, and no figure on the cards is the difference of the two", (await T(p, "hc-gw-clock")).startsWith("Clock: list read") && (await T(p, "hc-watch-clock")).startsWith("Clock: watch round") && !/\b(missing|behind|lagging|of 20|20 [−-] 19)\b/i.test(text) && (await p.$$eval(".k-count-val", (x) => x.slice(0, 2).map((n) => n.textContent.trim()))).every((v) => !/^1\b/.test(v)), [await T(p, "hc-gw-clock"), await T(p, "hc-watch-clock"), (text.match(/.{0,40}\b(missing|behind|lagging|of 20|20 [−-] 19)\b.{0,40}/i) || [])[0], await p.$$eval(".k-count-val", (x) => x.map((n) => n.textContent.trim()))]);
  });
  mainnet(back);
  await run("SEED-HEIGHT-LAG /reading", "/reading", async (p) => { put(lag); await next(p); check("SEED-HEIGHT-LAG on /reading the ladder has 20 that answered as listed and 19 at the seeds' height, as two figures", (await T(p, "vn-answered")).startsWith("20") && (await T(p, "vn-height")).startsWith("19"), [await T(p, "vn-answered"), await T(p, "vn-height")]); });
} catch (e) { failed++; console.log("  FAIL the run did not finish — " + e.message); }
await browser.close(); server.close();
console.log("\n[READING_CHECK] " + passed + " passed, " + failed + " failed");
process.exit(failed ? 1 : 0);
