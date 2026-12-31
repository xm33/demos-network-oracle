// Pure fixture/renderer checks. No sockets, browser, SDK or agent runtime.
import assert from "node:assert/strict";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { kitAssets } from "./inputs.mjs";
import { loadStage1Scenario, STAGE1_SCENARIOS } from "./stage1-fixtures.mjs";
import { fixturePage } from "./fixture-pages.mjs";
const root = join(dirname(fileURLToPath(import.meta.url)), "..", "..");
const assets = kitAssets(root);
let passed = 0;
const check = (name, fn) => { fn(); passed++; console.log("  ok   " + name); };
for (const name of STAGE1_SCENARIOS) check(name + ": explicit isolated fixture object", () => {
  const a = loadStage1Scenario(root, name), b = loadStage1Scenario(root, name);
  assert.ok(a.organism && a.health && a.incidents);
  assert.ok(Number.isFinite(a.clockAt));
  assert.equal(typeof a.organism.summary, "string");
  a.organism.summary = "mutated by test";
  assert.notEqual(b.organism.summary, a.organism.summary);
});
for (const mode of ["seeds_only", "seed_and_validators", "validators_only", "insufficient"]) check(mode + ": source mode retained", () => assert.equal(loadStage1Scenario(root, mode).organism.witnesses.mode, mode));
check("stale is a dated unknown, not zero-age current data", () => {
  const d = loadStage1Scenario(root, "stale");
  assert.equal(d.organism.status, "unknown"); assert.equal(d.organism.data_quality_reason, "stale");
  assert.equal(d.clockAt - Date.parse(d.organism.observed_at), 401000);
});
check("no observation does not fabricate a timestamp", () => {
  const d = loadStage1Scenario(root, "no_observation");
  assert.equal(d.organism.observed_at, null); assert.equal(d.organism.staleness_seconds, null);
});
check("invalid time and visitor-clock skew are distinct fallback cases", () => {
  for (const name of ["invalid_timestamp", "future_timestamp"]) {
    const d = loadStage1Scenario(root, name);
    assert.equal(d.organism.witnesses.mode, "seed_and_validators");
    assert.ok(!Number.isFinite(Date.parse(d.organism.observed_at)) || Date.parse(d.organism.observed_at) > d.clockAt + 1000);
  }
  const future = loadStage1Scenario(root, "future_timestamp");
  assert.equal(future.organism.staleness_seconds, 12);
});
check("adjacent health is explicitly a different observation", () => {
  const d = loadStage1Scenario(root, "health_adjacent");
  assert.notEqual(d.organism.observed_at, d.health.observed_at);
});
check("condition mismatch fixture has an actual disagreement", () => {
  const d = loadStage1Scenario(root, "conditions_mismatch");
  assert.notEqual(d.organism.active_public_conditions, d.incidents.incidents.filter((r) => r.status === "active").length);
});
check("condition failure is an HTTP failure, not empty successful data", () => assert.equal(loadStage1Scenario(root, "conditions_failed").failures.incidents, 503));
check("missing count and zero remain distinct in the fixture", () => assert.equal(Object.hasOwn(loadStage1Scenario(root, "conditions_count_missing").organism, "active_public_conditions"), false));
check("static pages use the actual shared navigation renderer", () => {
  const html = fixturePage(root, "/sources", loadStage1Scenario(root, "seeds_only"), assets);
  const nav = html.match(/<nav class="nav" aria-label="Primary">([\s\S]*?)<\/nav>/)?.[1];
  assert.ok(nav); assert.ok(nav.includes('href="/timeline"')); assert.ok(nav.includes('href="/about-demos"'));
  assert.equal((nav.match(/<a /g) || []).length, 5);
});
check("actual Timeline renderer emits anchors for fixture record IDs", () => {
  const html = fixturePage(root, "/timeline", loadStage1Scenario(root, "conditions_three"), assets);
  for (const id of ["INC-900001", "INC-900002", "INC-900003"]) assert.ok(html.includes('id="record-' + id + '"'));
});
check("invalid record IDs do not become timeline anchors", () => {
  const d = loadStage1Scenario(root, "conditions_one"); d.incidents.incidents[0].id = "../not-a-record";
  const html = fixturePage(root, "/timeline", d, assets);
  assert.equal(html.includes('id="record-../not-a-record"'), false);
});
for (const name of ["seeds_only", "seed_and_validators", "validators_only", "no_observation"]) check(name + ": no-JS adapter runs only the actual homepage renderer", () => {
  const d = loadStage1Scenario(root, name), html = fixturePage(root, "/", d, assets, { noJs: true });
  assert.ok(html.includes(d.organism.summary));
  assert.ok(html.includes("not refreshing"));
  if (d.organism.observed_at) assert.ok(html.includes("Observed " + d.organism.observed_at.slice(11, 19) + "\u00a0UTC"));
});
check("the pages the agent writes itself (/docs, /reference, the 404 page) come from its own code, with made-up rows only", () => {
  const d = loadStage1Scenario(root, "seeds_only"), of = (path, x = {}) => fixturePage(root, path, { ...d, ...x }, assets);
  assert.ok(of("/docs").includes("<h1>API</h1>") && of("/docs").includes("GET /organism/schema"));
  assert.ok(of("/reference").includes("<h1>Reference</h1>") && of("/reference").includes("0xa1a1…a1a1") && !of("/reference").includes("Fixnet probe"));
  assert.ok(of("/reference", { storeClosed: true }).includes('id="ref-unavailable"') && of("/404").includes("<h1>Page not found</h1>"));
});
check("unknown routes do not open a live proxy", () => assert.equal(fixturePage(root, "/history", loadStage1Scenario(root, "seeds_only"), assets), null));
console.log(`[STAGE1_FIXTURES] ${passed} passed; fixture/renderer checks only, no browser or host test`);
