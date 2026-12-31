// One setting chooses the network; the testnet is untouched by it, and on mainnet no page says testnet.
import { readFileSync } from "node:fs";
import { networkProfile, networkLogDir, networkText, networkPage, METHOD_MAINNET, MAINNET, HOMEPAGE_MAINNET, MAINNET_NOTE, DOCS_MAINNET, networkContext, seedPattern, docsText, schemaText } from "./networks.mjs";
import { readingPage } from "./reading-page.mjs";
import { isValidIdentity, parseProbeOrigin } from "./public-safety.mjs";
let pass = 0, fail = 0;
const check = (name, ok, got) => { if (ok) { pass++; console.log("  ok   " + name); } else { fail++; console.log("  FAIL " + name + (got === undefined ? "" : " :: " + JSON.stringify(got))); } };
const file = (f) => readFileSync(new URL("../" + f, import.meta.url), "utf8");
// reading.html is one <main>; the page that is served is the homepage's document with it (src/reading-page.mjs).
const page = (f) => f === "reading.html" ? readingPage(file("homepage.html"), file(f)) : file(f);
const FILES = ["homepage.html", "reading.html", "methodology.html", "sources.html", "agent-guide.html", "about-demos.html", "criteria.html", "commerce.html", "commerce-methodology.html"];
const test = networkProfile(undefined), main = networkProfile("demos-mainnet");

check("without a setting DNO reads the testnet, in the folder it uses now", test.label === "demos-testnet" && !test.open && networkLogDir("logs", test) === "logs");
check("mainnet keeps its store in a folder of its own", main === MAINNET && networkLogDir("logs", main) === "logs/demos-mainnet-596c9acd");
check("a misspelt label stops the start", ["demos-mainet", "Demos Mainnet", "mainnet"].every((v) => { try { networkProfile(v); return false; } catch (e) { return true; } }));
check("three seeds, each with a public http origin and a full identity of its own", Object.values(MAINNET.seeds).length === 3 && new Set(Object.values(MAINNET.seeds).map((s) => s.identity)).size === 3
  && Object.values(MAINNET.seeds).every((s) => isValidIdentity(s.identity) && parseProbeOrigin(s.url).protocol === "http:" && s.operator === "Kynesys"));
check("on the testnet every page is served byte for byte as it is in the repository", FILES.every((f) => networkPage(page(f), f, test) === page(f)));
const lost = HOMEPAGE_MAINNET.filter((r) => !(page("homepage.html") + page("reading.html")).includes(r[0])).map((r) => r[0].slice(0, 60));
check("every sentence replaced on mainnet is still on the homepage or /reading", lost.length === 0, lost);
// The names are replaced first, so a sentence that holds one of them would not be found: the new words must be on the served pages.
const served = FILES.map((f) => networkPage(page(f), f, main)).join("\n"), idle = HOMEPAGE_MAINNET.concat(METHOD_MAINNET).filter((r) => !served.includes(r[1])).map((r) => r[0].slice(0, 60));
check("every one of these replacements takes effect on a served page", idle.length === 0, idle);
const visible = (s) => s.replace(/<!--[\s\S]*?-->/g, "").replace(/<(script|style)[\s\S]*?<\/\1>/g, "");
const left = FILES.filter((f) => !/^commerce/.test(f)).flatMap((f) => (visible(networkPage(page(f), f, main)).replace(/"network_context": "testnet"/g, "").match(/.{0,40}testnet.{0,30}/gi) || []).map((x) => f + ": " + x));
check("on mainnet no page but Commerce, which is about its own protocol, says testnet", left.length === 0, left);
check("on mainnet neither the homepage nor /reading asks for a refused read", !/\/info URLs|getValidators|GET \/info/.test((networkPage(page("homepage.html"), "homepage.html", main) + networkPage(page("reading.html"), "reading.html", main)).replace(/'Each monitor cycle[^']*'/g, "")));
check("the pages that describe the method say once, under the title, what differs", ["methodology.html", "sources.html", "agent-guide.html", "about-demos.html"].every((f) => networkPage(page(f), f, main).split(MAINNET_NOTE).length === 2) && !networkPage(page("criteria.html"), "criteria.html", main).includes(MAINNET_NOTE));
{
  const src = networkPage(page("homepage.html"), "homepage.html", main); let bad = null;
  for (const m of src.matchAll(/<script(?![^>]*(?:src=|application\/))[^>]*>([\s\S]*?)<\/script>/g)) { try { new Function(m[1].replace(/^\s*import .*$/gm, "")); } catch (e) { bad = e.message; } }
  check("the homepage's scripts still parse with the mainnet sentences", bad === null, bad);
}
check("the operator's validators are named in the plural", /XM33 runs validators on Demos mainnet/.test(networkText("XM33 runs a validator on the public Demos testnet.", main)));
check("V4 every method sentence that names the testnet's seeds is still on a page", METHOD_MAINNET.every((r) => FILES.some((f) => page(f).includes(r[0]))));
{ const kyne = FILES.filter((f) => !/^commerce/.test(f)).flatMap((f) => (visible(networkPage(page(f), f, main)).match(/.{0,40}kyne-.{0,20}/g) || []).map((x) => f + ": " + x)); check("V4 on mainnet no page names a testnet seed", kyne.length === 0, kyne); }
{ // What DNO reads on the testnet only is said to be so, and the guide's commands go to the mainnet seeds with calls they answer.
  const at = (f) => networkPage(page(f), f, main), guide = at("agent-guide.html"), cmds = guide.slice(guide.indexOf('id="repeat-the-method"')).match(/<pre[\s\S]*?<\/pre>/g).slice(0, 4).join("\n"), read = at("reading.html"), d = docsText(readFileSync(new URL("./agent.mjs", import.meta.url), "utf8"), main);
  check("on mainnet the guide's commands ask the mainnet seeds, and only what a mainnet node answers", cmds.includes("S=http://node2.demos.sh:54550") && !guide.includes(":53550") && !/\/info"|getGenesisDataHash|getNetworkInfo/.test(cmds) && [...cmds.matchAll(/"message":"(\w+)"|for M in (\w+);/g)].every((m) => ["getPeerlist", "getBlockByNumber", "getChainIdentity"].includes(m[1] || m[2])), cmds.slice(0, 200));
  check("on mainnet /reading says that the cross-check RPCs and the fixnet nodes are not read", read.split('<span class="path-live">not read on mainnet</span>').length === 3 && read.includes("three of them read on mainnet") && !/DNO reads the peerlists of its operator\\'s own fixnet nodes, and of an anchor node when one is configured, and probes the peers they list, only/.test(read));
  check("so do the method pages' note and the API page", /<b>Not read here:<\/b> the cross-check RPCs and the fixnet nodes/.test(MAINNET_NOTE) && !d.includes("'The fixnet probe and the peer-listed identities, in two tables.'") && !d.includes("DAHR attempted on the cross-check RPCs, not on the seeds"));
}
// R4-SERVED-H17: the page as it goes out, for both networks, not only the file. Attributes, scripts, drawings and fallbacks included.
{
  const RAW = [/0x[0-9a-fA-F]{64}/, /\b[0-9a-f]{64}\b/i, /\b(?:\d{1,3}\.){3}\d{1,3}\b/], hits = (h) => RAW.flatMap((r) => h.match(r) || []);
  const out = FILES.flatMap((f) => [test, main].flatMap((p) => hits(networkPage(page(f), f, p)).map((x) => f + " " + p.label + ": " + x.slice(0, 20))));
  check("R4-SERVED-H17 no page of either network holds a full identity, a bare 64-digit key or an IPv4 address", out.length === 0, out);
  const m = networkPage(page("homepage.html"), "homepage.html", main), bare = Object.values(MAINNET.seeds).flatMap((x) => [x.identity, x.identity.slice(2), x.identity.slice(2, 18), x.identity.slice(-16)]);
  check("R4-SERVED-H17 nor any long part of a configured seed's key", !bare.some((x) => m.toLowerCase().includes(x)));
  check("R4-SERVED-H17 the patterns are there, one for each seed, on mainnet only", Object.keys(MAINNET.seeds).every((n) => m.includes('data-seed-pattern="' + n + '"')) && !/<svg[^>]*data-seed-pattern/.test(page("homepage.html")));
  const SH = ["#1B2330", "#2F3E54", "#56657C", "#34D399", "#22D3EE"], id = Object.values(MAINNET.seeds)[0].identity, svg = seedPattern("x", id), grid = Array(64).fill(null);
  for (const [, fill, d] of svg.matchAll(/fill="(#[0-9A-F]{6})" d="([^"]*)"/g)) for (const [, x, y] of d.matchAll(/M(\d+) (\d+)h5v5h-5z/g)) grid[(y - 1) / 6 * 8 + (x - 1) / 6] = fill;
  check("a pattern is its key's 64 digits, 8 by 8, in order, in five shades", grid.every((g, i) => { const v = parseInt(id[2 + i], 16); return g === SH[v < 3 ? 0 : v < 6 ? 1 : v < 10 ? 2 : v < 13 ? 3 : 4]; }), grid.filter((x) => !x).length);
}
{
  const m = networkPage(page("homepage.html"), "homepage.html", main);
  check("R4-NETWORK-COHORT each page is bound to its own context, and a relaunched chain gets another", page("homepage.html").includes('data-context="demos-testnet"') && networkContext(test) === "demos-testnet" && networkContext(main) === "demos-mainnet:8587492:596c9acd862a88b9" && m.includes('data-context="' + networkContext(main) + '"') && !m.includes('data-context="demos-testnet"') && networkContext({ ...MAINNET, genesisHash: "f".repeat(64) }) !== networkContext(main));
  const agent = readFileSync(new URL("./agent.mjs", import.meta.url), "utf8"), a = agent.indexOf("var DOCS_HTML = "), docs = agent.slice(a, agent.indexOf("\nDOCS_HTML = docsText", a));
  const lostDocs = DOCS_MAINNET.filter((r) => !docs.includes(r[0])).map((r) => r[0].slice(0, 60)); check("R4-MAINNET-CONTRACT-DOCS every sentence replaced on the API page is still there", a > 0 && lostDocs.length === 0, lostDocs);
  const d = docsText(docs, main), stale = d.replace(/<[^>]*>/g, " ").match(/.{0,50}(testnet|two seeds return the same|getValidators|no validator stands in).{0,30}/gi); check("R4-MAINNET-CONTRACT-DOCS on mainnet the API page claims no agreed list and no testnet, and no longer says that nobody can stand in", !stale && docsText(docs, test) === docs, stale);
  for (const f of ["organism.schema.json", "series.schema.json"]) { const raw = page(f), o = JSON.parse(schemaText(raw, main)), re = new RegExp(JSON.parse(raw).properties.context.pattern);
    check("R4-MAINNET-CONTRACT-DOCS " + f + " knows the context of both networks, says what differs on mainnet, and is the file itself on the testnet", schemaText(raw, test) === raw && o["x-network"].context === networkContext(main) && /never by the gateway alone/.test(o["x-network"].note) && !/No validator stands in/.test(schemaText(raw, main)) && re.test(networkContext(main)) && re.test(networkContext(test)) && !re.test("demos-mainnet") && !(o.required || []).includes("context")); }
}
check("V4 the full name stays on every page", FILES.every((f) => networkPage(page(f), f, main).includes("Demos Network Oracle")));
console.log(`\n[NETWORKS] ${pass} passed, ${fail} failed`); process.exit(fail ? 1 : 0);
