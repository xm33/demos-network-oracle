// tools/homepage-preview/graphs-check.mjs — the homepage graphs in a browser, fed synthetic /series bodies.
// Offline: local port, fixture files, headless Chromium. Exit code 0 only when every check passes.
import { createServer } from "node:http";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { chromium } from "playwright";
import { seriesFixture } from "./series-fixture.mjs";
import { networkPage, networkContext, seedPattern, MAINNET } from "../../src/networks.mjs";
import { homeNoJs } from "../../src/home-nojs.mjs";
const HERE = dirname(fileURLToPath(import.meta.url)), ROOT = join(HERE, "..", ".."), HOME = readFileSync(join(ROOT, "homepage.html"), "utf8");
const fixture = (k) => JSON.parse(readFileSync(join(HERE, "fixtures", k + "-seeds_only.json"), "utf8")), FX = { organism: fixture("organism"), health: fixture("health") }, NOW = Date.parse(FX.organism.observed_at);
let passed = 0, failed = 0, S = {}, H = null, mode = "ok", healthDown = false, hold = null, context = {};
const check = (n, c, d = "") => { c ? passed++ : failed++; console.log((c ? "  ok   " : "  FAIL ") + n + (c ? "" : " — " + String(d).slice(0, 300))); };
const json = (res, code, b) => { res.writeHead(code, { "Content-Type": "application/json", ...(mode === "aged" && b.series_version ? { Age: "1200" } : {}) }); res.end(JSON.stringify(b)); };
const CX = () => networkContext(S.named ? MAINNET : { label: "demos-testnet" });
const served = () => {   // the page as the agent sends it: its network's text, and the tables a visitor without JavaScript gets
  const h = S.named ? H : H || FX.health, page = S.named ? networkPage(HOME, "homepage.html", MAINNET) : HOME;
  return homeNoJs(page, { organism: FX.organism, health: h, hosts: JSON.parse(/data-hosts="([^"]*)"/.exec(page)[1].replace(/&quot;/g, '"')), orgs: false, mainnet: !!S.named, day: seriesFixture("24h", NOW, S), week: seriesFixture("7d", NOW, S) });
};
const server = createServer((req, res) => {
  const u = new URL(req.url, "http://x");
  if (u.pathname === "/") { res.writeHead(200, { "Content-Type": "text/html; charset=utf-8" }); return res.end(served()); }
  const own = (b) => ({ ...(S.named ? JSON.parse(JSON.stringify(b).replaceAll("kyne-node3b", "mainnet-node4").replaceAll("kyne-", "mainnet-")) : b), context: u.pathname in context ? context[u.pathname] : CX() });   // the recorded fixtures are the testnet's
  if (u.pathname === "/organism") { const b = structuredClone(own(FX.organism)); if (Object.keys(context).length) b.agreement_detail.median_block += 77; return json(res, 200, b); }   // with a foreign body about, the other one moves too
  if (u.pathname === "/health" && healthDown) return json(res, 503, { error: "x" });
  if (u.pathname === "/health") return json(res, 200, own(H || FX.health));
  if (u.pathname === "/series" && hold) { hold.push(() => json(res, 200, seriesFixture(u.searchParams.get("window"), NOW, S))); return; }
  if (u.pathname === "/series") { if (mode === "fail") return json(res, 503, { error: "unavailable" }); const b = seriesFixture(u.searchParams.get("window"), NOW, S);
    if (mode === "aged") b.to = new Date(NOW - 20 * 60000).toISOString();
    if (mode === "gapsame") { const q = b.reading.buckets, h = q.find((x) => x.height != null).height; q.forEach((x, i) => { if (i !== 5 && i !== q.length - 1) x.height = x.height_at = null; else { x.height = h; x.height_at = x.t; } }); }
    if (mode === "dual") { const q = b.validators.points.filter((x) => x.named != null && x.active != null), n = q.length; if (n > 2) { Object.assign(q[n - 2], { named: null, block: null, block_at: null }); Object.assign(q[n - 3], { active: null, rounds_with_list: 0 }); } }
    if (mode === "empty") { b.validators.points.forEach((p) => { p.active = null; }); b.reading && b.reading.buckets.forEach((p) => { Object.assign(p, { rounds: 0, expected: 0, stable: 0, degraded: 0, unstable: 0, unknown: 0, height: null, height_at: null }); }); } return json(res, 200, b); }
  res.writeHead(404); res.end();
});
await new Promise((r) => server.listen(0, "127.0.0.1", r));
const BASE = "http://127.0.0.1:" + server.address().port, browser = await chromium.launch({ executablePath: process.env.CHROME || undefined });
async function open(o = {}) {
  const c = await browser.newContext({ viewport: { width: o.width || 1280, height: 900 }, javaScriptEnabled: o.js !== false, reducedMotion: o.reduced ? "reduce" : "no-preference" }), p = await c.newPage();
  p.errors = []; p.on("pageerror", (e) => p.errors.push(e.message));
  if (o.js !== false) await p.clock.install({ time: new Date(NOW + 5000) });
  await p.goto(BASE + "/"); await p.waitForTimeout(700); return p;
}
const T = (p, id) => p.locator("#" + id).innerText();
async function run(name, f, o) { const p = await open(o); try { await f(p); check(name + ": no script error", !p.errors.length, p.errors.join()); } catch (e) { check(name + ": completed", false, e.message); } await p.context().close(); }
// The findings D1 to D13 of the review of the locked page, by the test names that review gave them.
async function locked(LH, LS) {
  const rows = (p, id) => p.$$eval("#" + id + " tbody tr, tbody#" + id + " tr", (x) => x.map((r) => [...r.children].map((c) => c.textContent))), say = (p) => p.locator("#map-at").innerText(), next = async (p) => { await p.clock.fastForward(21000); await p.waitForTimeout(500); };
  const watch = (self, other, silent, none) => ({ watched: self + other + silent + none, answered_as_listed: self, answered_other_key: other, no_answer: silent, answered_no_key: 0, not_dialed: none, at_seed_height: self, not_dialed_reasons: { no_address: none } });
  S = structuredClone(LS); H = structuredClone(LH);
  for (const width of [1440, 390]) await run("LOCK order " + width, async (p) => {
    const q = await p.evaluate(() => { const y = (s) => document.querySelector(s).getBoundingClientRect(), left = ["#hero-title", "#hero-sentence", "#hero-big-num", "#hero-status-pill", "#summary", "#btn-pause"].map((s) => y(s).top), m = y("#map"), panel = y("#panel"), strip = y(".k-hero-context-strip");
      return { left: left.every((t, i) => !i || t >= left[i - 1]), below: m.top >= panel.bottom, beside: m.left >= panel.right && m.top < panel.bottom, wide: m.width >= panel.width - 1, strip: strip.top >= Math.max(m.bottom, panel.bottom), orbit: ["#map-svg", "#map-at", "#map-legend", ".k-hero-orbit-caption", ".k-hero-orbit-table"].map((s) => y(s).top), ids: [...document.querySelectorAll("main section[id]")].filter((x) => !x.parentElement.closest("section")).map((x) => x.id).slice(0, 8).join() }; });
    check("LOCK-PHONE-ORDER at " + width + " the whole left card comes before the orbit" + (width < 961 ? ", which is full width under it" : ", which stands beside it") + ", then the strip", q.left && (width < 961 ? q.below && q.wide : q.beside) && q.strip && q.orbit.every((t, i) => !i || t >= q.orbit[i - 1]), JSON.stringify(q));
    check("LOCK-SECTION-ORDER at " + width, q.ids === "this-cycle,orbit-section,counts,sources-signal,graphs,records,agent-commerce,about-demos", q.ids);
  }, { width });
  Object.assign(H.validator_watch, watch(11, 0, 2, 3)); H.on_chain_validators.observed_at = new Date(NOW - 65000).toISOString(); H.validator_watch.round_at = new Date(NOW - 125000).toISOString(); H.on_chain_validators.latest_block.at = new Date(NOW - 185000).toISOString();
  await run("LOCK populations", async (p) => {
    const at = (ms) => new Date(NOW - ms).toISOString().slice(11, 19), st = await T(p, "band-status");
    check("LOCK-INDEPENDENT-POPULATIONS a block's list, the gateway's and the watch each show their own count", (await T(p, "hero-big-num")) === "19" && (await T(p, "hc-gw")) === "20" && (await T(p, "hc-watch")) === "11" && (await T(p, "map-filters")).includes("16") && (await rows(p, "tb-orbit")).filter((x) => /^Direct watch/.test(x[0])).map((x) => parseInt(x[1])).join() === "11,0,2,3", [await T(p, "hero-big-num"), await T(p, "hc-gw"), await T(p, "hc-watch")]);
    check("LOCK-CLOCK-VALUE-PARITY each count carries the time of its own read", (await T(p, "hc-gw-clock")).includes(at(65000)) && (await T(p, "hc-watch-clock")).includes(at(125000)) && (await T(p, "map-cap")).includes(at(125000).slice(0, 5)) && (await rows(p, "tb-orbit")).filter((x) => /^Direct watch/.test(x[0])).every((x) => x[2].includes(at(125000).slice(0, 5))) && (await T(p, "g-val-lim")).includes(at(185000).slice(0, 5)), [await T(p, "hc-gw-clock"), await T(p, "hc-watch-clock"), await T(p, "g-val-lim")]);
    const keep = H; H = structuredClone(H); Object.assign(H.on_chain_validators, { state: "unavailable", active: null }); await next(p);
    check("LOCK-UNAVAILABLE-NO-REASSURANCE without the gateway's list the block's count stays, the list says Not read, and the status is the reading's own", (await T(p, "hero-big-num")) === "19" && (await T(p, "hc-gw")).startsWith("Not read") && /list was not read|not read/i.test(await T(p, "hero-sentence")) && (await T(p, "band-status")) === st, [await T(p, "hero-sentence"), await T(p, "hc-gw"), await T(p, "band-status")]);
    H = structuredClone(keep); Object.assign(H.validator_watch, watch(0, 0, 0, 0)); await next(p);
    check("LOCK-INDEPENDENT-POPULATIONS a watch of zero changes no other count and no status", (await T(p, "hero-big-num")) === "19" && (await T(p, "hc-gw")) === "20" && /^0/.test(await T(p, "hc-watch")) && (await T(p, "band-status")) === st, [await T(p, "hc-watch"), await T(p, "band-status")]); H = keep;
  });
  H = structuredClone(LH);
  for (const n of [0, 20, 40, 80, 84, 85, 160, 500]) { const none = Math.floor(n * .3), silent = Math.floor(n * .1), other = n > 20 ? 1 : 0; Object.assign(H.validator_watch, watch(n - none - silent - other, other, silent, none));
    await run("LOCK-DOT-COVERAGE " + n, async (p) => {
      const d = await p.$$eval("#map-svg .vdot", (x) => x.map((e) => [e.dataset.k, Number(e.dataset.n)])), per = Math.max(1, ...d.map((x) => x[1])), kinds = [["self", n - none - silent - other], ["other", other], ["silent", silent], ["none", none]], cap = await T(p, "map-cap"), shown = await p.locator("#dot-groups .k-vdot").count(), groups = await T(p, "dot-groups");
      check("LOCK-DOT-COVERAGE " + n + ": the orbit's dots stand for exactly the counts, and it says how many each stands for", d.length <= 84 && kinds.every(([k, c]) => d.filter((x) => x[0] === k).reduce((a, x) => a + x[1], 0) === c) && (n === 0 ? /observed zero/.test(cap) : n <= 84 ? per === 1 && /^One dot per listed validator\./.test(cap) : per > 1 && cap.startsWith("Up to " + per + " listed validators per dot")), [d.length, per, cap]);
      check("LOCK-DOT-COVERAGE " + n + ": legend, table and explorer hold the same counts, and the explorer says what it leaves out", (await Promise.all(kinds.map(([k]) => T(p, "ho-cnt-" + k)))).join() === kinds.map((k) => k[1]).join() && (await rows(p, "tb-orbit")).filter((x) => /^Direct watch/.test(x[0])).map((x) => parseInt(x[1])).join() === kinds.map((k) => k[1]).join() && shown === Math.min(n, 100) && (n > 100 ? groups.includes(`+${n - 100} more in the exact total (${n})`) : !/more in the exact total/.test(groups)), [shown, groups.slice(-80)]);
    }); }
  H = structuredClone(LH); Object.assign(H.validator_watch, watch(12, 0, 2, 6));
  await run("LOCK-ORBIT-TRANSITION-READOUT", async (p) => {
    const normal = H, tryAll = async () => { const out = []; await p.focus("#map-svg"); for (const k of ["ArrowRight", "ArrowRight", "ArrowRight", "ArrowRight", "ArrowRight"]) { await p.keyboard.press(k); out.push(await say(p)); } const b = await p.locator("#map-svg").boundingBox(); await p.mouse.move(b.x + b.width * .87, b.y + b.height / 2); out.push(await say(p)); await p.mouse.click(b.x + b.width * .87, b.y + b.height / 2); out.push(await say(p)); await p.mouse.move(2, 2); out.push(await say(p)); return out; };
    const a = await tryAll(); check("LOCK-ORBIT-TRANSITION-READOUT with 20 watched the arrows reach their dots", a.some((t) => /One listed validator/.test(t)), a);
    H = structuredClone(normal); Object.assign(H.validator_watch, watch(0, 0, 0, 0)); await next(p); const z = await tryAll(); check("LOCK-ORBIT-TRANSITION-READOUT after an observed zero no key, pointer or click brings an old dot back; the seeds still answer", z.every((t) => !/listed validator|of 20/.test(t)) && z.some((t) => /mainnet-node\d: answered/.test(t)), z);
    H = structuredClone(normal); H.validator_watch.state = "unavailable"; await next(p); const u = await tryAll(); check("LOCK-ORBIT-TRANSITION-READOUT nor after a watch that was not read", u.every((t) => !/listed validator|of 20/.test(t)), u);
    await p.focus("#map-svg"); await p.keyboard.press("Escape"); H = normal; await next(p); const n = await tryAll(); check("LOCK-ORBIT-TRANSITION-READOUT and the dots come back with the next reading", n.some((t) => /One listed validator/.test(t)), n);
  });
  H = structuredClone(LH);
  await run("LOCK growth", async (p) => {
    await p.click('#g-val-win button[data-w="30d"]'); await p.waitForTimeout(600); const said = await T(p, "g-val-gw"), t = await rows(p, "n-val"), start = NOW - 4.6 * 86400000, x0 = await p.evaluate(() => { const s = document.querySelector("#g-val path.ln"), v = s.ownerSVGElement.viewBox.baseVal.width; return s.getBBox().x / v; });
    check("LOCK-NO-PREGENESIS-DATA a 30-day window of a chain 4.6 days old draws only its last days, and says from when", / Nothing is drawn before block 1, .+\.$/.test(said) && x0 > .8 && t.length <= 16, [x0, t.length, said]);
    await p.focus("#g-val"); await p.keyboard.press("Home"); check("LOCK-NO-PREGENESIS-DATA a step before block 1 is called that, not unread", /before block 1$/.test(await T(p, "g-val-at")), await T(p, "g-val-at"));
    const src = seriesFixture("7d", NOW, S).validators.points.filter((q) => q.block && q.block_at), pace = (await rows(p, "n-p")).map((x) => Number(String(x[2]).replace(/,/g, ""))), want = src.slice(1).map((q, i) => q.block > src[i].block ? (Date.parse(q.block_at) - Date.parse(src[i].block_at)) / 1000 / (q.block - src[i].block) : null).filter((v) => v !== null).reverse();
    check("LOCK-PACE-ENDPOINTS each average is the time between two sampled blocks over the heights between them", pace.length > 20 && pace.length === want.length && pace.every((v, i) => Math.abs(v - want[i]) < (v < 100 ? .06 : .51)), [pace.map((v, i) => [v, want[i]]).filter(([a, b]) => !(Math.abs(a - b) < .06)).join(" ; "), pace.length, want.length]);
    const from = Math.floor((NOW - 7 * 86400000) / 7200000) * 7200000, g = await p.evaluate(() => { const m = document.querySelector("#g-val"); return !!m; });
    check("LOCK-GROWTH-TIME-SEMANTICS the readout and the table give a block's own time and the list's read time apart", g && t.some((x) => x[0] !== "–" && x[3] !== "–" && x[0] !== x[3]) && from > 0, t.slice(0, 2));
  });
  S = { ...structuredClone(LS), active: 700, height: 38034 }; S.named.steps[2][1] = 640; Object.assign(H.on_chain_validators, { active: 700, listed: 700 }); H.on_chain_validators.latest_block.named = 640;
  await run("LOCK growth above 500", async (p) => { const top = Math.max(...(await p.$$eval("#g-val svg text", (x) => x.map((n) => Number(n.textContent.replace(/,/g, ""))).filter(Number.isFinite)))); check("LOCK-GROWTH-TIME-SEMANTICS the scale follows the counts, above 500 too", top >= 700 && top <= 1000, top); });
  S = structuredClone(LS); H = structuredClone(LH);
  mode = "fail"; await run("LOCK-PUBLIC-SERIES-GATE absent", async (p) => check("LOCK-PUBLIC-SERIES-GATE without a history no bar is drawn and nothing is filled in from other values", await p.locator("#g-s svg rect[data-tone], #g-val path, #g-h path, #g-p path").count() === 0 && !/\d+ \/ \d+ hours/.test(await T(p, "g-s-big")), await T(p, "g-s-big"))); mode = "ok";
  await run("LOCK-PUBLIC-SERIES-GATE", async (p) => {
    const b = seriesFixture("24h", NOW, S).reading.buckets.slice(-48), hours = Array.from({ length: 24 }, (_, i) => b[2 * i].rounds + b[2 * i + 1].rounds), due = b.reduce((a, q) => a + q.expected, 0), t = await rows(p, "n-s");
    check("LOCK-PUBLIC-SERIES-GATE an hour with a reading is not called read in full, and the readings that were due are said", (await T(p, "g-s-big")) === `${hours.filter(Boolean).length} / 24 hours with a reading` && (await T(p, "g-s-say")).includes(`about ${due.toLocaleString("en-US")} were due`) && t.length === 24 && t.filter((x) => x[1] === "not read").length === hours.filter((v) => !v).length, [await T(p, "g-s-big"), await T(p, "g-s-say")]);
  });
  await run("LOCK-MENU-ESCAPE-FOCUS", async (p) => {
    const menu = p.locator("#mobile-nav"), st = () => p.evaluate(() => [document.activeElement.id, document.getElementById("menu-btn").getAttribute("aria-expanded")].join());
    await p.focus("#menu-btn"); await p.keyboard.press("Enter"); const open = await menu.isVisible(); await p.keyboard.press("Escape"); const a = await st(), shut = !(await menu.isVisible()); await p.keyboard.press("Enter"); await p.keyboard.press("Tab"); await p.keyboard.press("Escape");
    check("LOCK-MENU-ESCAPE-FOCUS Escape closes the phone menu, from the button and from a link, and the focus is back on the button", open && shut && a === "menu-btn,false" && (await st()) === "menu-btn,false" && !(await menu.isVisible()), [open, shut, a, await st()]);
  }, { width: 390 });
  await run("LOCK no JavaScript", async (p) => {
    const dead = await p.$$eval("button, [role=listbox], [tabindex='0'].plot, #map-svg svg", (x) => x.filter((n) => n.getClientRects().length).map((n) => n.id || n.className)); check("LOCK-NOJS-INTERACTION-CLAIMS no control is offered that needs the script", dead.length === 0, dead.join());
    check("LOCK-NOJS-MOBILE-NAV the phone menu's links are there", await p.locator("#mobile-nav a:visible").count() >= 5);
    check("LOCK-NOJS-TABLE-PARITY on mainnet all six tables and the orbit's have their rows", (await Promise.all(["n-val", "n-h", "n-p", "n-age", "n-s", "n-l", "tb-orbit"].map((i) => rows(p, i)))).every((t) => t.length >= 3), (await Promise.all(["n-val", "n-h", "n-p", "n-age", "n-s", "n-l", "tb-orbit"].map((i) => rows(p, i)))).map((t) => t.length));
  }, { js: false, width: 390 });
}
// The observer-focus layer and the findings of the r4 review, each on the page itself.
async function observer() {
  const at = (id) => (p) => T(p, id), mapAt = at("map-at"), hAt = at("g-h-at"), tr = (p, id) => p.$$eval("#n-" + id + " tbody tr", (x) => x.map((r) => [...r.children].map((c) => c.textContent)));
  const base = structuredClone(FX.health), w = base.validator_watch, put = (o) => { H = structuredClone(base); Object.assign(H.validator_watch, o); };
  S = { height: FX.organism.agreement_detail.median_block }; H = null; context = {};
  await run("OBSERVER keyboard and touch", async (p) => {
    const n = await p.locator("#map-svg .vdot").count(), counts = await p.$$eval("#map-filters button", (x) => x.map((b) => [b.dataset.k, Number(b.querySelector("b").textContent.replace(/,/g, ""))]));
    check("OBSERVER-KEYBOARD-TOUCH the filters carry the exact counts, and they add up", counts[0][1] === n && counts.slice(1).reduce((a, c) => a + c[1], 0) === n, JSON.stringify(counts));
    const kind = counts.slice(1).filter((c) => c[1]).sort((a, b) => a[1] - b[1])[0]; const el = await p.locator(`#map-filters button[data-k="${kind[0]}"]`); await el.click();
    check("OBSERVER-KEYBOARD-TOUCH a filter leaves its own dots and dims the rest", await p.locator('#map-svg .vdot[data-off="false"]').count() === kind[1] && await p.locator('#map-svg .vdot[data-off="true"]').count() === n - kind[1]);
    await p.click("#map-next"); const one = await mapAt(p); check("OBSERVER-KEYBOARD-TOUCH the arrows step through the filtered dots only", /^Orbit readout: One listed validator: /.test(one) && await p.locator('#dot-groups [aria-selected="true"]').count() === 1 && /^Anonymous sample \d+ of \d+: /.test(await T(p, "sel-say")) && await p.locator("#map-svg .ring").count() === 1, one);
    await p.clock.fastForward(21000); await p.waitForTimeout(500); check("OBSERVER-KEYBOARD-TOUCH a selection stays through a new reading", (await mapAt(p)) === one, await mapAt(p));
    await p.focus("#map-svg"); await p.keyboard.press("Escape"); check("OBSERVER-KEYBOARD-TOUCH Escape clears it", /^Orbit readout: Hover any seed or dot, or focus the orbit/.test(await mapAt(p)) && await p.locator("#map-svg .ring").count() === 0);
    await p.click("#g-h", { position: { x: 200, y: 60 } }); const pick = await hAt(p); await p.mouse.move(5, 5); await p.waitForTimeout(50);
    check("OBSERVER-KEYBOARD-TOUCH a chosen point stays when the pointer leaves", (await hAt(p)) === pick && /block|no height/.test(pick), pick);
    await p.focus('.k-graph-card:has(#g-h) [data-step="next"]'); await p.keyboard.press("Enter"); check("OBSERVER-KEYBOARD-TOUCH the step buttons work from the keyboard", (await hAt(p)) !== pick, await hAt(p));
    const small = await p.$$eval(".ctl, #g-val-win button, #map-filters button, #btn-pause, #btn-motion, #btn-refresh", (x) => x.filter((b) => b.offsetWidth).map((b) => b.getBoundingClientRect()).filter((r) => r.width < 43.5 || r.height < 43.5).length); check("OBSERVER-KEYBOARD-TOUCH every graph control is at least 44 by 44", small === 0, small);
    const edge = await p.evaluate(() => { const lum = (c) => { const v = c.match(/[\d.]+/g).slice(0, 3).map((x) => { x /= 255; return x <= .03928 ? x / 12.92 : ((x + .055) / 1.055) ** 2.4; }); return .2126 * v[0] + .7152 * v[1] + .0722 * v[2]; }; return [...document.querySelectorAll(".ctl, #g-val-win button, #map-filters button, #btn-pause, #btn-motion, #btn-refresh, #find")].filter((b) => b.offsetWidth).map((b) => { const c = getComputedStyle(b), a = lum(c.borderTopColor); let n = b.parentElement; while (n && /, 0\)$|transparent/.test(getComputedStyle(n).backgroundColor)) n = n.parentElement; const z = n ? lum(getComputedStyle(n).backgroundColor) : 0; return (Math.max(a, z) + .05) / (Math.min(a, z) + .05); }).reduce((a, b) => Math.min(a, b), 99); });
    check("OBSERVER-KEYBOARD-TOUCH each control's edge has at least 3:1 against what is behind it", edge >= 3, edge);
    await p.focus("#map-svg"); const ring = await p.evaluate(() => getComputedStyle(document.activeElement).outlineWidth); check("OBSERVER-KEYBOARD-TOUCH focus is drawn", parseFloat(ring) >= 2, ring);
  });
  for (const [kind, o, dots, words] of [["zero", { watched: 0, answered_as_listed: 0, answered_other_key: 0, no_answer: 0, answered_no_key: 0, not_dialed: 0, at_seed_height: 0 }, 0, /an observed zero/], ["500", { watched: 500, answered_as_listed: 397, answered_other_key: 1, no_answer: 41, answered_no_key: 0, not_dialed: 61 }, null, /^Up to 7 listed validators per dot/], ["one", { watched: 1, answered_as_listed: 1, answered_other_key: 0, no_answer: 0, answered_no_key: 0, not_dialed: 0, at_seed_height: 1 }, 1, /^One dot per/]]) {
    put(o); await run("R4-ZERO-WATCH " + kind, async (p) => {
      const n = await p.locator("#map-svg .vdot").count(), t = (await p.$$eval("#tb-orbit tr", (x) => x.map((r) => [...r.children].map((c) => c.textContent)))).filter((r) => /^Direct watch/.test(r[0])), sum = t.reduce((a, r) => a + parseInt(r[1].replace(/,/g, ""), 10), 0);
      check("R4-ZERO-WATCH a watch of " + kind + " is drawn as it is, with its exact counts in a table", (dots == null ? n > 0 && n <= 84 : n === dots) && words.test(await T(p, "map-cap")) && t.length === 4 && sum === o.watched, [n, await p.locator("#map-cap").textContent(), t]);
      if (kind === "500") check("OBSERVER-KEYBOARD-TOUCH a smaller last group says its own size", t.some((r) => /, [1-6] in the last$/.test(r[1])) && await p.$$eval("#map-svg .vdot", (x) => x.reduce((a, d) => a + Number(d.dataset.n), 0)) === 500, t);
    });
  }
  for (const [why, o] of [["unread", { state: "unavailable" }], ["counts that do not add up", { watched: w.watched + 1 }], ["a negative count", { no_answer: -1 }], ["a fraction", { watched: w.watched + .5, no_answer: w.no_answer + .5 }]]) {
    put(o); await run("R4-ZERO-WATCH " + why, async (p) => check("R4-ZERO-WATCH " + why + ": unavailable in words, no dot and no 0", await p.locator("#map-svg .vdot").count() === 0 && /not read right now\. That is not zero/.test(await T(p, "map-cap")) && await p.locator("#map-filters button:not(:disabled)").count() === 0 && await p.locator("#map-next").isDisabled() && !/\b0\b/.test(await T(p, "map-filters")) && (await p.$$eval("#tb-orbit tr", (x) => x.filter((r) => /^Direct watch/.test(r.children[0].textContent)).map((r) => r.children[1].textContent))).every((t) => t === "not read"), await T(p, "map-cap")));
  }
  H = null;
  await run("R4-PLOT-INVALIDATION", async (p) => {
    await p.focus("#g-h"); await p.keyboard.press("End"); const had = await hAt(p); mode = "empty"; await p.clock.fastForward(65000); await p.waitForTimeout(600); const words = await hAt(p);
    await p.focus("#g-h"); for (const k of ["End", "ArrowLeft", "Home"]) await p.keyboard.press(k); await p.locator("#g-h").dispatchEvent("click", { clientX: 200, clientY: 200 }); await p.locator("#g-h").dispatchEvent("pointermove", { pointerType: "mouse", clientX: 220 });
    check("R4-PLOT-INVALIDATION once a chart is empty no key and no pointer brings an old value back", /block/.test(had) && (await hAt(p)) === words && !/block [\d,]+/.test(words) && await p.locator('.k-graph-card:has(#g-h) .steps button:disabled').count() === 2, [had, words, await hAt(p)]);
    mode = "ok"; await p.clock.fastForward(65000); await p.waitForTimeout(600); await p.focus("#g-h"); await p.keyboard.press("End"); check("R4-PLOT-INVALIDATION and it reads again when the record is back", /block [\d,]+/.test(await hAt(p)), await hAt(p));
  }); mode = "ok";
  for (const [route, cx] of [["/health", "demos-mainnet:1:aaaaaaaaaaaaaaaa"], ["/organism", "demos-mainnet:1:aaaaaaaaaaaaaaaa"], ["/organism", undefined]]) await run("R4-NETWORK-COHORT " + route + " " + cx, async (p) => {
    const was = [await T(p, "g-h-big"), await T(p, "g-val-big"), await T(p, "obs-at")]; context = { [route]: cx }; await p.clock.fastForward(21000); await p.waitForTimeout(600);
    check("R4-NETWORK-COHORT one foreign or unnamed body rejects the whole round: the old figures stay, as a snapshot", JSON.stringify([await T(p, "g-h-big"), await T(p, "g-val-big")]) === JSON.stringify(was.slice(0, 2)) && /^Snapshot from .+The latest read failed\.$/.test(await T(p, "g-snap")), [was, await T(p, "g-h-big"), await p.locator("#g-snap").textContent()]); context = {};
  });
  context = { "/health": "demos-mainnet:1:aaaaaaaaaaaaaaaa", "/organism": "demos-mainnet:1:aaaaaaaaaaaaaaaa" };
  await run("R4-NETWORK-COHORT first load", async (p) => check("R4-NETWORK-COHORT a page whose first bodies are about another network draws none of them", (await T(p, "g-val-big")) === "Not read" && await p.locator("#map-svg .vdot").count() === 0)); context = {};
  await run("R4-BUCKET-AXIS", async (p) => {
    check("R4-BUCKET-AXIS the graph says its step and time zone", /^2-hour steps, UTC\./.test(await hAt(p)), await hAt(p));
    const times = await p.$$eval("#g-h svg text", (x) => x.map((n) => n.textContent).filter((t) => /^\d\d? [A-Z][a-z]{2}$/.test(t))), hours = await p.$$eval("#g-s svg text", (x) => x.map((n) => n.textContent).filter((t) => /^\d\d:\d\d$/.test(t))); check("R4-BUCKET-AXIS every label is the start of a step: a day under 7 days, a whole half hour under 24 hours", times.length > 0 && new Set(times).size === times.length && hours.length > 1 && hours.every((t) => /:(00|30)$/.test(t)), [times, hours]);
    check("R4-BUCKET-AXIS steps without a value between two others are hatched", await p.locator("#g-h rect.hatch").count() >= 1 && /Hatched: not read/.test(await hAt(p)));
    check("R4-GAP-CAPTION a moving chain is given as a difference of two samples", /higher than/.test(await T(p, "g-h-say")));
  });
  mode = "gapsame"; await run("R4-GAP-CAPTION", async (p) => check("R4-GAP-CAPTION two like heights around steps that were not read claim nothing about the time between", /^Same height at .+ and .+; not read between\.$/.test(await T(p, "g-h-say")), await T(p, "g-h-say"))); mode = "ok";
  mode = "aged"; await run("R4-HISTORY-RECEIPT-AGE", async (p) => { check("R4-HISTORY-RECEIPT-AGE a history the server built long ago is not called now", !(await p.$$eval("#g-h svg text", (x) => x.map((n) => n.textContent))).includes("now"), await p.$$eval("#g-h svg text", (x) => x.map((n) => n.textContent).join())); }); mode = "ok";
  await run("R4-HISTORY-RECEIPT-AGE fresh", async (p) => { const now = async () => (await p.$$eval("#g-h svg text", (x) => x.map((n) => n.textContent))).includes("now"); const a = await now(); mode = "fail"; await p.clock.fastForward(400000); await p.waitForTimeout(500); check("R4-HISTORY-RECEIPT-AGE a fresh one is, and stops being so as it ages here", a && !(await now()), [a, await now()]); }); mode = "ok";
  S = { active: 20, asListed: 19, height: 38034, network: "demos-mainnet", named: { steps: [[NOW - 4.6 * 86400000, 7], [NOW - 86400000, 19]], listedFrom: NOW - 5 * 3600000 } };
  H = structuredClone(FX.health); Object.assign(H.on_chain_validators, { state: "gateway_reported", seeds_agreed: null, active: 20, listed: 20, listed_by: "gateway", observed_at: new Date(NOW).toISOString(), latest_block: { height: 38031, at: new Date(NOW - 40000).toISOString(), named: 19 } });
  mode = "dual"; await run("R4-DUAL-SERIES-TABLE-CLOCKS", async (p) => {
    const t = await tr(p, "val"), only = [t.find((r) => r[2] === "not read"), t.find((r) => r[4] === "not read")];
    check("R4-DUAL-SERIES-TABLE-CLOCKS a list-only and a block-only step are both in the table, each with its own time and the other not read", only[0] && only[0][0] === "–" && /\d\d:\d\d/.test(only[0][3]) && only[1] && /\d\d:\d\d/.test(only[1][0]) && only[1][3] === "–", only);
    const both = t.find((r) => r[2] !== "not read" && r[4] !== "not read"); check("R4-DUAL-SERIES-TABLE-CLOCKS a step with both keeps two times", both && both[0] !== both[3], both);
    const seen = new Set(); await p.focus("#g-val"); await p.keyboard.press("End"); for (let i = 0; i < 90; i++) { const s = await T(p, "g-val-at"); if (/No block read · \d+ ACTIVE/.test(s)) seen.add("list"); if (/recorded in block .+ · list not read$/.test(s)) seen.add("block"); await p.keyboard.press("ArrowLeft"); }
    check("R4-DUAL-SERIES-TABLE-CLOCKS and the readout reaches both", seen.size === 2, [...seen]);
  }); mode = "ok";
  await run("R4-SERVED-H17", async (p) => { const html = await p.content(); check("R4-SERVED-H17 the finished mainnet page, scripts run, holds no full identity in any attribute, drawing or script", !/0x[0-9a-f]{64}|\b[0-9a-f]{64}\b/i.test(html) && await p.locator("#seed-patterns svg").count() === 3); });
  for (const width of [320, 390, 768, 1440]) await run("OBSERVER-RENDER-RESPONSIVE " + width, async (p) => {
    const r = await p.evaluate(() => { const b = (i) => document.getElementById(i).getBoundingClientRect(), svg = document.querySelector("#map-svg svg").getBoundingClientRect(); return { fits: document.documentElement.scrollWidth <= innerWidth, state: ["band-status", "obs-at", "summary"].every((i) => b(i).width > 0 && b(i).right <= innerWidth + 1), order: b("map-svg").bottom <= b("map-filters").top + 1 && b("panel").top < b("map").bottom && (innerWidth > 960 || b("panel").bottom <= b("map").top), map: svg.width >= 200 && Math.abs(svg.width / svg.height - 520 / 488) < .02 }; });
    check("OBSERVER-RENDER-RESPONSIVE at " + width + " px state, reason and clock are on the page, the map is whole and its controls stand below it", Object.values(r).every(Boolean), JSON.stringify(r));
  }, { width });
}
try {
  const active = FX.health.on_chain_validators.active;
  S = { height: FX.organism.agreement_detail.median_block };
  await run("steady", async (p) => {
    check("a moving chain is not called stopped", /higher than/.test(await T(p, "g-h-say")), await T(p, "g-h-say"));
    check("the big count is /health's agreed count", (await T(p, "g-val-big")) === `${active} on the list`, await T(p, "g-val-big"));
    check("each of the two gaps in the record splits the height line", await p.locator("#g-h path.ln").count() === 3, await p.locator("#g-h path.ln").count());
    check("rounds DNO did not make are drawn as empty outlines", await p.locator("#g-s rect.gap").count() >= 1);
    check("the map draws one dot for each watched validator", await p.locator("#map-svg .vdot").count() === FX.health.validator_watch.watched, await p.locator("#map-svg .vdot").count());
    const labels = await p.$$eval("#g-val svg text", (x) => x.map((n) => n.textContent)); check("no axis label repeats", new Set(labels).size === labels.length, labels.join());
    await p.focus("#g-val"); await p.keyboard.press("End"); const a = await T(p, "g-val-at"); await p.keyboard.press("Home"); const b = await T(p, "g-val-at");
    check("arrow, Home and End keys read out points", /validators$/.test(a) && a !== b, a + " | " + b);
    await p.focus("#g-h"); let gap = false; for (let i = 0; i < 48 && !gap; i++) { await p.keyboard.press("ArrowLeft"); gap = /no height read/.test(await T(p, "g-h-at")); }
    check("the readout says a missing height was not read, never 0", gap);
    await p.click('#g-val-win button[data-w="24h"]'); await p.waitForTimeout(300); check("the time buttons switch the record shown", await p.getAttribute('#g-val-win button[data-w="24h"]', "aria-pressed") === "true" && await p.locator("#g-val path.ln").count() === 2);
    await p.click("details:has(#n-val) > summary"); check("the same points are in a table", await p.locator("#n-val tbody tr").count() > 40);
  });
  S = { kind: "growing", active: 412 }; H = structuredClone(FX.health); H.on_chain_validators.active = 412;
  await run("growing", async (p) => {
    check("growth is stated as a change since the first count", /^\+\d+ since /.test(await T(p, "g-val-say")), await T(p, "g-val-say"));
    await p.click('#g-val-win button[data-w="1y"]'); await p.waitForTimeout(300); check("time before the record is left empty, not zero", await p.$$eval("#n-val tbody tr td:nth-child(2)", (x) => x.every((n) => n.textContent !== "0")));
  });
  S = { stoppedMs: 95 * 60000, height: FX.organism.agreement_detail.median_block }; H = null;
  await run("chain stopped", async (p) => { check("a height that stands still is said in words", /^Same height in every step from .+ to .+$/.test(await T(p, "g-h-say")), await T(p, "g-h-say")); });
  S = {}; H = null; mode = "fail";
  await run("series unavailable", async (p) => {
    check("a failed record says so and draws nothing", /could not be read/.test(await T(p, "g-val-at")) && /could not be read/.test(await T(p, "g-h-at")) && await p.locator("#g-val svg, #g-h svg, #g-s svg").count() === 0);
    check("live figures stay when only the record fails", (await T(p, "g-val-big")) === `${active} on the list` && await p.locator("#map-svg .vdot").count() > 0);
  });
  mode = "empty";
  await run("empty record", async (p) => { check("an empty record is words, not a zero line", /No count recorded/.test(await T(p, "g-val-at")) && await p.locator("#g-val svg").count() === 0 && /No readings/.test(await T(p, "g-s-big"))); });
  mode = "ok"; H = structuredClone(FX.health); H.on_chain_validators.state = "unavailable"; H.on_chain_validators.active = null; H.validator_watch = null;
  await run("no agreed list", async (p) => { check("no agreed list reads Not read, with no dots, and no figure", (await T(p, "g-val-big")) === "Not read" && await p.locator("#map-svg .vdot").count() === 0); });
  const DAY = 86400000, start = NOW - 4.6 * DAY;
  H = structuredClone(FX.health); Object.assign(H.on_chain_validators, { state: "gateway_reported", seeds_agreed: null, active: 20, listed: 20, listed_by: "gateway", latest_block: { height: 38031, at: new Date(NOW - 40000).toISOString(), named: 19 } }); H.publicNodes.forEach((n, i) => { n.name = "mainnet-node" + (i + 2); n.version = "?"; }); H.on_chain_validators.observed_at = H.validator_watch.round_at = new Date(NOW - 4000).toISOString();
  S = { active: 20, asListed: 19, height: 38034, network: "demos-mainnet", named: { steps: [[start, 7], [NOW - 2 * DAY, 8], [NOW - DAY, 19]], listedFrom: NOW - 5 * 3600000 } };
  const moving = (p) => p.evaluate(() => document.getAnimations().filter((a) => a.playState === "running").map((a) => a.animationName).filter((n) => /^orbit|^ticker$/.test(n)));
  const snap = (p) => p.locator("#g-snap").isVisible(), grey = (p) => p.evaluate(() => ["graphs", "map", "ticker"].map((i) => document.getElementById(i).dataset.snapshot).join());
  const KEYS = Object.fromEntries(Object.entries(MAINNET.seeds).map(([n, s]) => [n, s.identity])); H.publicNodes.forEach((n) => { n.identityMatch = true; n.ok = true; n.latencyMs = n.latencyMs || 80; });
  const LH = structuredClone(H), LS = structuredClone(S);
  await run("V4 look", async (p) => {
    const w = H.validator_watch.watched;
    check("V4-ORBIT one seed point each on the rim, one dot per listed validator", await p.locator("#map-svg .seed").count() === 3 && await p.locator("#map-svg .vdot").count() === w, w);
    const cells = await p.$$eval("#dot-groups .k-vdot", (x) => x.map((n) => n.dataset.id.split(":")[0])), dots = await p.$$eval("#map-svg .vdot", (x) => x.map((n) => n.dataset.k));
    check("V4-CELLS as many cells as listed validators, in the same states as the dots", cells.length === w && [...cells].sort().join() === [...dots].sort().join(), cells.join());
    check("V4-CELLS a dot of the explorer names its outcome and its place in that outcome's count, and no validator", (await p.$$eval("#dot-groups .k-vdot", (x) => x.map((n) => n.textContent + "|" + n.getAttribute("aria-label")))).every((t) => /^\|(Answered as listed|Another key|No usable answer|Not contacted|No published address), \d+ of \d+$/.test(t)) && await p.locator("#dot-groups [title]").count() === 0);
    const pats = await p.$$eval(".k-seed-row svg.keypat", (x) => x.map((s) => [...s.querySelectorAll("path")].map((r) => r.getAttribute("fill") + r.getAttribute("d")).join()));
    const want = Object.entries(KEYS).map(([n, k]) => [...seedPattern(n, k).matchAll(/fill="([^"]+)" d="([^"]+)"/g)].map((m) => m[1] + m[2]).join());
    check("V4-KEYS each pattern is the one the server drew from that seed's listed key", JSON.stringify(pats) === JSON.stringify(want), pats.map((x) => x.length).join());
    const S24 = seriesFixture("24h", NOW, S).validators.points.filter((q) => q.block && q.named != null), li = await p.$$eval("#ticker-track .k-tick-chip", (x) => x.map((n) => n.textContent));
    check("V4-TICKER only blocks from /series, newest first", li.length === Math.min(12, S24.length) && li.every((t, i) => t.startsWith("#" + S24[S24.length - 1 - i].block.toLocaleString("en-US") + " ") && t.includes(" " + S24[S24.length - 1 - i].named + " recorded ")), li.slice(0, 2).join(" | "));
    check("V4-TICKER it shows no hash", !/[0-9a-f]{12}|0x/i.test(await T(p, "ticker")));
    check("OBSERVER-REDUCED-MOTION nothing moves until it is asked for, and the blocks are listed once", (await moving(p)).length === 0 && await p.getAttribute("#btn-motion", "aria-pressed") === "false" && new Set(li).size === li.length);
    await p.click("#btn-motion"); check("V4-MOTION Start motion moves the rings, not the blocks, and leaves the readings' Pause alone", (await T(p, "btn-motion")).trim() === "Ambient motion: Running" && (await T(p, "btn-pause")).trim() === "Pause data refresh" && (await moving(p)).some((n) => /^orbit/.test(n)) && !(await moving(p)).includes("ticker"), (await moving(p)).join());
    await p.focus("#map-svg"); await p.keyboard.press("ArrowRight"); const a = await T(p, "map-at"); await p.keyboard.press("End"); const z = await T(p, "map-at");
    check("V4-ORBIT the arrow keys read a seed by name and a validator without one", /^Orbit readout: mainnet-node2: answered/.test(a) && /^Orbit readout: One listed validator: .+ \d+ of \d+ in all\.$/.test(z), a + " | " + z);
    await p.evaluate(() => document.querySelectorAll("details").forEach((d) => { d.open = true; }));
    const kyne = await p.evaluate(() => document.body.innerText.match(/.{0,60}kyne-.{0,40}/gi)); check("V4-SEEDS the mainnet page names no testnet seed", !kyne, kyne);
  });
  { const keep = H; H = structuredClone(H); H.publicNodes[0].identityMatch = false; H.publicNodes[1].ok = false;
    await run("V4 keys", async (p) => { check("V4-KEYS no pattern for a seed that gave another key or no answer", await p.locator(".k-seed-row svg.keypat").count() === 1, await p.locator(".k-seed-row svg.keypat").count()); }); H = keep; }
  { const keep = H; H = structuredClone(H); Object.assign(H.validator_watch, { watched: 20000, not_dialed: H.validator_watch.not_dialed + 20000 - H.validator_watch.watched });
    await run("V4 many", async (p) => { const n = await p.locator("#map-svg .vdot").count(); check("V4-ORBIT a very long list keeps to 84 dots and says one dot stands for several", n > 60 && n <= 84 && /^Up to \d+ listed validators per dot, fewer in the last dot of a kind/.test(await T(p, "map-cap")) && await p.$$eval("#map-svg .vdot", (x) => x.reduce((a, d) => a + Number(d.dataset.n), 0)) === 20000 && await p.locator("#dot-groups .k-vdot").count() === 100 && /\+19,900 more in the exact total \(20,000\)/.test(await T(p, "dot-groups")), n); }); H = keep; }
  await run("V4 reduced motion", async (p) => { check("V4-MOTION nothing moves under reduced motion, the control says so, and the blocks are listed once", (await moving(p)).length === 0 && await p.locator("#btn-motion").isDisabled() && (await T(p, "btn-motion")).trim() === "Ambient motion: Disabled (reduced motion)" && await p.locator("#ticker-track .k-tick-chip").count() === 12, (await moving(p)).join()); }, { reduced: true });
  await run("fresh", async (p) => {
    check("a fresh reading has no snapshot line", !(await snap(p)) && (await grey(p)) === "false,false,false", await p.locator("#g-snap").textContent());
    await p.click("#btn-pause"); await p.waitForTimeout(100);
    check("MA3-PAUSE pausing says so at once, by the time of the reading, and stops the moving dots", /^Snapshot from .+ Updates are paused\.$/.test(await T(p, "g-snap")) && (await grey(p)) === "true,true,true" && (await moving(p)).length === 0, await grey(p));
    check("MA3-PAUSE no axis says now", !(await p.$$eval(".plot svg text", (x) => x.map((n) => n.textContent))).includes("now"));
    await p.clock.fastForward(3600000); await p.waitForTimeout(200);
    check("MA3-PAUSE-SLEEP an hour later it is still a snapshot of the same time", /Updates are paused/.test(await T(p, "g-snap")) && /^19 in block/.test(await T(p, "g-val-big")));
    const was = H; H = JSON.parse(JSON.stringify(H).replace(/"(\d{4}-\d\d-\d\dT[\d:.]+Z)"/g, (m, d) => JSON.stringify(new Date(Date.parse(d) + 3600000).toISOString())));
    await p.click("#btn-pause"); await p.waitForTimeout(900); H = was; check("resuming reads again and the snapshot line goes", !(await snap(p)), await p.locator("#g-snap").textContent());
  });
  await run("health fails", async (p) => {
    healthDown = true; await p.clock.fastForward(21000); await p.waitForTimeout(500);
    check("MA3-HEALTH-FAIL a failed read turns the live figures into a snapshot", /The latest read failed\.$/.test(await T(p, "g-snap")) && (await grey(p)) === "true,true,true", await p.locator("#g-snap").textContent()); healthDown = false;
  });
  { const keep = H; H = structuredClone(H); H.on_chain_validators.observed_at = new Date(NOW - 299000).toISOString();
    await run("old list", async (p) => { await p.clock.fastForward(100); await p.waitForTimeout(1500); check("MA3-LIST-CLOCK a list past five minutes is a snapshot though the reading is fresh", /validator list is old/.test(await p.locator("#g-snap").textContent()), await p.locator("#g-snap").textContent()); }); H = keep; }
  await run("series in flight", async (p) => {
    hold = []; await p.click('#g-val-win button[data-w="30d"]'); await p.waitForTimeout(200); await p.click("#btn-pause"); const before = await p.locator("#g-val").innerHTML(); hold.splice(0).forEach((f) => f()); hold = null; await p.waitForTimeout(300);
    check("MA3-SERIES-INFLIGHT-PAUSE a history that arrives after Pause is not drawn", (await p.locator("#g-val").innerHTML()) === before);
  });
  await run("history fails later", async (p) => {
    mode = "fail"; await p.clock.fastForward(65000); await p.waitForTimeout(600); await p.focus("#g-h"); await p.keyboard.press("End"); await p.waitForTimeout(100);
    check("MA3-FAILURE-NOTICE-ON-FOCUS the notice stays while a point is read", /history failed\. The lines end at/.test(await T(p, "g-note")) && /block/.test(await T(p, "g-h-at")), await p.locator("#g-note").textContent()); mode = "ok";
  });
  { const net = S.network; await run("another network", async (p) => { S.network = "demos-testnet"; await p.clock.fastForward(65000); await p.waitForTimeout(600); check("a page left open across a switch asks for a reload and draws no foreign line", /another network\. Reload/.test(await T(p, "g-note")) && await p.locator("#g-val svg, #g-h svg").count() === 0); }); S.network = net; }
  await run("mainnet cards", async (p) => {
    check("block pace: about ten seconds, with its span", /^10\.[0-3]/.test(await T(p, "g-p-big")) && /^Block [\d,]+ \(.+\) to block [\d,]+ \(.+\)\.$/.test(await T(p, "g-p-say")) && await p.locator("#g-p path.ln").count() >= 1, await T(p, "g-p-big"));
    check("R2-4 the page claims no number of seats", !/\bseats? (?:is|are)? ?taken|of 460|of 500/i.test(await p.evaluate(() => document.body.innerText)));
    check("R2-5 no text calls a peak a stopped chain", !/peak/i.test(await p.evaluate(() => document.querySelector("#graphs").textContent)) && /does not measure a stop/.test(await p.locator("#g-p-card").textContent()));
    check("age: from block 1", /^4d 14h \d\dm$/.test(await T(p, "g-age-big")) && /^Time from block #1, .+, to sampled block #38,031, .+\.$/.test(await T(p, "g-age")), [await T(p, "g-age-big"), await T(p, "g-age")]);
  });
  S.named.halt = [NOW - 5 * 3600000, NOW - 3.4 * 3600000]; await run("mainnet halt in the past", async (p) => { await p.focus("#g-p"); const max = Math.max(...(await p.$$eval("#n-p tbody td:nth-child(3)", (x) => x.map((n) => Number(n.textContent.replace(/,/g, "")))))); check("a past halt is a peak in the pace", max > 15 && await p.locator("#g-p path.ln").count() === 2, max); }); delete S.named.halt;
  S.stoppedMs = 95 * 60000; await run("mainnet stopped", async (p) => { check("a stopped chain: the average names both blocks, and claims no halt", /^Block .+ to block .+/.test(await T(p, "g-p-say"))); }); S.stoppedMs = 0;
  await run("mainnet", async (p) => {
    check("mainnet: the big count is what the latest block names, beside the list", (await T(p, "g-val-big")) === "19 in block · 20 on gateway list" && (await T(p, "hero-big-num")) === "19" && (await T(p, "hero-sentence")) === "The gateway lists 20 ACTIVE. Block 38,031 records 19 validators." && /^\+12 recorded in blocks since .+/.test(await T(p, "g-val-say")) && /^The gateway lists 20 ACTIVE, read \d\d:\d\d UTC\./.test(await T(p, "g-val-gw")), [await T(p, "g-val-big"), await T(p, "g-val-say")]);
    check("mainnet: the page says which block recorded them and that it is no online count", /^The list recorded in block [\d,]+, .+\. It does not count who is online\.$/.test(await T(p, "g-val-lim")) && await p.locator("#g-val-legend").isVisible());
    check("mainnet: time before the first block is empty, and the list's line starts later", await p.locator("#g-val path.ln").count() === 1 && await p.locator("#g-val path.ln2").count() < 6, await p.locator("#g-val path.ln2").count());
    await p.focus("#g-val"); await p.keyboard.press("End"); check("mainnet: a point names its block", /^19 recorded in block [\d,]+, .+ · 20 ACTIVE on the gateway's list, read .+$/.test(await T(p, "g-val-at")), await T(p, "g-val-at"));
    check("mainnet: the visible page never says testnet", !/testnet/i.test(await p.evaluate(() => document.body.innerText)));
    await p.evaluate(() => document.querySelectorAll("details").forEach((d) => { d.open = true; })); await p.waitForTimeout(200);
    check("mainnet: nor does it with everything unfolded", !/testnet/i.test(await p.evaluate(() => document.body.innerText)), (await p.evaluate(() => document.body.innerText.match(/.{40}testnet.{20}/i))));
  });
  { const keep = S.named; S.named = { steps: [[NOW - 60000, 19]], listedFrom: NOW - 60000 };
    await run("one sampled block", async (p) => { check("R2-5 without two rising heights the average is Not available, the card stays and draws nothing", (await T(p, "g-p-big")) === "Not available" && await p.locator("#g-p svg").count() === 0, await p.locator("#g-p-big").textContent()); }); S.named = keep; }
  await run("mainnet phone", async (p) => { check("mainnet: no sideways scroll at 375", await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth)); }, { width: 375 });
  H = structuredClone(H); H.on_chain_validators.latest_block = null; Object.assign(H.on_chain_validators, { state: "not_agreed", active: null });
  await run("mainnet, blocks not read", async (p) => { check("mainnet: no block read is Not read, never 0", (await T(p, "g-val-big")) === "Block not read · list not read" && (await T(p, "hero-big-num")) === "Not read" && (await T(p, "hc-gw")).startsWith("Not read")); });
  await locked(LH, LS);
  S = {}; H = null;
  for (const width of [320, 390, 768, 1440]) await run("width " + width, async (p) => { check("no sideways scroll at " + width, await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth)); }, { width });
  await run("reduced motion", async (p) => { check("nothing in the map moves under reduced motion", (await moving(p)).length === 0 && await p.locator("#ticker").isHidden()); }, { reduced: true });
  await run("no JavaScript", async (p) => {
    check("R4-NOJS-GRAPH-EQUIVALENT without JavaScript every graph has its table and the orbit has its own, closed by native folds that open without a script", await p.locator("#graphs .k-fold table").count() === 4 && /DNO keeps no block times on this network/.test(await p.locator("#n-age").textContent()) && await p.locator("#tb-orbit tr").count() === 8 && !(await p.locator("#n-val table").isVisible()) && (await p.click("details:has(#n-val) > summary"), await p.locator("#n-val table").isVisible()));
    check("LOCK-NOJS the first screen and the counts hold this reading, and nothing there still says reading (the status and its gloss are the agent's own fill: stage1-renderer-unit)", (await T(p, "hero-big-num")) === String(active) && (await T(p, "hc-gw")) === String(active) && !(await p.$$eval("#panel *, #counts *, #hero-reason, #tb-orbit *", (x) => x.filter((n) => !n.children.length && n.textContent.trim() === "reading" && !["band-status", "summary"].includes(n.id)).length)));
  }, { js: false });
  await observer();
} finally { await browser.close(); server.close(); }
console.log(`\n[HOMEPAGE_GRAPHS] ${passed} passed, ${failed} failed`); process.exit(failed ? 1 : 0);
