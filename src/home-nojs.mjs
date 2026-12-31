// home-nojs.mjs — the locked homepage for a reader without JavaScript: its first screen, its counts and every graph's table, filled
// from the same /organism, /health and /series values the page's script draws, as they stood when the page was served. Words and
// counts come from home-lock.mjs, table rows from graph-tables.mjs. What was not read is said in words, never as 0.
// Runtime tests: bun src/home-lock.test.mjs
import { heroSentence, heroFigure, honestCounts, exampleParts, restsLine, standIns, standInDetail, orbitText, oldNote } from "./home-lock.mjs";
import { homeTables, orbitRows, esc } from "./graph-tables.mjs";

// The first element that carries this id gets this content. The page's own markup is the only input: ids there are unique.
export function fill(html, id, inner) {
  const at = html.indexOf('id="' + id + '"'); if (at < 0) return html;
  const tag = /^<([a-z0-9]+)/i.exec(html.slice(html.lastIndexOf("<", at)))[1], from = html.indexOf(">", at) + 1, to = html.indexOf("</" + tag + ">", from);
  return html.slice(0, from) + inner + html.slice(to);
}
// d: { organism, health, hosts, orgs, mainnet, day, week }. health holds on_chain_validators, validator_watch, publicNodes, observed_at.
export function homeNoJs(html, d) {
  const o = d.organism, h = d.health, oc = h.on_chain_validators, f = heroFigure(oc, d.mainnet), c = honestCounts(o, h, d.hosts, d.orgs), n = o.active_public_conditions, w = h.validator_watch, age = o.observed_at && Number.isFinite(o.staleness_seconds) ? o.staleness_seconds * 1000 : null;
  const put = (id, text) => { html = fill(html, id, esc(text)); };
  put("hero-sentence", heroSentence(oc, d.mainnet, o)); put("hero-big-num", f.value); put("hero-big-lbl", f.label);
  put("hero-reason", typeof o.status_reason === "string" && o.status_reason ? o.status_reason : "Not reported.");
  put("hero-rests", restsLine(o)); put("map-alt", orbitText(o, h, o.observed_at ? oldNote({ ...h, data_quality_reason: o.data_quality_reason }, age) : "", age));
  if (standIns(o)) {
    put("ho-cnt-stand", String(standIns(o))); put("branch-standins", standInDetail(o));   // the operator disclosure beside them is the agent's own fill
    for (const id of ["ho-stand", "branch-standins"]) html = html.replace('id="' + id + '" hidden', 'id="' + id + '"');
  }
  if (Number.isInteger(n) && n > 0) html = html.replace('id="no-conditions"', 'id="no-conditions" hidden'); else put("no-conditions", n === 0 ? "No active public condition records in this reading." : "Not reported.");
  put("sp-open", Number.isInteger(n) ? String(n) : "Not read");
  for (const k of Object.keys(c)) { html = fill(html, "hc-" + k, esc(c[k].value) + (c[k].state === "zero" ? ' <span class="k-count-state-tag k-tag-zero">Observed zero</span>' : c[k].state === "notread" ? ' <span class="k-count-state-tag k-tag-nr">Not zero</span>' : "")); put("hc-" + k + "-clock", c[k].clock); }
  put("ds-hosts", c.hosts.value); put("ds-orgs", c.orgs.value);
  const seen = w && w.state === "observed"; [["self", "answered_as_listed"], ["other", "answered_other_key"], ["silent", "no_answer"], ["none", "not_dialed"]].forEach(([k, key]) => put("ho-cnt-" + k, seen && Number.isInteger(w[key]) ? String(w[key] + (k === "silent" ? w.answered_no_key || 0 : 0)) : "not read"));
  html = fill(html, "tb-orbit", orbitRows(h, o, age).map((r) => "<tr><td>" + esc(r[0]) + '</td><td class="k-mono">' + esc(r[1]) + '</td><td class="k-mono">' + esc(r[2]) + "</td></tr>").join(""));
  html = fill(html, "ex-organism", exampleParts(o).map(([k, t]) => k ? '<span class="k-' + k + '">' + esc(t) + "</span>" : esc(t)).join(""));
  const t = homeTables({ ...d, onChain: oc, nodes: h.publicNodes, observedAt: h.observed_at });
  for (const k of Object.keys(t)) html = html.replace("<!--dno:table-" + k + "-->", () => t[k]);
  return html;
}
