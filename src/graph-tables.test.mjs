// The no-JavaScript tables, one under each graph: the same values as /health and /series, each with its own time; not read is never 0.
import { homeTables, orbitRows, validatorRows, readingRows, paceRows } from "./graph-tables.mjs";
import { seriesFixture } from "../tools/homepage-preview/series-fixture.mjs";
let pass = 0, fail = 0;
const check = (name, ok, got) => { if (ok) { pass++; console.log("  ok   " + name); } else { fail++; console.log("  FAIL " + name + (got === undefined ? "" : " :: " + JSON.stringify(got).slice(0, 500))); } };
const NOW = Date.UTC(2026, 11, 29, 12, 0, 30), iso = (ms) => new Date(ms).toISOString(), plain = (h) => h.replace(/&#39;/g, "'");
const oc = { state: "gateway_reported", active: 20, observed_at: iso(NOW - 60000), latest_block: { height: 38031, at: iso(NOW - 180000), named: 19 } };
const watch = { state: "observed", watched: 20, answered_as_listed: 9, answered_other_key: 0, no_answer: 1, answered_no_key: 2, not_dialed: 8, round_at: iso(NOW - 30000) };
const nodes = [{ name: "mainnet-node2", ok: true, latencyMs: 64, block: 38034, operator: "Kynesys" }, { name: "mainnet-node3", ok: false }];
const row = (rows, what) => rows.find((r) => r[0].includes(what));
{
  const r = orbitRows({ publicNodes: nodes, validator_watch: watch, observed_at: iso(NOW) });
  check("the orbit's table has the seeds at the reading's time and the watch at its own", row(r, "mainnet-node2").slice(1).join("|") === "#38,034 · 64 ms|2026-12-29 12:00 UTC" && row(r, "mainnet-node3")[1] === "no answer" && r.length === 6, r);
  check("an observed zero is 0, and a reply without a key counts as no usable answer", row(r, "another key")[1] === "0" && r.some((x) => /^Direct watch/.test(x[0]) && x[1] === "3"), r);
  const n = orbitRows({ publicNodes: null, validator_watch: null, observed_at: null });
  check("what was not read says so, and no 0 stands for it", n.length === 4 && n.every((x) => x[1] === "not read" && x[2] === "-"), n);
}
{
  const pts = [{ t: iso(NOW - 6e6), active: 0, named: 7, block: 5, block_at: iso(NOW - 7e6) }, { t: iso(NOW - 5e6), active: 3 }, { t: iso(NOW - 4e6), active: null, named: 8, block: 105, block_at: iso(NOW - 6e6) }, { t: iso(NOW - 3e6), active: null }, { t: iso(NOW - 2e6), named: 8, block: 105, block_at: iso(NOW - 6e6) }];
  const body = { validators: { points: pts } }, v = validatorRows(body), p = paceRows(body);
  check("block-only and list-only samples are both in the 7-day table, each with its own time; empty steps are counted", v.rows.length === 4 && v.empty === 1 && v.rows.some((x) => x[0] === "-" && x[4] === "3") && v.rows.some((x) => x[2] === "7" && x[4] === "0" && x[0] !== x[3]), v);
  check("pace is taken between rising sampled blocks only, on the blocks' own times", p.length === 1 && p[0][1] === "105" && p[0][2] === "10.0", p);
}
{
  const day = seriesFixture("24h", NOW, { height: 38034 }), r = readingRows(day), set = (x) => homeTables({ onChain: oc, nodes, observedAt: iso(NOW), day, week: day, mainnet: true, ...x });
  check("one row for each half-hour step, and a step without a round says none was made", r.length === day.reading.buckets.length && r.some((x) => x[1] === "not read" && /^none of/.test(x[7])) && !r.some((x) => x[1] === "0"), r.slice(0, 2));
  const t = set({ week: { error: "x" } });
  check("a record that cannot be read is said, and the others still stand", ["val", "h"].every((k) => /The record could not be read\./.test(t[k])) && /<table/.test(t.s) && /<table/.test(t.l), t.val);
  check("no table without its values: empty is worded, never a row of zeros", ["val", "h", "p", "age", "s", "l"].every((k) => !/<table/.test(homeTables({ onChain: null, nodes: [], observedAt: null, day: null, week: null, mainnet: true })[k])));
  const all = Object.values(set({})).join("");
  check("the tables are native: caption, column and row headers, no script and no full identity", /<caption>/.test(all) && /scope="col"/.test(all) && /scope="row"/.test(all) && !/<script|[0-9a-f]{64}/i.test(all));
  const g = homeTables({ onChain: oc, nodes, observedAt: iso(NOW), day, mainnet: true, week: { chain: { genesis: "596c9acd862a88b9655358ceb3f08ee475a71c7456cbc539e2c6d723c4d3a727" }, validators: { points: [], first_block: { height: 1, at: iso(NOW - 4e8) } } } }).age;
  check("genesis is block 0 without a time, block 1 has its own; the genesis hash is shown by its first 16 characters only", /Genesis<\/th><td>#0<\/td><td>not read<\/td><td>prefix 596c9acd862a88b9<\/td>/.test(g) && /First block<\/th><td>#1<\/td><td>2026-12-24/.test(g) && !g.includes("596c9acd862a88b96"), g);
  check("the list's source is named: the gateway on mainnet, two seeds on the testnet", /the gateway's list/.test(plain(set({}).val)) && /the list two seeds agreed on/.test(set({ mainnet: false }).val));
  check("names from outside are escaped", !/<img/.test(set({ nodes: [{ name: "<img src=x>", ok: false, operator: "<img>" }] }).l));
}
console.log(`\n[GRAPH_TABLES] ${pass} passed, ${fail} failed`); process.exit(fail ? 1 : 0);
