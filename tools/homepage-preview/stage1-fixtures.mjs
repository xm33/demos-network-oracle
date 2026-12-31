// Explicit synthetic presentation fixtures. Never a live observation or a
// reconstruction of network history. Derived from the existing public fixtures.
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { SCENARIOS, STAGE1_SCENARIOS } from "./inputs.mjs";
export { STAGE1_SCENARIOS };
const clone = (v) => JSON.parse(JSON.stringify(v));

export function loadStage1Scenario(root, name) {
  const base = SCENARIOS[name] ? name : ["long_summary", "health_adjacent", "invalid_timestamp", "future_timestamp"].includes(name) ? "seed_and_validators" : "insufficient";
  if (!SCENARIOS[name] && !STAGE1_SCENARIOS.includes(name)) throw new Error("Unknown offline fixture: " + name);
  const files = SCENARIOS[base], folder = join(root, "tools", "homepage-preview", "fixtures");
  const o = JSON.parse(readFileSync(join(folder, files[0]), "utf8"));
  const h = JSON.parse(readFileSync(join(folder, files[1]), "utf8"));
  const d = { name, organism: o, health: h, incidents: { context: "demos-testnet", incidents: [], total: 0, active: 0, scope: "public" }, failures: {} };
  o.context = h.context = "demos-testnet";   // the recorded captures are older than the field
  const at = Date.parse(o.observed_at), age = Number.isFinite(o.staleness_seconds) ? o.staleness_seconds : 12;
  d.clockAt = Number.isFinite(at) ? at + age * 1000 : Date.parse("2026-10-22T07:25:52.000Z");
  const record = (n, status = "active") => ({ id: "INC-" + (900000 + n), kind: "condition", status,
    severity: "info", startedAt: new Date(at - n * 600000).toISOString(), resolvedAt: status === "active" ? null : new Date(at).toISOString(),
    description: "Synthetic preview: insufficient public visibility.", affectedNodes: ["PUBLIC_NETWORK_VISIBILITY"] });
  if (name === "stale") {
    o.status = "unknown"; o.data_quality = "insufficient"; o.data_quality_reason = "stale";
    o.confidence = "uncertain"; o.risk = "elevated"; o.agreement = "unknown";
    o.staleness_seconds = 401; d.clockAt = at + 401000;
    o.summary = "The last public observation is older than 300 seconds. DNO cannot form a current reading.";
    o.agreement_detail = { aligned_nodes: null, total_nodes: null, median_block: null, block_spread: null };
  }
  if (name === "no_observation") {
    o.status = "unknown"; o.data_quality = "insufficient"; o.data_quality_reason = "no_observation";
    o.observed_at = null; o.last_updated = null; o.staleness_seconds = null;
    o.summary = "No public observation has completed yet.";
    o.witnesses = { mode: "insufficient", counted: 0, public_seeds: { configured: 3, answered: 0, own_height: 0 }, validators: null };
    h.observed_at = null; h.last_updated = null;
  }
  if (name === "invalid_timestamp") {
    o.observed_at = "not-an-observation-time";
    o.last_updated = null;
    o.summary = "Synthetic preview: the observation time was not reported in a usable form.";
  }
  if (name === "future_timestamp") {
    // The published age remains authoritative. This is equivalent to a visitor
    // clock behind the observation clock, not a corrupt server observation.
    o.observed_at = new Date(d.clockAt + 60000).toISOString();
    o.last_updated = o.observed_at;
    o.summary = "Synthetic preview: the published observation clock is ahead of this visitor's clock, while its reported age remains twelve seconds.";
  }
  if (name.startsWith("conditions_")) {
    o.active_public_conditions = name === "conditions_three" ? 3 : name === "conditions_mismatch" ? 2 : 1;
    d.incidents.incidents = name === "conditions_three" ? [record(1), record(2), record(3)] : [record(1)];
    if (name === "conditions_resolved") d.incidents.incidents = [record(1, "resolved")];
    if (name === "conditions_count_missing") delete o.active_public_conditions;
    if (name === "conditions_failed") d.failures.incidents = 503;
    d.incidents.total = d.incidents.incidents.length;
    d.incidents.active = d.incidents.incidents.filter((r) => r.status === "active").length;
  }
  if (name === "health_adjacent") {
    h.observed_at = new Date(at + 20000).toISOString(); h.last_updated = h.observed_at;
    h.status_reason = "Synthetic adjacent response: this is not the reading's reason.";
  }
  if (name === "long_summary") {
    // A wrapping stress case, not a claim that the schema defines a finite
    // maximum summary length. Keep every word visible; do not truncate to pass.
    o.summary = "One public seed reported its own height, and validators that answer as listed stood in beside it. The compared heights agree, but DNO's sources do not establish how many independent operators are on the network. This is a synthetic long-summary preview, not a live network observation.";
  }
  if (name === "validators_null") {
    o.witnesses.validators = null; o.witnesses.mode = "insufficient"; o.witnesses.counted = 0;
    o.summary = "DNO could not form a sufficient reading from the public height reports in this synthetic observation.";
  }
  if (!SCENARIOS[name]) o._preview = { synthetic: true, base, scenario: name, purpose: "Stage 1 presentation checks only" };
  return clone(d);
}
