// The homepage graphs as native tables, for a reader without JavaScript: the same /health objects and the same /series body
// the page's script draws, as they stood when the page was served. Every value stands beside the time and the source of its own
// read. What was not read is said in words, never as 0. Nothing here is computed from two sources.
// Runtime tests: bun src/graph-tables.test.mjs
import { restsOn, keptLine } from "./home-lock.mjs";

const num = (v) => typeof v === "number" && Number.isFinite(v) ? v : null;
const fmt = (n) => n.toLocaleString("en-US");
const NONE = "not read";
export const esc = (v) => String(v).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&#39;");
export const clock = (iso) => { const t = typeof iso === "string" ? Date.parse(iso) : NaN; return Number.isFinite(t) ? new Date(t).toISOString().slice(0, 16).replace("T", " ") + " UTC" : "time not reported"; };
const table = (caption, head, rows) => "<table><caption>" + esc(caption) + "</caption><thead><tr>" + head.map((h) => '<th scope="col">' + esc(h) + "</th>").join("") + "</tr></thead><tbody>"
  + rows.map((r) => "<tr>" + r.map((c, i) => i ? "<td>" + esc(c) + "</td>" : '<th scope="row">' + esc(c) + "</th>").join("") + "</tr>").join("") + "</tbody></table>";

export const WATCH_ROWS = [["answered_as_listed", "answered as listed"], ["answered_other_key", "another key answered"], ["no_answer", "no usable answer"], ["not_dialed", "not contacted"]];

// One row per time step that holds a value. A step without one is counted in the caption, so a gap is not hidden.
export function validatorRows(body) {
  const pts = body && body.validators && Array.isArray(body.validators.points) ? body.validators.points : [];
  const seen = pts.filter((p) => num(p.named) !== null || num(p.active) !== null);
  return { steps: pts.length, empty: pts.length - seen.length, rows: seen.reverse().map((p) => num(p.named) !== null
    ? [clock(p.block_at), fmt(p.block), fmt(p.named), num(p.active) !== null ? clock(p.t) : "-", num(p.active) !== null ? fmt(p.active) : NONE]
    : ["-", NONE, NONE, clock(p.t), fmt(p.active)]) };
}
export function readingRows(body) {
  const b = body && body.reading && Array.isArray(body.reading.buckets) ? body.reading.buckets : [];
  return b.slice().reverse().map((p) => [clock(p.t), num(p.height) === null ? NONE : fmt(p.height), num(p.height) === null ? "-" : clock(p.height_at), ...["stable", "degraded", "unstable", "unknown"].map((k) => p.rounds ? fmt(p[k]) : "-"), p.rounds ? fmt(p.rounds) + " of " + fmt(p.expected) : p.expected ? "none of " + fmt(p.expected) : "-"]);
}
// Average seconds per block between neighbouring sampled blocks that rise, on the blocks' own times.
export function paceRows(body) {
  const pts = body && body.validators && Array.isArray(body.validators.points) ? body.validators.points.filter((p) => num(p.block) !== null && Number.isFinite(Date.parse(p.block_at))) : [], out = [];
  for (let i = 1; i < pts.length; i++) { const a = pts[i - 1], b = pts[i], ms = Date.parse(b.block_at) - Date.parse(a.block_at); if (b.block > a.block && ms > 0) out.push([clock(b.block_at), fmt(b.block), (ms / 1000 / (b.block - a.block)).toFixed(1)]); }
  return out.reverse();
}
export function orbitRows(h, o, ageMs) {
  const w = h.validator_watch && h.validator_watch.state === "observed" ? h.validator_watch : null;
  const rests = restsOn(o), kept = keptLine(h, ageMs), first = rests === null ? [] : [["This reading rests on", rests, clock(o.observed_at)]];
  return first.concat((Array.isArray(h.publicNodes) ? h.publicNodes : []).map((n) => ["Public seed " + n.name, n.ok ? (num(n.block) === null ? "" : "#" + fmt(n.block) + " · ") + (num(n.latencyMs) === null ? "answered" : fmt(n.latencyMs) + " ms") : "no answer", clock(h.observed_at)]))
    .concat(WATCH_ROWS.map(([k, label]) => { const v = w && num(w[k]) !== null ? w[k] + (k === "no_answer" ? num(w.answered_no_key) || 0 : 0) : null; return ["Direct watch: " + label, v === null ? NONE : fmt(v), v === null ? "-" : clock(w.round_at)]; }), kept ? [["Kept validators", kept, clock(h.validator_watch.kept_pool.read_at)]] : []);
}
// o: { onChain, nodes, observedAt, day, week, mainnet }. day and week are /series bodies, or null / { error }. One table per graph.
export function homeTables(o) {
  const day = o.day && !o.day.error ? o.day : null, week = o.week && !o.week.error ? o.week : null, note = (w) => '<p class="note">' + (w ? "No value recorded yet." : "The record could not be read.") + "</p>";
  const v = validatorRows(week), r = readingRows(day), hs = readingRows(week).filter((x) => x[1] !== NONE).map((x) => [x[2], x[1]]), p = paceRows(week), list = o.mainnet ? "the gateway's list" : "the list two seeds agreed on";
  const first = week && week.validators && week.validators.first_block, last = o.onChain && o.onChain.latest_block, g = week && week.chain && typeof week.chain.genesis === "string" ? week.chain.genesis.slice(0, 16) : null;
  return {
    val: v.rows.length ? table("The last value in each two-hour step of 7 days. " + fmt(v.empty) + " of " + fmt(v.steps) + " steps hold none. Block columns: blocks two seeds returned alike. List columns: " + list + ".", ["Block time", "Block", "Recorded in the block", "List read at", "Listed ACTIVE"], v.rows) : note(week),
    h: hs.length ? table("The last height in each two-hour step of 7 days that holds one.", ["Height read at", "Median height"], hs) : note(week),
    p: p.length ? table("Between sampled heights over 7 days.", ["Block time", "Block", "Seconds a block"], p) : '<p class="note">No two rising sampled heights are recorded for this network.</p>',
    age: g ? table("The configured genesis, and two blocks as public seeds returned them.", ["Milestone", "Block", "Time", "Reference"], [["Genesis", "#0", NONE, "prefix " + g], ["First block", "#1", first && first.height === 1 ? clock(first.at) : NONE, "hash not published"], ["Latest sampled", last && num(last.height) !== null ? "#" + fmt(last.height) : NONE, last && num(last.height) !== null ? clock(last.at) : NONE, "hash not published"]]) : '<p class="note">DNO keeps no block times on this network.</p>',
    s: r.length ? table("How DNO's readings in each half-hour step of 24 hours were worded.", ["Step starts", "Stable", "Degraded", "Unstable", "Unknown", "Readings made"], r.map((x) => [x[0], ...x.slice(3)])) : note(day),
    l: Array.isArray(o.nodes) && o.nodes.length ? table("Read " + clock(o.observedAt) + ".", ["Seed", "Reported height", "Answer time", "Configured operator"], o.nodes.map((n) => [n.name, n.ok && num(n.block) !== null ? "#" + fmt(n.block) : NONE, n.ok ? num(n.latencyMs) === null ? "answered" : fmt(n.latencyMs) + " ms" : "no answer", n.operator || "not reported"])) : note(false)
  };
}
