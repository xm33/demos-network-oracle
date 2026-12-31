// tools/homepage-preview/serve.mjs — the working tree's homepage and /reading on your own machine, with live or fixture readings.
//
// Serves homepage.html from the working tree, byte for byte, and /reading built from it and reading.html, both re-read on every request, and the kit
// files under the names the agent serves them (inputs.mjs). Everything else the page asks for (/organism, /health,
// /catalog/lookup, /incidents, the links to other pages) is fetched from the source and passed through unchanged:
//   node tools/homepage-preview/serve.mjs                               live: https://demos-oracle.com (the default)
//   node tools/homepage-preview/serve.mjs --source=http://127.0.0.1:55225   a local agent
//   node tools/homepage-preview/serve.mjs --fixture=capture_witnesses      a historical fixture (inputs.mjs)
//   node tools/homepage-preview/serve.mjs --fixture=conditions_one         a synthetic Stage 1 fixture
//   --port=8787 (the default)
// The page draws only bodies that carry its own network context. A source older than that field (the public site until this
// version runs there) is therefore shown as not readable.
// Read-only: it sends only GET requests, to the source alone, and listens on 127.0.0.1 only. Links to other pages show
// those pages as the source serves them today. Fixture mode never calls that source:
// it supplies /incidents and offline subpages through fixture-pages.mjs; /docs and
// /reference come from the agent's own code with made-up rows. No dependencies beyond Node 18+.
import { createServer } from "node:http";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { kitAssets, SCENARIOS } from "./inputs.mjs";
import { loadStage1Scenario, STAGE1_SCENARIOS } from "./stage1-fixtures.mjs";
import { fixturePage, homeDocument } from "./fixture-pages.mjs";
import { seriesFixture } from "./series-fixture.mjs";

const here = dirname(fileURLToPath(import.meta.url));
const ROOT = join(here, "..", "..");
const arg = (k, d) => { const a = process.argv.find((x) => x.startsWith("--" + k + "=")); return a ? a.slice(k.length + 3) : d; };
const PORT = Number(arg("port", "8787"));
const FIXTURE = arg("fixture", null);
const SOURCE = FIXTURE ? null : new URL(arg("source", "https://demos-oracle.com")).origin;
if (FIXTURE && !SCENARIOS[FIXTURE] && !STAGE1_SCENARIOS.includes(FIXTURE)) { console.error("No fixture scenario '" + FIXTURE + "'. Scenarios: " + [...new Set([...Object.keys(SCENARIOS), ...STAGE1_SCENARIOS])].join(", ")); process.exit(2); }
const FIX = FIXTURE ? loadStage1Scenario(ROOT, FIXTURE) : null;
const ASSETS = kitAssets(ROOT);

const server = createServer(async (req, res) => {
  const u = new URL(req.url, "http://127.0.0.1");
  if (req.method !== "GET" && req.method !== "HEAD") { res.writeHead(405, { Allow: "GET, HEAD" }); return res.end(); }
  if (u.pathname === "/" || u.pathname === "/reading") { res.writeHead(200, { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "no-store" }); return res.end(FIX ? fixturePage(ROOT, u.pathname, FIX, ASSETS, { noJs: true }) : homeDocument(ROOT, u.pathname)); }
  if (ASSETS[u.pathname]) { res.writeHead(200, { "Content-Type": ASSETS[u.pathname].type }); return res.end(ASSETS[u.pathname].b); }
  if (FIX) {
    const key = { "/organism": "organism", "/health": "health", "/incidents": "incidents" }[u.pathname];
    if (key) {
      res.writeHead(FIX.failures[key] || 200, { "Content-Type": "application/json", "Cache-Control": "no-store" });
      return res.end(JSON.stringify(FIX.failures[key] ? { error: "Synthetic offline fixture failure" } : FIX[key]));
    }
    if (u.pathname === "/series") { res.writeHead(200, { "Content-Type": "application/json", "Cache-Control": "no-store" }); return res.end(JSON.stringify(seriesFixture(u.searchParams.get("window") || "24h", FIX.clockAt))); }
    const page = fixturePage(ROOT, u.pathname, FIX, ASSETS);
    if (page !== null) { res.writeHead(200, { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "no-store" }); return res.end(page); }
    if (u.pathname === "/organism/schema" || u.pathname === "/criteria.json") {
      res.writeHead(200, { "Content-Type": "application/json", "Cache-Control": "no-store" });
      return res.end(readFileSync(join(ROOT, u.pathname === "/organism/schema" ? "organism.schema.json" : "criteria.json")));
    }
    res.writeHead(404, { "Content-Type": "application/json" }); return res.end('{"error":"Not supplied by this offline fixture"}');
  }
  try {
    const r = await fetch(SOURCE + u.pathname + u.search, { headers: { Accept: req.headers.accept || "*/*" }, signal: AbortSignal.timeout(15000) });
    const body = Buffer.from(await r.arrayBuffer());
    res.writeHead(r.status, { "Content-Type": r.headers.get("content-type") || "application/octet-stream", "Cache-Control": "no-store" });
    res.end(body);
  } catch (e) {
    // The page shows a failed read as a failure to read; this says which.
    res.writeHead(502, { "Content-Type": "application/json", "Cache-Control": "no-store" });
    res.end(JSON.stringify({ error: "source unreachable from this machine", source: SOURCE, detail: String(e && e.message || e) }));
  }
});
server.listen(PORT, "127.0.0.1", () => {
  console.log("Homepage preview: http://127.0.0.1:" + PORT + "/  (working tree homepage.html, " + Object.keys(ASSETS).length + " kit files)");
  console.log(FIX ? "Readings: synthetic fixture '" + FIXTURE + "'. No outbound source calls. Static pages use the shared shell; /reference has made-up rows." : "Readings and other pages: " + SOURCE + ", passed through. Ctrl-C to stop.");
});
