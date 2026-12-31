// Offline adapter for the public page renderers. It never imports agent.mjs,
// opens its store, loads environment files, creates a wallet or starts probes.
// Only bounded renderer definitions are evaluated with explicit fixture inputs.
import { readFileSync } from "node:fs";
import { join } from "node:path";
import * as cycle from "../../src/home-cycle.mjs";
import { pageMeta, notFoundPage } from "../../src/site-meta.mjs";
import { sanitizeHeight } from "../../src/public-safety.mjs";
import { standInLine } from "../../src/home-lock.mjs";
import { networkProfile, networkText, networkPage, docsText } from "../../src/networks.mjs";
import { homeNoJs } from "../../src/home-nojs.mjs";
import { readingPage, READING_ROUTE } from "../../src/reading-page.mjs";
import { seriesFixture } from "./series-fixture.mjs";
const NETWORK = networkProfile(process.env.DNO_NETWORK);   // the testnet unless the preview is started for another network
const escape = (v) => String(v).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&#39;");
const SEED_HOSTS = { "kyne-node2": "node2.demos.sh", "kyne-node3": "node3.demos.sh", "kyne-node3b": "node3.demos.sh" };
function bounded(source, start, end) {
  const a = source.indexOf(start), b = source.indexOf(end, a + start.length);
  if (a < 0 || b < a) throw new Error("Offline renderer boundary not found: " + start);
  return source.slice(a, b);
}
const FILES = { "/sources": "sources.html", "/methodology": "methodology.html", "/criteria": "criteria.html",
  "/about-demos": "about-demos.html", "/agent": "agent-guide.html", "/commerce": "commerce.html", "/commerce/methodology": "commerce-methodology.html" };

// The two documents of the homepage's script, as the agent builds them: "/" and /reading.
export function homeDocument(root, path) {
  const home = readFileSync(join(root, "homepage.html"), "utf8");
  return path === READING_ROUTE ? readingPage(home, readFileSync(join(root, "reading.html"), "utf8")) : home;
}
// Made-up peer-listed identities for /reference: one with the peerlist's presence flag set, one without, one not on the latest lists.
export const CATALOG = [["a1", true, true, 38030, 4], ["b2", false, true, 37000, 1034], ["c3", true, false, null, null]].map(([x, online, listed, block, lag]) => ({ identity: "0x" + x.repeat(32), online, listed_this_cycle: listed, block, lag, monitored: false }));
export function fixturePage(root, path, fixture, assets, { noJs = false, network: net = NETWORK } = {}) {
  const source = readFileSync(join(root, "src", "agent.mjs"), "utf8");
  const asset = (prefix) => { const path = Object.keys(assets).find((p) => p.startsWith("/assets/" + prefix + "-")); return path ? { path } : null; };
  const liveText = '<span id="live-text">connecting</span>';
  const liveLabel = 'aria-label="connecting: reading the age of the last completed public observation"';
  const kitArgs = { SITE_CSS: asset("site"), SITE_JS: Object.keys(assets).filter((p) => p.endsWith(".js")).map((path) => ({ path }))[0] || null,
    SITE_FAVICON: asset("dno-favicon"), FONT_SANS: asset("geist"), MARK_ASSET: true,
    MARK_ASSET_PATH: asset("dno-mark")?.path || "", META_ASSETS: {}, pageMeta, networkText, NETWORK: net, LIVE_PENDING_TEXT: liveText, LIVE_PENDING_LABEL: liveLabel };
  // Distinguish the JS/CSS files, which deliberately share their basename.
  kitArgs.SITE_CSS = Object.keys(assets).filter((p) => /\/site-.*\.css$/.test(p)).map((path) => ({ path }))[0] || null;
  const kit = new Function(...Object.keys(kitArgs), bounded(source, "var SITE_NAV =", "var SOURCES_HTML =") + "\nreturn { siteHead, siteHeader, siteFooter, applySiteKit, SITE_PAGES };")(...Object.values(kitArgs));
  if (path === "/" || path === READING_ROUTE) {
    const html = homeDocument(root, path);
    if (!noJs) return html;
    const o = fixture.organism, h = fixture.health;
    const canonical = { ...o, agreement: typeof o.agreement === "string" ? { ...o.agreement_detail, state: o.agreement } : o.agreement };
    const args = { ...cycle, escHtml: escape, computeCanonicalState: () => canonical,
      latestPublicNodes: h.publicNodes || [], latestValidatorRound: null,
      validatorPublishConfig: () => ({}), publicOnChainValidators: () => h.on_chain_validators || null,
      publicValidatorWatch: () => h.validator_watch || null, validatorsNoJsLine: () => null, standInLine, NETWORK: networkProfile(undefined),
      homeLockNoJs: (html, c, hv) => homeNoJs(html, { organism: o, health: { ...h, ...hv }, hosts: SEED_HOSTS, orgs: false, mainnet: false, day: seriesFixture("24h", fixture.clockAt), week: seriesFixture("7d", fixture.clockAt) }) };
    const code = bounded(source, "var HOME_TONE =", "// The locked DNO mark (assets/dno-mark.jpg");
    return new Function(...Object.keys(args), code + "\nreturn renderHomepageNoJs;")(...Object.values(args))(html);
  }
  if (FILES[path]) return kit.applySiteKit(networkPage(readFileSync(join(root, FILES[path]), "utf8"), FILES[path], net), path);
  if (path === "/timeline") {
    const rows = fixture.incidents.incidents.map((r) => ({ id: r.id, status: r.status, severity: r.severity,
      started_at: r.startedAt, resolved_at: r.resolvedAt, duration_seconds: 0, description: r.description,
      affected_nodes: JSON.stringify(r.kind === "condition" ? ["PUBLIC_NETWORK_VISIBILITY"] : []) }));
    const args = { ...kit, sharedDb: { query: () => ({ all: () => rows }) }, INCIDENT_RECONCILIATION_START_AT: "2026-04-23T00:00:00Z",
      isFleetIncident_24h: () => false, isPublicConditionMarker: (r) => r.affectedNodes?.[0] === "PUBLIC_NETWORK_VISIBILITY",
      TIMELINE_RELEASE_EVENTS: [], TIMELINE_STORE_DATED_RELEASES: [], apiFirstStarts: {}, incidentNote: () => null, log: () => {} };
    const code = bounded(source, "function escapeHtmlTL(", "function isFleetIncident_24h(");
    return new Function(...Object.keys(args), code + "\nreturn renderTimelinePage;")(...Object.values(args))();
  }
  const NOT_FILLED = (html) => html;                       // subpageNoJs fills the header's time only, which has its own tests
  if (path === "/docs") {
    const args = { NETWORK: net, docsText, AGENT_VERSION: "0.0-fixture", API_VERSION: fixture.organism.api_version, MONITOR_INTERVAL_MS: 20000, SUPERCOLONY_ENABLED: false, CONSENSUS_ENABLED: false };
    return kit.applySiteKit(new Function(...Object.keys(args), bounded(source, "function docsEntry(", "// FIX BUG 6:") + "\nreturn DOCS_HTML;")(...Object.values(args)), path).replace("__AGENT_WALLET__", "not connected");
  }
  if (path === "/reference") {
    // The agent's own request handler for the page, with made-up catalog rows and no fixnet probe: what it would send.
    let body = "";
    const args = { ...kit, NETWORK: net, networkText, sharedDb: fixture.storeClosed ? null : {}, latestFixnetNodes: [], latestDiscoveredFixnet: [], fixnetObservedAt: 0, latestHealthData: null, sanitizeHeight, subpageNoJs: NOT_FILLED,
      getValidatorGrowth: () => ({ validators: fixture.catalog || CATALOG }), res: { writeHead() {}, end(b) { body = b; } } };
    new Function(...Object.keys(args), bounded(source, "function heightCell(", "// The block-identity object /health publishes") + bounded(source, "function truncId(", "function resolveNodeDisplay(")
      + bounded(source, "      if (!sharedDb) {\n        res.writeHead(503", "    } else if (reqPath === \"/agent\") {"))(...Object.values(args));
    return body;
  }
  if (path === "/404") return notFoundPage({ head: kit.siteHead(null), header: kit.siteHeader(""), footer: kit.siteFooter("") }, kit.SITE_PAGES);
  return null;
}
