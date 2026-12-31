// home-lock.mjs — the words and counts of the homepage's locked first screen, one source: the agent's page for readers without
// JavaScript and the page's script (inlined, home-lock.test.mjs compares them) both use this file. No imports.
// Three populations stay three: validators a block records, validators the list calls ACTIVE, validators that answered DNO. Nothing
// here adds, subtracts or compares them. What was not read is said in words and is never 0; a completed read of 0 says so.

var lkNum = function(v) { return typeof v === "number" && Number.isFinite(v); };
var lkFmt = function(n) { return String(n).replace(/\B(?=(\d{3})+(?!\d))/g, ","); };
var lkMany = function(n, one) { return lkFmt(n) + " " + one + (n === 1 ? "" : "s"); };
var lkClock = function(iso) { var t = typeof iso === "string" ? Date.parse(iso) : NaN; return Number.isFinite(t) ? new Date(t).toISOString().slice(11, 19) + " UTC" : "time not reported"; };
var lkWhen = function(iso) { var t = typeof iso === "string" ? Date.parse(iso) : NaN; return Number.isFinite(t) ? new Date(t).toISOString().slice(0, 10) + " " + lkClock(iso) : "time not reported"; };
var lkListed = function(oc) { return oc && (oc.state === "agreed" || oc.state === "gateway_reported") && lkNum(oc.active) ? oc.active : null; };
var lkBlock = function(oc) { var b = oc && oc.latest_block; return b && lkNum(b.named) && lkNum(b.height) ? b : null; };
var lkNodes = function(nodes) { return Array.isArray(nodes) ? nodes.filter(function(n) { return !!n; }) : []; };
var lkOwn = function(n) { return n.ok === true && lkNum(n.block) && n.block > 0 && (n.height_source === undefined || n.height_source === "self"); };

// What the reading rests on, in the same words wherever the page says it: the strip, the sentence and the orbit's centre while
// validators stand in, the orbit's text and table, with and without JavaScript. o is /organism (or the same fields). null: it does not say.
var lkStood = function(o) { var w = o && o.witnesses; return !!w && (w.mode === "seed_and_validators" || w.mode === "validators_only"); };
export function restsOn(o) {
  var w = o && o.witnesses, s = w && w.public_seeds, n = s && s.own_height, k = w && w.validators && w.validators.counted;
  if (!w || !lkNum(n)) return null;
  if (lkStood(o)) return !lkNum(k) ? null : (w.mode === "validators_only" ? "" : lkMany(n, "seed") + " + ") + lkMany(k, "public validator");
  return w.mode === "seeds_only" ? lkMany(n, "seed") : w.mode === "insufficient" ? "no reading" : null;
}
export function restsLine(o) { var r = restsOn(o); return r === null ? "" : r === "no reading" ? "No reading this time." : "Rests on " + r + "."; }
// How many validators stand in this reading: a count, for as many equal marks on the rim. A mark has no name and no order.
export function standIns(o) { var v = lkStood(o) && o.witnesses.validators; return v && lkNum(v.counted) ? v.counted : 0; }
export function standInLine(o, mainnet) {
  var n = standIns(o);
  return !lkStood(o) ? "" : (n ? lkMany(n, "public validator") : "Validators") + " stood in for a missing seed in this reading. DNO does not check who runs them. XM33, who builds DNO, runs " + (mainnet ? "validators that can be among them." : "a validator that can be one of them.");
}
// The clocks of the validators read in a seed's place, each kept apart, as the oldest and the newest: never one validator's own.
export function poolLine(v) {
  var p = v && v.pool, span = function(t) { return !t ? "not reported" : t.oldest === t.newest ? lkWhen(t.newest) : lkWhen(t.oldest) + " to " + lkWhen(t.newest); };
  return p ? "Kept since: " + span(p.admitted_at) + ". Last named by a block two seeds returned: " + span(p.member_at) + ". Last answered as listed at the seeds' height: " + span(p.qualified_at) + "."
    : v && v.list_agreed_at ? "From the list two seeds agreed on at " + lkWhen(v.list_agreed_at) + "." : "";
}
export function standInDetail(o) {
  var v = lkStood(o) && o.witnesses.validators; if (!v) return "";
  return "Stand-ins in this reading: " + lkMany(v.read, "kept validator") + " read, " + lkFmt(v.counted) + " counted. Their heights were read in this round: " + lkWhen(o.observed_at) + ". " + poolLine(v);
}
// The kept validators as DNO asked them in a round without a usable list (/health validator_watch.kept_pool). They are not the list.
// Their time is read_at alone: neither the observation's nor the watch's time makes them current. ageMs as in listIsOld below.
// brief: for the orbit in words, whose caption beside it holds the whole line.
export function keptLine(h, ageMs, brief) {
  var p = h && h.validator_watch && h.validator_watch.kept_pool; if (!p) return "";
  var old = p.state === "stale" || lkNum(ageMs) && ageMs + Date.parse(h.observed_at) - Date.parse(p.read_at) > 300000;
  return "No validator list can be used right now. " + (p.state === "read_fault" ? "What the kept validators answered is not known." : old ? "What DNO last read of the validators it keeps, " + lkWhen(p.read_at) + ", is no longer current."
    : p.state === "empty" ? "DNO keeps no validator to ask." : p.state !== "observed" ? "What the kept validators answered is not known." : "DNO asked the " + lkMany(p.kept, "validator") + " it keeps: " + lkFmt(p.answered_as_listed) + " answered as listed, " + lkClock(p.read_at) + "." + (brief ? "" : " They are not the list, and their answers renew nothing."));
}
// Why the values of /health are not current, or "". ageMs: how old its public observation is now. The validator list and the watch round
// have times of their own, read against the server's observation time and never against a device's clock.
export function listIsOld(h, ageMs) {
  var at = h ? Date.parse(h.observed_at) : NaN, oc = h && h.on_chain_validators, w = h && h.validator_watch, older = function(iso) { return ageMs + at - Date.parse(iso) > 300000; };
  return lkNum(ageMs) && (!!oc && (oc.state === "agreed" || oc.state === "gateway_reported") && older(oc.observed_at) || !!w && w.state === "observed" && older(w.round_at));
}
export function oldNote(h, ageMs) {
  return !lkNum(ageMs) ? "Its age is not known." : ageMs > 300000 || h.data_quality_reason === "stale" ? "It is no longer current." : listIsOld(h, ageMs) ? "Its validator list is old." : "";
}
// The orbit in words, for a reader who does not see it: what the drawing and its table hold, each with its own clock. note: why the
// values are not current, when they are not. It holds no age, so it changes only when a value does.
export function orbitText(o, h, note, ageMs) {
  var d = o && o.agreement_detail, all = lkNodes(h && h.publicNodes), r = restsOn(o), w = h && h.validator_watch, seen = w && w.state === "observed" && lkNum(w.watched), out = note ? ["Snapshot. " + note] : [];
  out.push(d && lkNum(d.median_block) ? "Sampled height " + lkFmt(d.median_block) + ", observed " + lkWhen(o.observed_at) + "." : o ? "No height in this observation." : "The reading was not read.");
  if (r && r !== "no reading") out.push("It rests on " + r + ".");
  var ok = all.filter(function(n) { return n.ok === true; }).length;
  out.push(all.length ? "Public seeds, " + lkWhen(h.observed_at) + ": " + ok + " of " + all.length + " answered" + (ok ? ", " + all.filter(lkOwn).length + " with own height." : ".") : "The public seeds were not read.");
  out.push(!seen ? keptLine(h, ageMs, true) || "Validator watch not read. That is not zero." : w.watched === 0 ? "The list held no validator to watch: an observed zero, " + lkClock(w.round_at) + "."
    : "Validator watch, " + lkClock(w.round_at) + ": " + lkFmt(w.watched) + " listed, " + lkFmt(w.answered_as_listed) + " answered as listed, " + lkFmt(w.answered_other_key) + " with another key, " + lkFmt(w.no_answer + (w.answered_no_key || 0)) + " without a usable answer, " + lkFmt(w.not_dialed) + " not contacted.");
  return out.join(" ");
}

// The sentence over the figure. mainnet: whether this page is about mainnet, where a block records its validators. o: the reading.
export function heroSentence(oc, mainnet, o) {
  var n = lkListed(oc), b = lkBlock(oc);
  var list = n === null ? (mainnet ? "The gateway's list was not read." : "No agreed validator list was read.") : (oc.state === "gateway_reported" ? "The gateway lists " : "Two public seeds list ") + lkFmt(n) + " ACTIVE.";
  return list + (!mainnet ? "" : b ? " Block " + lkFmt(b.height) + " records " + lkMany(b.named, "validator") + "." : " No recent block was read.") + (standIns(o) ? " This reading rests on " + restsOn(o) + "." : "");
}
export function heroFigure(oc, mainnet) {
  var n = lkListed(oc), b = lkBlock(oc);
  if (mainnet) return !b ? { value: "Not read", read: false, label: "No recent block was read, so there is no count. Not read is not zero." }
    : { value: lkFmt(b.named), read: true, label: "validators recorded in sampled block #" + lkFmt(b.height) + " (separate from gateway ACTIVE and direct-watch outcomes)" + (b.named === 0 ? ". Observed zero: the block was read." : "") };
  return n === null ? { value: "Not read", read: false, label: "No agreed list was read, so there is no count. Not read is not zero." }
    : { value: lkFmt(n), read: true, label: "validators listed ACTIVE by two public seeds (separate from direct-watch outcomes)" + (n === 0 ? ". Observed zero: the list was read." : "") };
}
// The centre of the orbit: the reading's median height, what it rests on, and its clock, all three from one observation: o is /organism
// (or the same fields). The seeds /health counts have a clock of their own and are never counted here; what o does not say is said so.
export function orbitCenter(o) {
  var d = o && o.agreement_detail, w = o && o.witnesses, s = w && w.public_seeds, own = s && s.own_height, all = s && s.configured, known = !!w && w.mode === "seeds_only" && lkNum(own) && lkNum(all);
  if (!d || !lkNum(d.median_block)) return { value: "Not read", sub: o ? "NO READING" : "NOT READ", tone: "none", clock: o ? lkWhen(o.observed_at) : "" };
  var alike = lkNum(d.aligned_nodes) && lkNum(d.total_nodes);
  var sub = !alike ? "AGREEMENT NOT REPORTED" : known ? own < all ? own + " / " + all + " SEEDS GAVE A HEIGHT" : d.aligned_nodes + " / " + d.total_nodes + " SEEDS ALIGNED" : lkStood(o) ? (restsOn(o) || "stand-ins, count not reported").toUpperCase() : w && w.mode === "insufficient" ? "NO READING" : "SOURCE BASIS NOT REPORTED";
  return { value: lkFmt(d.median_block), sub: sub, tone: alike && known && own >= all && d.aligned_nodes === d.total_nodes ? "ok" : "warn", clock: lkWhen(o.observed_at) };
}
// The four counts, each from its own source with its own clock. hosts: { seed name: hostname } from the configuration. orgs: true when
// the configured operator label is the source of the organization count. Hostnames and organizations are counted over one population:
// the configured public seeds that gave their own height in this observation. None gave one: an observed zero. No observation, or a
// seed of that population without a label: not known, never a smaller number. A label is never derived from a name, key or address.
export function honestCounts(o, h, hosts, orgs) {
  var none = { value: "Not read", state: "notread" }, cell = function(n, clock) { return { value: lkFmt(n), state: n === 0 ? "zero" : "", clock: clock }; };
  var oc = h && h.on_chain_validators, n = lkListed(oc), w = h && h.validator_watch, nodes = lkNodes(h && h.publicNodes), ok = nodes.filter(lkOwn);
  var seen = w && w.state === "observed" && lkNum(w.at_seed_height) ? w.at_seed_height : null, names = {}, who = {}, known = true;
  var bare = false;
  ok.forEach(function(x) { if (hosts && hosts[x.name]) names[hosts[x.name]] = 1; else known = false; if (typeof x.operator === "string" && x.operator && x.operator !== "Unknown") who[x.operator] = 1; else bare = true; });
  var at = "Clock: observed_at · " + lkClock(h && h.observed_at || o && o.observed_at), of = ok.length + " of " + lkMany(nodes.length, "seed");
  return {
    gw: n === null ? Object.assign({ clock: "Clock: list not read" }, none) : cell(n, "Clock: list read · " + lkClock(oc.observed_at)),
    watch: seen === null ? Object.assign({ clock: "Clock: watch not read" }, none) : cell(seen, "Clock: watch round · " + lkClock(w.round_at)),
    hosts: !nodes.length || !known ? Object.assign({ clock: "Clock: seeds not read" }, none) : cell(Object.keys(names).length, at),
    orgs: !nodes.length ? { value: "Unknown", state: "unknown", clock: "Clock: seeds not read" } : !orgs ? { value: "Unknown", state: "unknown", clock: "Clock: no source configured for this count" }
      : bare ? { value: "Unknown", state: "unknown", clock: at + " · a seed that answered has no configured label" } : cell(Object.keys(who).length, at + " · " + of)
  };
}
// The public answer an agent reads, in the page's own current values, as [class, text] pieces.
export function exampleParts(o) {
  if (!o) return [["", "No reading yet. GET /organism"]];
  var d = o.agreement_detail || {}, out = [["", "{\n"]], put = function(pad, k, v, last) {
    out.push(["", pad], ["k", JSON.stringify(k)], ["", ": "], [typeof v === "string" ? "s" : "n", JSON.stringify(v === undefined ? null : v)], ["", (last ? "" : ",") + "\n"]); };
  ["api_version", "context", "status", "status_reason", "observed_at", "staleness_seconds", "active_public_conditions"].forEach(function(k) { put("  ", k, o[k]); });
  out.push(["", "  "], ["k", '"agreement_detail"'], ["", ": {\n"]);
  ["aligned_nodes", "total_nodes", "median_block", "block_spread"].forEach(function(k, i) { put("    ", k, d[k], i === 3); });
  out.push(["", "  }\n}"]);
  return out;
}
