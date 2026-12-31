// /reading, the page the full reading moved to (order of 30 December 2026): built from the homepage's own document, with every r5
// safeguard, element and server-filled table. What the two pages show in a browser: tools/homepage-preview/reading-check.mjs.
// Run: bun src/reading-page.test.mjs
import { readFileSync } from "node:fs";
import { readingPage, READING_ROUTE, READING_TITLE, MOVED_ANCHORS } from "./reading-page.mjs";
import { networkPage, networkProfile, networkContext, MAINNET } from "./networks.mjs";
import { homeNoJs } from "./home-nojs.mjs";
import { SITE_META } from "./site-meta.mjs";
import { publicLanguageHit } from "./banned-public-language.mjs";
import { seriesFixture } from "../tools/homepage-preview/series-fixture.mjs";
// The 182 ids of the detail block that r5 introduced (r5: homepage.html of PATCH-DNO-mainnet-full-claude-r5-2026-12-29).
const R5_IDS = `cycle-title sweep-fill sweep-mark band tile-median-v tile-median-s tile-seeds-v tile-seeds-s seeds-line ctx-cap ctx-witness-rule cards status-ind status-value status-change whybox why-q why-a explain x-status x-at-reading x-src-list x-at-list x-at-check x-seeds xw-status x-insufficient api-v btn-refresh g-f sources-now src-title fold-source-checks seeds scards gc-answered gc-head gc-seeds seeds-at seeds-body versions witnesses wit-n wit-read wit-own wit-counted wit-at populations fold-populations pop-title pop4 p4-oc p4-oc-at p4-cat p4-cat-at p4-rounds p4-rounds-at p4-move p4-move-at validators fold-validators-detail val-title val-note tile-onchain-v tile-onchain-s tile-answered-v tile-answered-s tile-between tile-between-a fold-validators ladder vn-active vb-active vd-active vs-active vn-answered vb-answered vd-answered vs-answered vn-height vb-height vd-height vs-height vn-hour vb-hour vd-hour vs-hour vw-acct acct-sub acct-bar acct-legend acct-notes vw-facts vw-cap vw-growth vg-n vg-line vg-note vw-line formed fold-formation formed-title branch branch-cap branch-now fold-paths paths tab-seeds pe-ind pe-status pulse pl-seeds tab-rpc tab-fixnet tab-catalog pl-catalog tab-validators vt-path pl-validators path-panel agreement fold-agreement-detail agreement-title agree-strip ag-ind ag-state ag-aligned ag-spread odo ag-height x-agree ag-reason fold-agree agree-cap agree-wrap find-node find-title catalog find find-clear find-hint find-result find-actions lookup-btn lookup-result fold-catalog gc-seen growth-line crawl-line overlap overlap-bars seen-drop cat-cap-more cat-filter cat-grid last-24h fold-24h h24-title fold-recent-context h24 perspectives persp-title api api-title fold-api-example ep-seg lang-seg ep-what snippet copy-btn raw-toggle raw-sum send-btn send-meta resp dahr-block dahr dahr-meta copy-status limits words fold-words`.split(" ");
let pass = 0, fail = 0, pending = 0;
const check = (name, ok, got) => { if (ok) { pass++; console.log("  ok   " + name); } else { fail++; console.log("  FAIL " + name + (got === undefined ? "" : " :: " + JSON.stringify(got).slice(0, 700))); } };
const read = (f) => readFileSync(new URL("../" + f, import.meta.url), "utf8");
const HOME = read("homepage.html"), MAIN = read("reading.html"), PAGE = readingPage(HOME, MAIN);
const count = (s, x) => s.split(x).length - 1, markup = (s) => s.replace(/<!--[\s\S]*?-->|<(script|style)\b[\s\S]*?<\/\1>/g, "");
const ids = (s) => [...markup(s).matchAll(/\sid="([^"]+)"/g)].map((m) => m[1]);
const part = (s, a, b) => s.slice(s.indexOf(a), s.indexOf(b, s.indexOf(a)) + b.length);

console.log("[READING_PAGE] the document");
check("RP1 the page is at /reading and says plainly what it is: no product name, nothing claimed", READING_ROUTE === "/reading" && SITE_META["/reading"].title === READING_TITLE && count(PAGE, "<title>" + READING_TITLE + "</title>") === 1
  && !/demos|proof|prove|verif/i.test(READING_TITLE) && !publicLanguageHit(READING_TITLE) && /<h1 id="cycle-title">The full reading, field by field<\/h1>/.test(PAGE) && count(PAGE, "<h1") === 1, READING_TITLE);
for (const [name, a, b] of [["style sheets", "<style", "</style>"], ["header", '<header class="k-site-', "</header>"], ["sticky bar", 'id="readbar"', "\n"]])
  check("RP2 both pages have the same " + name, HOME.includes(a) && part(HOME, a, b).replaceAll('aria-current="page"', "") === part(PAGE, a, b).replaceAll('aria-current="true"', "").replaceAll('aria-current="page"', ""));
const foot = (s) => part(s, "<footer", "</footer>"), script = (s) => s.slice(s.lastIndexOf("<script>"));
check("RP2 both pages have the same footer and the same script; only the current page is marked otherwise", foot(HOME).replace(' aria-current="page"', "") === foot(PAGE) && script(HOME) === script(PAGE) && script(HOME).length > 100000);
check("RP3 no menu calls /reading the page behind 'Reading', which is the homepage", !/aria-current="page"/.test(markup(PAGE)) && count(PAGE, '<a href="/" aria-current="true">Reading</a>') === 2);
for (const [name, h, m] of [["a homepage without its <main>", HOME.replace('<main id="top">', "<main>"), MAIN], ["a homepage with another title", HOME.replace("<title>Demos Network Oracle</title>", "<title>x</title>"), MAIN], ["a reading.html that is not one <main>", HOME, "<div>" + MAIN]]) {
  let stopped = false; try { readingPage(h, m); } catch (e) { stopped = true; } check("RP4 " + name + " stops the page from being built, it is never served in part", stopped);
}
const agent = read("src/agent.mjs");
check("RP5 the agent serves it, filled for readers without JavaScript, and lists it in the Menu, the sitemap and /docs", agent.includes('reqPath === "/reading") {') && agent.includes("res.end(renderHomepageNoJs(READING_HTML));") && /\["\/reading","reading","Full reading","read"\]/.test(agent.replace(/\s+/g, "").replace("Fullreading", "Full reading")) && agent.includes("docsEntry('GET /reading'") && "/reading" in SITE_META);

console.log("[READING_PAGE] where the homepage ends, and the way over");
const tail = markup(HOME.slice(HOME.indexOf('id="about-demos"'))), afterAbout = tail.slice(tail.indexOf("</section>") + 10, tail.indexOf("<footer"));
check("LOCK-SECTION-ORDER on the homepage nothing stands between New to Demos and the footer", tail.indexOf("</section>") > 0 && tail.indexOf("<footer") > 0 && afterAbout.replace(/<\/(?:div|main)>|\s/g, "") === "" && !/id="full-reading"/.test(markup(HOME)), afterAbout.slice(0, 300));
const about = part(markup(HOME), 'id="about-demos"', "</section>");
check("RP6 one plain link under New to Demos leads to /reading, and it is the last thing there", count(about, 'href="/reading"') === 1 && count(markup(HOME), 'href="/reading"') === 1 && /id="to-reading"/.test(about) && !/<(?:a|p|h\d)\b/.test(about.slice(about.indexOf("</a>", about.indexOf('id="to-reading"')) + 4)));
const list = (HOME.match(/const MOVED = (\[[^\]]*\])/) || [])[1];
check("RP7 an old link to a section of the homepage is sent on: the script's list is the module's, and each target is on /reading and not on the homepage", !!list && JSON.stringify(JSON.parse(list.replace(/'/g, '"'))) === JSON.stringify(MOVED_ANCHORS) && MOVED_ANCHORS.every((a) => ids(PAGE).includes(a) && !ids(HOME).includes(a)), MOVED_ANCHORS.filter((a) => !ids(PAGE).includes(a) || ids(HOME).includes(a)));

console.log("[READING_PAGE] SUBPAGE-SAFEGUARD-PARITY");
const have = ids(PAGE), lost = R5_IDS.filter((x) => have.filter((y) => y === x).length !== 1);
check("SUBPAGE-SAFEGUARD-PARITY all " + R5_IDS.length + " ids that came from r5 are on /reading, once each, none renamed", R5_IDS.length === 182 && new Set(R5_IDS).size === 182 && lost.length === 0, lost);
check("SUBPAGE-SAFEGUARD-PARITY no id is on the page twice", new Set(have).size === have.length, have.filter((x, i) => have.indexOf(x) !== i));
const H = (s) => s.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ");
const SAFE = { "the ten limits, open": () => (part(PAGE, '<section class="section" id="limits"', "</section>").match(/<li>/g) || []).length >= 10, "what the reading leaves out": () => PAGE.includes("Not part of this reading: peer-listed identities and the on-chain validator count."),
  "the witness rule": () => /href="\/methodology#witnesses"/.test(PAGE), "the fallback disclosure": () => /id="fallback-disclosure"/.test(PAGE), "the operator's disclosure": () => /counts like any other/.test(H(PAGE)), "who runs the seeds": () => /one organization, Kynesys, which does not operate DNO/.test(H(PAGE)),
  "the lookup's privacy note": () => /lookup-btn/.test(PAGE) && /id="find-hint"/.test(PAGE), "the note for readers without JavaScript": () => /<noscript>/.test(PAGE), "the freshness note": () => /LIVE is the age of DNO's last completed observation, not the network's state\./.test(PAGE), "Pause and Refresh": () => /id="btn-pause"/.test(PAGE) && /id="btn-refresh"/.test(PAGE) };
for (const [name, f] of Object.entries(SAFE)) check("SUBPAGE-SAFEGUARD-PARITY " + name + " is on /reading", f());
const fx = (k) => JSON.parse(read("tools/homepage-preview/fixtures/" + k + "-seeds_only.json")), o = fx("organism"), h = fx("health"), NOW = Date.parse(o.observed_at), TABLES = ["n-val", "n-h", "n-p", "n-age", "n-s", "n-l", "tb-orbit"];
const chain = { active: 20, asListed: 19, height: 38034, network: "demos-mainnet", named: { steps: [[NOW - 4.6 * 86400000, 7], [NOW - 86400000, 19]], listedFrom: NOW - 5 * 3600000 } };
for (const net of [networkProfile(undefined), MAINNET]) {
  const main = net === MAINNET, S = main ? chain : { height: o.agreement_detail.median_block };
  const fillOf = (html, file) => homeNoJs(networkPage(html, file, net), { organism: o, health: h, hosts: {}, orgs: false, mainnet: main, day: seriesFixture("24h", NOW, S), week: seriesFixture("7d", NOW, S) });
  const a = fillOf(HOME, "homepage.html"), b = fillOf(PAGE, "reading.html"), rows = (s, id) => { const i = s.indexOf('id="' + id + '"'), t = s.slice(i, s.indexOf(id === "tb-orbit" ? "</tbody>" : "</table>", i)); return (t.match(/<tr[\s\S]*?<\/tr>/g) || []).map(H); };
  const bad = TABLES.filter((t) => rows(b, t).length < 3 || JSON.stringify(rows(a, t)) !== JSON.stringify(rows(b, t)));
  check("SUBPAGE-SAFEGUARD-PARITY " + net.label + ": the six graph tables and the orbit's are served with their rows on /reading, the same as on the homepage" + (main ? "" : " (the testnet's record samples no blocks, so pace and age have none on either page)"), main ? bad.length === 0 : bad.every((t) => t === "n-p" || t === "n-age"), bad.map((t) => [t, rows(a, t).length, rows(b, t).length]));
}

// CONTEXT-DOC-PARITY: the operator adopted `context` on 30 December 2026, within API 1.2. Every schema field a page shows must be in
// Methodology and in the Agent guide.
{
  // Shown by name: the fields of the homepage's JSON example, the rows of its field table, and the six cards of /reading.
  const schema = new Set(["organism.schema.json", "series.schema.json"].flatMap((f) => Object.keys(JSON.parse(read(f)).properties)));
  const named = [...(read("src/home-lock.mjs").match(/\[("api_version"[^\]]*)\]\.forEach/) || ["", ""])[1].matchAll(/"([a-z_]+)"/g)].map((m) => m[1])
    .concat([...HOME.matchAll(/<tr><td class="k-mono">([a-z_]+)<\/td>/g)].map((m) => m[1]), [...PAGE.matchAll(/data-card="([a-z_]+)"/g)].map((m) => m[1] === "reading_agreement" ? "agreement" : m[1]));
  const shown = [...new Set(named)].filter((k) => schema.has(k));
  const missing = ["methodology.html", "agent-guide.html"].flatMap((f) => shown.filter((k) => !new RegExp("<code>[^<]*\\b" + k + "\\b[^<]*</code>").test(read(f))).map((k) => f + ": " + k));
  check("CONTEXT-DOC-PARITY every schema field a page shows is documented in Methodology and the Agent guide", shown.length >= 10 && shown.includes("context") && shown.includes("api_version") && missing.length === 0, [shown.length, missing]);
  // The value each network's pages give is the one its answers carry; the join rule and the version are said where agents read.
  for (const net of [networkProfile(undefined), MAINNET]) {
    const value = networkContext(net), other = networkContext(net.open ? networkProfile(undefined) : MAINNET), docs = ["methodology.html", "agent-guide.html"].map((f) => networkPage(read(f), f, net)), example = JSON.parse(/<pre data-copy tabindex="0">(\{[\s\S]*?\})<\/pre>/.exec(docs[1])[1]);
    check("CONTEXT-DOC-PARITY " + net.label + ": both guides give this server's own value and no other network's, and say what a reader must not join", docs.every((d) => d.includes("This server's value is <code>" + value + "</code>") && !d.includes(other) && /different values are about different chains/.test(d)) && example.context === value && example.api_version === "1.2", [value, example.context]);
    check("CONTEXT-PAGE-PARITY " + net.label + ": homepage and /reading are bound to the context the answers carry" + (net.open ? ", and each shows the chain id and the start of the genesis hash" : ""), [networkPage(HOME, "homepage.html", net), networkPage(PAGE, "reading.html", net)].every((h) => h.includes('data-context="' + value + '"')) && [networkPage(HOME, "homepage.html", net), networkPage(PAGE, "reading.html", net)].every((h) => net.open ? h.includes("chainId " + net.chainId + " · genesis " + net.genesisHash.slice(0, 8)) : !/chainId \d|genesis [0-9a-f]{8}/.test(markup(h))));
  }
  // The fields that came with stand-ins on mainnet: described where agents and people read, and, in /organism, in its contract.
  const NEW = ["pool", "admitted_at", "member_at", "qualified_at", "kept_pool", "fallback_block_identity"], guide = networkPage(read("agent-guide.html"), "agent-guide.html", MAINNET), pool = JSON.parse(read("organism.schema.json"));
  check("CONTEXT-DOC-PARITY the fields about validators in a seed's place are in the Agent guide, and the one /organism carries is in its schema", NEW.every((k) => guide.includes("<code>" + k + "</code>") || new RegExp("<code>[^<]*\\b" + k + "\\b[^<]*</code>").test(guide)) && /"pool"/.test(JSON.stringify(pool)) && NEW.slice(1, 4).every((k) => JSON.stringify(pool).includes('"' + k + '"')), NEW.filter((k) => !new RegExp("<code>[^<]*\\b" + k + "\\b[^<]*</code>").test(guide)));
  const log = read("methodology.html"), entry = (log.slice(log.indexOf('id="methodology-changelog"')).match(/<p><b>[\s\S]*?<\/p>/) || [""])[0];
  check("CONTEXT-DOC-PARITY Methodology's changelog opens with the dated entry on the network, the stand-ins and the organizations, as facts", /^<p><b>Network, stand-ins without an agreed list, organizations — 2026-12-30\.<\/b>/.test(entry) && ["<code>context</code>", "witnesses", "organization"].every((x) => entry.includes(x)) && !/\b(improve|better|safer|trusted|we )\b/i.test(entry), entry.slice(0, 200));
  const agent = read("src/agent.mjs"), block = (path) => { const i = agent.indexOf('reqPath === "' + path + '"'); return agent.slice(i, agent.indexOf("} else if (reqPath", i + 10)); };
  const bare = ["/organism", "/health", "/series", "/incidents", "/catalog", "/catalog/lookup", "/peers"].filter((p) => !block(p).includes("PUBLIC_CONTEXT"));
  check("CONTEXT-DOC-PARITY the seven answers the guides name carry it, and so do the two that can say a record is unavailable", bare.length === 0 && /JSON\.stringify\(\{ context: PUBLIC_CONTEXT, scope: incScope, total: 0[^\n]*error: "incidents unavailable"/.test(agent) && /Object\.assign\(\{ context: PUBLIC_CONTEXT \}, seriesBody\)/.test(agent), bare);
  const fields = HOME.slice(HOME.indexOf("<summary>Additive /organism fields"), HOME.indexOf("</table>", HOME.indexOf("<summary>Additive /organism fields")));
  check("CONTEXT-DOC-PARITY the adopted field is not called PROPOSED, and the five that are not adopted still are", /<td class="k-mono">context<\/td><td class="k-mono">string<\/td><td>In use, API 1\.2<\/td>/.test(fields) && (fields.match(/PROPOSED<\/span>/g) || []).length === 5 && !/waits for the operator|DRAFT: not served/.test(read("organism.schema.json")));
}
// GUARD-SCOPE-PARITY: a guard that says "must not appear" holds for both pages, on both networks, as they are served. A guard that says
// "must be there" names its page above: the first screen's own markers belong to the homepage (H5d), its safeguards to both.
{
  const MUST_NOT = { "a full key or a full hash": /\b(?:0x)?[0-9a-f]{64}\b/i, "an IP address": /\b(?:\d{1,3}\.){3}\d{1,3}\b/, "an address with a port": /https?:\/\/[a-z0-9.-]+:\d{2,5}/i, "a script or style from elsewhere": /<(?:script|link|img|iframe)[^>]+(?:src|href)="https?:\/\/(?!demos-oracle\.com)/i, "a claim that the reading is posted": /reading is posted on chain/i };
  const text = (t) => H(markup(t)).replace(/This is not a decentralization score\./g, "");
  for (const net of [networkProfile(undefined), MAINNET]) for (const [file, html] of [["homepage.html", HOME], ["reading.html", PAGE]]) {
    const page = networkPage(html, file, net), hit = Object.entries(MUST_NOT).filter(([, re]) => re.test(markup(page))).map(([k, re]) => [k, re.exec(markup(page))[0].slice(0, 80)]), other = net.open ? /\bkyne-node/ : /mainnet-node|\b8587492\b/;
    check("GUARD-SCOPE-PARITY " + net.label + " " + file + ": no full key, IP, port, outside script or claim of posting, no banned word, and nothing of the other network's seeds", hit.length === 0 && !publicLanguageHit(text(page)) && !other.test(markup(page)), [hit, publicLanguageHit(text(page)), other.exec(markup(page))]);
    check("GUARD-SCOPE-PARITY " + net.label + " " + file + ": what must be there is there: who builds DNO and runs validators, that it only watches, who runs the seeds, and that the reading is never posted", /XM33 runs (a validator|validators) on/.test(text(page)) && /independent, watch-only public observability layer/.test(text(page)) && /one organization, Kynesys/.test(text(page)) && /(reading itself|public reading|reading) is never posted/.test(text(page)));
  }
  const limits = read("tools/homepage-preview/stage1-check.mjs");
  check("GUARD-SCOPE-PARITY each page has a word limit of its own, under its own name (measured in stage1-check.mjs)", limits.includes('const limit = PAGE === "/" ? 2123 : 1200;') && limits.includes('PAGE === "/" ? "the homepage holds no more words than the locked design, 2,123" : "the full reading, closed, is within the 1200-word fixture budget"'));
  // LEGACY-FRAGMENT-PARITY: a fragment never reaches a server, so without JavaScript /#limits opens the homepage and nothing can send it on.
  // The way over is then a plain link in the page. With JavaScript reading-check.mjs follows every old fragment.
  const link = (markup(HOME).match(/<a [^>]*id="to-reading"[^>]*>/) || [""])[0];
  check("LEGACY-FRAGMENT-PARITY without JavaScript the way to /reading is a plain link in the page itself, not hidden and not made by the script", /href="\/reading"/.test(link) && !/\bhidden\b/.test(link) && !MOVED_ANCHORS.some((a) => new RegExp('id="' + a + '"').test(markup(HOME))));
}
// READING-CONFIG-COPY: the heading over the seeds is counted from the seeds each network dials.
for (const net of [networkProfile(undefined), MAINNET]) {
  const page = networkPage(PAGE, "reading.html", net), hosts = Object.values(JSON.parse(/id="seed-hosts"[^>]*data-hosts="([^"]*)"/.exec(networkPage(HOME, "homepage.html", net))[1].replace(/&quot;/g, '"'))), W = ["No", "One", "Two", "Three"], n = new Set(hosts).size;
  const heads = page.match(/[A-Z][a-z]+ URLs?\. [A-Z][a-z]+ hostnames?\. [A-Z][a-z]+ organizations?\./g) || [];
  check("READING-CONFIG-COPY " + net.label + ": " + hosts.length + " URLs, " + n + " hostnames, one organization, and the second-port note only where two share a host", JSON.stringify(heads) === JSON.stringify([W[hosts.length] + " URLs. " + W[n] + " hostnames. One organization."]) && /second port on another's hostname/.test(page) === (n < hosts.length), heads);
}
// READING-H24-BOUNDARY: written into the page itself, outside every hidden block, fold and script.
for (const net of [networkProfile(undefined), MAINNET]) for (const [name, html] of [["homepage", networkPage(HOME, "homepage.html", net)], ["/reading", networkPage(PAGE, "reading.html", net)]]) {
  const m = markup(html), at = m.search(/reading(?: itself)? is never posted on chain/), before = m.slice(0, at), open = (before.match(/<details/g) || []).length - (before.match(/<\/details>/g) || []).length;
  check("READING-H24-BOUNDARY " + net.label + " " + name + ": the reading is said never to be posted, whatever /health says about DAHR, and no blanket claim about signing", at > 0 && open === 0 && !/<[a-z]+[^>]*\shidden[^>]*>[^<]*$/.test(before) && !/(does not|never|cannot) (sign|attest)/i.test(m.replace(/<[^>]+>/g, " ")), [at, open]);
}
console.log("\n[READING_PAGE] " + pass + " passed, " + fail + " failed, " + pending + " pending");
process.exit(fail ? 1 : 0);
