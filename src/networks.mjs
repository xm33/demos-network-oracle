// networks.mjs — which Demos network DNO reads, chosen by one setting: DNO_NETWORK.
//
//   demos-testnet (default)  the seeds in agent.mjs, read with GET /info, as before.
//   demos-mainnet            the seeds below. A mainnet node answers 403 to a direct GET /info, getValidators and
//                            getNetworkParameters (node repository, src/libs/network/gateway/gatewayPolicy.ts at b9cf2136),
//                            so DNO reads what is open to everyone instead: open-reads.mjs.
// Any other label stops the start.
//
// Each network keeps its own store: on mainnet everything DNO writes goes to a folder of its own under LOG_DIR. Two chains
// never share a height history, a first-agreed record, a catalog or a list of candidates, and going back finds the old
// store as it was. The folder carries the start of the genesis hash: a relaunched chain gets a new one.
// Runtime tests: bun src/networks.test.mjs

import { join } from "node:path";
import { seriesNetwork } from "./public-series.mjs";

const seed = (host, identity) => Object.freeze({ url: "http://" + host + ":54550", identity: identity, source_type: "public", trust_tier: "verified", operator: "Kynesys", joined_at: "2026-12-29" });
export const MAINNET = Object.freeze({
  label: "demos-mainnet",
  open: true,
  chainId: 8587492,
  genesisHash: "596c9acd862a88b9655358ceb3f08ee475a71c7456cbc539e2c6d723c4d3a727",
  // The validator list is served to the public by the Demos team's gateway only. One source: open-reads.mjs says how it is checked.
  listUrl: "https://omnipoint.demos.network/rpc",
  // Identities, chain id and genesis hash as these three nodes gave them on 2026-12-29, 08:14 UTC.
  seeds: Object.freeze({
    "mainnet-node2": seed("node2.demos.sh", "0x546e328193d550d5fa70c16a1a261e67bc8a45305f68a8f77ce578d2ea03a701"),
    "mainnet-node3": seed("node3.demos.sh", "0x2294f976c596c081134bfcfb88b163104f92c0d03c24725f2d1d2f8c71a8243f"),
    "mainnet-node4": seed("node4.demos.sh", "0xb2b4f3d83e6b90a01796efd55ffb2e094d2a847656ad80fef552ed7f994b81a3")
  })
});

export function networkProfile(value) {
  var label = seriesNetwork(value);
  return label === MAINNET.label ? MAINNET : Object.freeze({ label: label, open: false, seeds: null });
}
// What a public body is about: the network, and the chain where its genesis is pinned. Every feed the homepage reads carries it,
// the ETags hold it, and the page draws nothing from a body that carries another one or none (D1 of the r4 review).
export function networkContext(profile) { return profile.open ? profile.label + ":" + profile.chainId + ":" + profile.genesisHash.slice(0, 16) : profile.label; }

// The pattern of a configured seed's public key: 64 digits, 8 by 8, in five shades. It is drawn here, once, so the page holds
// shapes and no key: 16 digits share 5 shades, so the key cannot be read back. Decoration; whether a seed gave its key is /health's.
const SHADES = ["#1B2330", "#2F3E54", "#56657C", "#34D399", "#22D3EE"];
export function seedPattern(name, identity) {
  const cells = SHADES.map(() => "");
  [...identity.slice(2)].forEach((c, i) => { const v = parseInt(c, 16); cells[v < 3 ? 0 : v < 6 ? 1 : v < 10 ? 2 : v < 13 ? 3 : 4] += "M" + (1 + i % 8 * 6) + " " + (1 + (i >> 3) * 6) + "h5v5h-5z"; });
  return '<svg class="keypat" data-seed-pattern="' + name + '" viewBox="0 0 50 50" aria-hidden="true" focusable="false">' + cells.map((d, i) => d ? '<path fill="' + SHADES[i] + '" d="' + d + '"/>' : "").join("") + "</svg>";
}
export function networkLogDir(base, profile) { return profile.open ? join(base, profile.label + "-" + profile.genesisHash.slice(0, 8)) : base; }

// ---- words ----------------------------------------------------------------------------------------------------------
// The pages are written for the testnet. On mainnet the same files are served with these replacements; the files
// themselves do not change. networks.test.mjs fails when a sentence below is no longer in its page.
const NAMES = [
  [/runs a validator on the public (?:Demos )?testnet/g, "runs validators on Demos mainnet"],
  [/runs a validator on testnet/g, "runs validators on mainnet"],
  [/that validator has no special place/g, "those validators have no special place"],
  [/In the public reading it counts like any other validator, and only if it publishes an address on chain/g, "In the public reading they count like any other validators, and only if they publish an address on chain"],
  [/One of them is a validator on the public testnet: it can enter/g, "Some of them are validators on Demos mainnet: they can enter"],
  [/public Demos testnet nodes/g, "public Demos mainnet nodes"],
  [/>Demos public testnet</g, ">Demos mainnet<"],
  [/ Demos testnet<\/span>/g, " Demos mainnet</span>"],
  [/young testnet/g, "young network"],
  [/from the public testnet and never/g, "from the one DNO reads and never"],
  [/the public Demos testnet|the Demos public testnet|the Demos blockchain testnet|the Demos testnet/g, "Demos mainnet"],
  [/those validators have no special place: it counts like any other validator, and only if it publishes an address on chain and answers there/g, "those validators have no special place: they count like any other validators, and only if they publish an address on chain and answer there"],
  [/which validator it is\./g, "which validators they are."],
  [/; it is a candidate under the same rule as every other, and only if it publishes an address on chain/g, "; they are candidates under the same rule as every other, and only if they publish an address on chain"],
  [/That validator is not fleet data in the public reading and has no place of its own in it: it can stand in/g, "Those validators are not fleet data in the public reading and have no place of their own in it: they can stand in"],
  [/On a testnet where/g, "On a network where"],
  [/public-testnet/g, "mainnet"],
  [/Reference tables: the fixnet probe and peer-listed identities\. They enter/g, "Reference table: the peer-listed identities. They enter"]
];
// "Three URLs. Three hostnames. One organization.": counted from the same seeds the agent dials.
const COUNT = ["No", "One", "Two", "Three", "Four", "Five", "Six", "Seven", "Eight", "Nine"], seedList = Object.values(MAINNET.seeds), several = (n, one) => COUNT[n] + " " + one + (n === 1 ? "" : "s");
const SEED_HEADING = several(new Set(seedList.map((s) => s.url)).size, "URL") + ". " + several(new Set(seedList.map((s) => new URL(s.url).hostname)).size, "hostname") + ". " + several(new Set(seedList.map((s) => s.operator)).size, "organization") + ".";
export const HOMEPAGE_MAINNET = [
  ["Three URLs. Two hostnames. One organization.", SEED_HEADING],
  ["Demos Testnet · Watch-Only Public Reading", "Demos Beta Mainnet · Watch-Only Public Reading"],
  ["<span>Demos testnet · 3 public seeds</span>", "<span>chainId " + MAINNET.chainId + " · genesis " + MAINNET.genesisHash.slice(0, 8) + "… · 3 public seeds</span>"],
  ["{&quot;kyne-node2&quot;:&quot;node2.demos.sh&quot;,&quot;kyne-node3&quot;:&quot;node3.demos.sh&quot;,&quot;kyne-node3b&quot;:&quot;node3.demos.sh&quot;}", JSON.stringify(Object.fromEntries(Object.entries(MAINNET.seeds).map(([n, s]) => [n, new URL(s.url).hostname]))).replace(/"/g, "&quot;")],
  ["<p class=\"k-meta-k\">Witness rule</p>", "<p class=\"k-meta-k\">Mainnet witness rule</p>"],
  ["In force on the testnet", "In force on mainnet"],
  ["A · Validator list", "A · Gateway list"],
  ["Validators listed as ACTIVE by two public seeds alike.", "Validators listed as ACTIVE by the configured gateway."],
  ["The validator list is read from the public seeds. All three", "The validator list still has one source (the team's gateway). All three"],
  ["DNO dials 3 configured public seed endpoints and reads their validator list.", "DNO dials 3 configured public seed endpoints and reads 1 gateway validator list."],
  ["<span class=\"k-lbl\">public seeds</span>", "<span class=\"k-lbl\">public seeds · 1 gateway list</span>"],
  ["<div id=\"seed-patterns\" hidden></div>", "<div id=\"seed-patterns\" hidden>" + Object.entries(MAINNET.seeds).map(([n, s]) => seedPattern(n, s.identity)).join("") + "</div>"],
  ["data-context=\"demos-testnet\"", "data-context=\"" + networkContext(MAINNET) + "\""],
  ["data-network=\"demos-testnet\"", "data-network=\"demos-mainnet\""],
  ["First counted on an agreed getValidators list.", "First counted on a list that fitted a recent block."],
  ["Public /info URLs of one organization; one is a second port on another's hostname. Their own heights decide while two of them give one.", "Three public nodes of one organization. Their own heights decide while two of them give one."],
  ["ACTIVE rows of the getValidators list, only when two public seeds return the same list.", "ACTIVE rows of the list the Demos team's gateway serves, only while it fits a recent block."],
  ["The on-chain validators table as the public seeds list it, and what", "The on-chain validators table as the Demos team's public gateway lists it, checked against a recent block, and what"],
  ["Rows with status ACTIVE, when at least two public seeds return the same list.", "Rows with status ACTIVE on the gateway's list, while every validator a recent block records is on it."],
  ["<span>/info</span><span data-v10=\"heights\">own heights</span>", "<span>peerlist</span><span data-v10=\"heights\">own heights</span>"],
  ["<span>getValidators</span><span>2 seeds agree</span><span>dial /info</span>", "<span>gateway list</span><span>checked by a block</span><span>ask each node</span>"],
  ["on-chain validators, listed by the seeds and dialed", "on-chain validators, listed by the team's gateway and dialed"],
  ["DNO counts validator statuses as the public seeds list them;", "DNO counts validator statuses as the team's gateway lists them;"],
  ["DNO counts the rows of the list two public seeds return alike.", "DNO counts the rows of the list the team's gateway returns, while a recent block fits it."],
  ["Every 20 s DNO reads /info from three public Kynesys seeds, in parallel.", "Every 20 s DNO asks three public Kynesys nodes for their key, their chain and their peerlist, in parallel."],
  ["DNO sends two read-only calls to the three public seeds: getValidators, the on-chain validators table, and getNetworkParameters. A count is published only when at least two seeds return the same answer.", "DNO asks the Demos team\\'s public gateway for the validator list, because mainnet nodes do not give it directly. That is one source. A count is published only while two public seeds return the same recent block and every validator it records is on that list."],
  ["GET /info once at the address each ACTIVE validator published on chain", "each ACTIVE validator once, for its key and height, at the address it published on chain"],
  ["at least two public seeds returned the same validator list", "the team's gateway returned a validator list that fits a recent block"],
  ["`${v.seeds_agreed} of ${v.seeds_configured} public seeds`", "'the team\\'s gateway, one source'"],
  ["Validators that answered as their listed key at the seeds' height, kept as candidates for 24 hours and renewed only in rounds where the seeds agree.", "Validators that a recent block of two seeds names, and that answered as their listed key at the seeds' height. Kept for 24 hours after each of the two, and renewed only while the gateway's list fits such a block."],
  ["When fewer do, DNO reads up to 8 validators it keeps as candidates: each answered as listed, at the seeds\\' height, within the last 24 hours. Beside one seed, a validator within 25 blocks of it counts with it. With no seed, a reading needs at least two validators, more than half of those that gave a height, within 25 blocks of their median, and confidence is uncertain.", "When fewer do, DNO reads up to 8 validators it keeps: each was named by a recent block two seeds returned, and answered as listed at the seeds\\' height, both within the last 24 hours. Beside one seed, a validator within 25 blocks of it counts with it. With no seed, a reading needs at least two validators, more than half of those that gave a height, within 25 blocks of their median, and confidence is uncertain."],
  ["<p class=\"meta\">GET /organism, GET /health</p><h2 id=\"fields-title\">", "<p class=\"meta\">GET /organism, GET /health · chainId " + MAINNET.chainId + " · genesis " + MAINNET.genesisHash.slice(0, 8) + "…</p><h2 id=\"fields-title\">"],
  // Read on the testnet only: DNO is a public observer on mainnet and dials neither the cross-check RPCs nor the fixnet nodes.
  ["Public Demos RPC endpoints DNO also dials, once per fleet cycle, to record whether each answered and how fast. Their answers do not enter status or /organism.", "DNO does not dial these RPCs while it reads mainnet: they belong to the test network. It makes no DAHR request then either."],
  ["Their reachability and probe latency are published under neutral names on /federate. What else DNO does with them is under API.", "So /federate holds only the version of DNO."],
  ["facts = [['enters status', 'no'], ['in /organism', 'no'], ['published on', '/federate'], ['addresses published', 'no']];", "facts = [['read on mainnet', 'no'], ['enters status', 'no'], ['in /organism', 'no']];"],
  ["DNO reads the peerlists of its operator\\'s own fixnet nodes, and of an anchor node when one is configured, and probes the peers they list, only when the advertised address is a public http origin. The probe connects to the address it checked, does not follow redirects and reads at most 2 MB.", "DNO does not read fixnet nodes while it reads mainnet: they are a different network."],
  ["The result is a separate table on /reference, where each row says whether DNO\\'s probe answered, or that the row was not probed. It is a", "So /reference has no fixnet table and holds the peer-listed identities only. A fixnet is a"],
  ["[['enters status', 'no'], ['shown on', '/reference'], ['rows not dialed', 'say \"not probed\"']]", "[['read on mainnet', 'no'], ['enters status', 'no']]"],
  ["<span class=\"path-live\">not in /organism</span>", "<span class=\"path-live\">not read on mainnet</span>"],
  ["<span class=\"path-live\">a separate network</span>", "<span class=\"path-live\">not read on mainnet</span>"],
  ["<span>The five kinds of input DNO reads</span>", "<span>The five kinds of input, three of them read on mainnet</span>"],
  ["The five: the public seeds, which enter status; cross-check RPCs; the fixnet probe; peer-listed", "The five: the public seeds, which enter status; cross-check RPCs and the fixnet probe, both not read on mainnet; peer-listed"],
  ["<span>The fixnet probe and the peer-listed identities, in two tables.</span>", "<span>The peer-listed identities, in one table.</span>"]
];
// The testnet's three seeds are named in two sentences of the method pages; on mainnet these are the seeds.
export const METHOD_MAINNET = [
  ["value is <code>demos-testnet</code>", "value is <code>" + networkContext(MAINNET) + "</code>"],
  ["\"context\": \"demos-testnet\"", "\"context\": \"" + networkContext(MAINNET) + "\""],
  ["kyne-node3 and kyne-node3b are two ports on one host (see <a href=\"/sources\">Sources</a>). When those two are the seeds that answer, a reading of the seeds alone rests on that one host, and no validator is read in that round.", "mainnet-node2, mainnet-node3 and mainnet-node4 are three host names of one organization, Kynesys (see <a href=\"/sources\">Sources</a>). While two of them give their own height, a reading rests on that one organization, and no validator is read in that round."],
  ["<b>Two of the three seeds share a host.</b>", "<b>One organization runs all three seeds.</b>"],
  ["kyne-node2, kyne-node3, kyne-node3b. One operator: node3b is a second port on the same host as node3, not a fourth org, and a second hostname that points at node3 is an alias, not a fourth seed.", "mainnet-node2, mainnet-node3, mainnet-node4. One operator runs all three."],
  // "Repeat the Method" on /agent: the testnet's addresses and calls do not answer for mainnet.
  ["A seed's <code>/info</code> lists its peers; the entry whose <code>identity</code> is the seed's own carries", "A seed gives its own key at <code>/publickey</code>, and its peers in answer to <code>getPeerlist</code>; the entry whose <code>identity</code> is the seed's own carries"],
  ["S=http://node2.demos.sh:53550\ncurl -sS --max-time 5 \"$S/info\" | jq -r '.identity as $me | .peerlist[] | select(.identity==$me) | \"\\(.sync.block) \\(.sync.block_hash)\"'", "S=http://node2.demos.sh:54550\nME=$(curl -sS --max-time 5 \"$S/publickey\" | jq -r .)\ncurl -sS --max-time 5 -X POST -H 'Content-Type: application/json' \\\n  -d '{\"method\":\"nodeCall\",\"params\":[{\"type\":\"nodeCall\",\"message\":\"getPeerlist\",\"sender\":null,\"receiver\":null,\"timestamp\":null,\"data\":{},\"extra\":\"\"}]}' \\\n  \"$S/\" | jq -r --arg me \"$ME\" 'def k: ascii_downcase | ltrimstr(\"0x\"); .response[] | select((.identity|k)==($me|k)) | \"\\(.sync.block) \\(.sync.block_hash)\"'"],
  ["<code>http://node3.demos.sh:53550</code>", "<code>http://node3.demos.sh:54550</code>"],
  ["<code>getGenesisDataHash</code> returns a fingerprint of the normalized genesis data (connection URLs stripped, keys sorted) — the value Demos nodes use to decide whom to peer with. Two seeds on one network return the same value. <code>getNetworkInfo</code> returns <code>chainId</code> and <code>forkScheduleDigest</code>.", "<code>getChainIdentity</code> returns <code>chainId</code>, <code>genesisHash</code> (the hash of the first block) and <code>genesisDataHash</code>. Two seeds on one network return the same values. DNO counts a seed only while the first two are the ones it expects."],
  ["for M in getGenesisDataHash getNetworkInfo; do", "for M in getChainIdentity; do"]
];
export const MAINNET_NOTE = '<aside class="network-note" style="margin:24px 0;padding:18px 20px;border:1px solid currentColor;border-radius:12px"><p><b>DNO now reads Demos mainnet, and some reads differ from the text on this page.</b></p>'
  + '<p>Mainnet nodes do not answer <code>/info</code>, <code>getValidators</code> or <code>getNetworkParameters</code> when asked directly.</p>'
  + '<ul><li><b>Seeds.</b> DNO asks each node for its key (<code>/publickey</code>), its chain (<code>getChainIdentity</code>) and its peerlist (<code>getPeerlist</code>). Its height and block hash are its own peerlist entry, as before. A node on another chain is not counted.</li>'
  + '<li><b>Validator list.</b> It comes from one source, the Demos team\'s public gateway. DNO shows a count only while two seeds return the same recent block and every validator that block records is on the list. That does not show that the list is complete, so DNO calls it reported by the gateway, never agreed, and keeps no first-agreed time from it.</li>'
  + '<li><b>Stand-ins.</b> The rule for a missing seed is the one on this page. Who can be read in its place is decided more strictly here, because the list has one source: a validator is kept only when, in one round of DNO\'s reads, two seeds gave their own height, a recent block that two seeds returned names it, and it answered as listed at the seeds\' height. A height from an earlier round does not count toward this. Being on the gateway\'s list is not enough. Each of the two lasts 24 hours, and only a new block or a new answer in a round with two seeds and the gateway renews it. After 24 hours without them, or on a new server, there is nobody to read and the reading is <code>unknown</code>. DNO does not check who runs a stand-in; several can have one operator. Whether sources at one height gave one block hash is in <code>fallback_block_identity</code> on <code>/health</code>, and enters no status.</li>'
  + '<li><b>Validators recorded in a block.</b> Each block records a list of validators, as its committee held it when the block was made. DNO reads how many from two seeds, also in old blocks. It is not a count of who is online.</li></ul>'
  + '<p>A node\'s software version is not public on mainnet, so DNO shows none.</p>'
  + '<p><b>Not read here:</b> the cross-check RPCs and the fixnet nodes belong to the test network. While DNO reads mainnet it dials neither and makes no DAHR request. <code>/reference</code> then holds only the peer-listed identities, and <code>/federate</code> only the version of DNO.</p></aside>';

export function networkText(text, profile) {
  if (!profile.open) return text;
  return NAMES.reduce(function(s, r) { return s.replace(r[0], r[1]); }, String(text));
}
// file: the page's file name. The homepage gets its sentences replaced; a page that describes the method gets the note under its title.
export function networkPage(html, file, profile) {
  if (!profile.open) return html;
  var s = networkText(html, profile);
  if (file === "homepage.html" || file === "reading.html") HOMEPAGE_MAINNET.forEach(function(r) { s = s.split(r[0]).join(r[1]); });
  METHOD_MAINNET.forEach(function(r) { s = s.split(r[0]).join(r[1]); });
  if (/^(methodology|sources|agent-guide|about-demos)\.html$/.test(file)) s = s.replace(/<\/h1>/, "</h1>" + MAINNET_NOTE);
  return s;
}

// The API page is written for the testnet. On mainnet these sentences say what is served there; networks.test.mjs fails when
// one is no longer on the page.
export const DOCS_MAINNET = [
  ["the on-chain validators table as the public seeds list it: counts by status and minValidatorStake, each only when at least two seeds return the same answer, and how many ACTIVE keys DNO first counted in the last 24 h, 7 days and 30 days", "the on-chain validators table as the Demos team\'s public gateway lists it: state gateway_reported, one source, shown only while every validator a recent block records is on it; minValidatorStake and the first-counted fields are null; latest_block is the block that was compared, with the number of validators it records"],
  ["on_chain says where that key stands on the agreed validators list (ACTIVE, UNSTAKING, other or not_listed), only while two seeds return the same list, read in the last 300 s.", "on_chain says where that key stands on the list the Demos team\'s gateway reports (ACTIVE, UNSTAKING, other or not_listed), only while a recent block fits that list, read in the last 300 s."],
  ["The fixnet probe and the peer-listed identities, in two tables.", "The peer-listed identities, in one table."],
  ["Prometheus text, not JSON: the oracle version, plus cross-check RPC reachability and probe latency observed from this vantage, under neutral names.", "Prometheus text, not JSON: the oracle version only. DNO does not dial the cross-check RPCs while it reads mainnet."],
  ["attestation (DAHR attempted on the cross-check RPCs, not on the seeds whose answers enter status: available, last_count, last_ok_at)", "attestation (available, last_count, last_ok_at: DNO makes no DAHR request while it reads mainnet)"]
];
export const SCHEMA_NOTE_MAINNET = "This server reads Demos mainnet. Seeds are asked for /publickey, getChainIdentity and getPeerlist, not /info; where a description says /info, read that. The validator list has one source, the Demos team's gateway, so witnesses.validators.list_agreed_at is null and witnesses.validators.pool holds the clocks of the validators read in a seed's place: who is kept is decided by a block two seeds returned and by the validator's own answer, never by the gateway alone.";
export function docsText(html, profile) {
  if (!profile.open) return html;
  return DOCS_MAINNET.reduce(function(s, r) { return s.split(r[0]).join(r[1]); }, networkText(html, profile));
}
// The published contract, with what differs on the chosen network said at its top. The testnet's file goes out byte for byte.
export function schemaText(text, profile) {
  if (!profile.open) return text;
  var s = JSON.parse(text);
  return JSON.stringify(Object.assign({}, s, { "x-network": { context: networkContext(profile), note: SCHEMA_NOTE_MAINNET } }), null, 2);
}
