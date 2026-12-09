// Executable offline harness. Extracts only named functions; never imports the agent.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";
import { paidDahrEnabled, paidDahrAvailable, paidDahrEtag, balanceUsesOs, readWalletBalance } from "./wallet-policy.mjs";

import { ADDRESS, account, runBalanceChecks } from "../tools/wallet-test-harness.mjs";

const SRC = readFileSync(join(dirname(fileURLToPath(import.meta.url)), "agent.mjs"), "utf8");
const AsyncFunction = Object.getPrototypeOf(async function () {}).constructor;
let passed = 0, failed = 0;
async function check(name, run) {
  try { await run(); passed++; }
  catch (error) { failed++; console.error("FAIL " + name + ": " + error.message); }
}
function section(first, following) {
  assert.equal(SRC.split(first).length - 1, 1, "function anchor must be unique");
  const a = SRC.indexOf(first), b = SRC.indexOf(following, a);
  assert.ok(a >= 0 && b > a, "function boundaries must exist");
  return SRC.slice(a, b).trim();
}

for (const value of [undefined, null, "", true, false, "false", "1", "TRUE", " true ", '"true"']) {
  await check("paid relay defaults off for " + JSON.stringify(value), () => assert.equal(paidDahrEnabled(value), false));
}
await check("only explicit true enables paid relay", () => assert.equal(paidDahrEnabled("true"), true));
for (const [raw, level, dem] of [
  [0n, "critical", "0"], [1n, "critical", "0.000000001"], [99000000000n, "critical", "99"],
  [100000000000n, "critical", "100"], [100000000001n, "low", "100.000000001"],
  [499000000000n, "low", "499"], [500000000000n, "low", "500"],
  [500000000001n, null, "500.000000001"], [501000000000n, null, "501"],
  ["974000000000", null, "974"], [0, "critical", "0"], [1000000000, "critical", "1"],
]) {
  await check("OS boundary " + raw, () => {
    const balance = readWalletBalance(account(raw), ADDRESS, true);
    assert.equal(balance.level, level); assert.equal(balance.dem, dem);
    assert.equal(balance.os, BigInt(raw));
  });
}
for (const raw of [null, undefined, false, "", " 0 ", "1.5", "1e9", -1n, "-1", -1,
  NaN, Infinity, 0.1, Number.MAX_SAFE_INTEGER + 1]) {
  await check("invalid raw balance remains unavailable " + String(raw), () =>
    assert.equal(readWalletBalance(account(raw), ADDRESS, true), null));
}
for (const info of [null, undefined, [], {}, "Method not implemented", {balance:0n},
  {pubkey:ADDRESS,balance:0n}, {pubkey:ADDRESS,nonce:0},
  {...account(0n),pubkey:"0x"+"cd".repeat(32)}, {...account(0n),nonce:null},
  {...account(0n),nonce:-1}, {...account(0n),nonce:"invalid"},
  {...account(0n),result:200}, {...account(0n),response:"error"}, {...account(0n),error:"error"},
  Object.create(account(0n))]) {
  await check("incomplete/invalid account remains unavailable " + passed, () =>
    assert.equal(readWalletBalance(info, ADDRESS, true), null));
}
for (const flag of [null, undefined, 0, 1, "true", "false"]) {
  await check("unknown unit flag remains unavailable " + String(flag), () => {
    assert.equal(readWalletBalance(account(974n), ADDRESS, flag), null);
    assert.equal(balanceUsesOs({forks:{osDenomination:{activated:flag}}}), null);
  });
}
for (const raw of [0n, 99n, 100n, 499n, 500n, 501n, 974n, "974"]) {
  await check("explicit pre-fork DEM " + raw, () => {
    const value = readWalletBalance(account(raw), ADDRESS, false);
    assert.equal(value.os, BigInt(raw)*1000000000n);
    assert.equal(value.dem, String(raw));
  });
}
for (const network of [null, "unavailable", [],
  {result:500,forks:{osDenomination:{activated:true}}},
  {response:{forks:{osDenomination:{activated:true}}}},
  {error:"unavailable",forks:{osDenomination:{activated:false}}}]) {
  await check("invalid network reply stays unknown " + passed, () => assert.equal(balanceUsesOs(network),null));
}
await check("fork flag is explicit, never inferred from balance magnitude", () => {
  assert.equal(balanceUsesOs({forks:{osDenomination:{activated:false}}}), false);
  assert.equal(balanceUsesOs({forks:{osDenomination:{activated:true}}}), true);
  assert.equal(balanceUsesOs({}), null);
  assert.equal(readWalletBalance(account(974n), ADDRESS, true).dem, "0.000000974");
  assert.equal(readWalletBalance(account(974n), ADDRESS, false).dem, "974");
});
await check("large OS remains exact and does not invent a numeric private display", () => {
  const balance = readWalletBalance(account("9007199254740993000000001"), ADDRESS, true);
  assert.equal(balance.dem, "9007199254740993.000000001");
  assert.equal(balance.displayNumber, null); assert.equal(balance.level, null);
});
await check("bad threshold configuration refuses classification", () => {
  assert.throws(() => readWalletBalance(account(1n), ADDRESS, true, 10, 100), TypeError);
});

await check("checker reads 99 DEM in OS with exact alert text", async () => {
  const r = await runBalanceChecks(SRC, [{fork:true,account:account(99000000000n)}]);
  assert.deepEqual(r.states, [{balance:99,level:"critical",notices:1}]);
  assert.ok(r.notices[0].includes("99 DEM remaining"));
});
await check("fresh fork request every cycle handles endpoint and unit changes", async () => {
  const r = await runBalanceChecks(SRC, [
    {fork:false,account:account(974n)},
    {fork:true,account:account(974000000000n),rpc:"https://second.example"},
    {fork:false,account:account(974n)},
  ]);
  assert.ok(r.states.every(x=>x.balance===974 && x.notices===0));
  assert.deepEqual(r.calls, Array(3).fill(["getNetworkInfo","getAddressInfo"]).flat());
});
await check("unknown fork does not read the account or invent a balance", async () => {
  const r = await runBalanceChecks(SRC, [{network:{}}, {networkError:true}]);
  assert.ok(r.states.every(x=>x.balance===null && x.notices===0));
  assert.deepEqual(r.calls, ["getNetworkInfo","getNetworkInfo"]);
});
await check("in-flight RPC change invalidates the combined observation", async () => {
  const r = await runBalanceChecks(SRC, [{fork:true,account:account(0n),switchDuringAccount:true}]);
  assert.equal(r.states[0].balance, null); assert.equal(r.notices.length, 0);
});
await check("account lookup failure clears display without a false zero alert", async () => {
  const r = await runBalanceChecks(SRC, [
    {fork:true,accountError:true}, {fork:true,account:null},
    {fork:true,account:{result:404,response:"unknown"}},
  ]);
  assert.ok(r.states.every(x=>x.balance===null && x.notices===0));
});
await check("notifications deduplicate, survive an unknown read, and recover", async () => {
  const steps=[501n,500n,499n,100n,99n,0n].map(n=>({fork:true,account:account(n*1000000000n)}));
  steps.push({network:{}},{fork:false,account:account(501n)},{fork:false,account:account(499n)});
  const r = await runBalanceChecks(SRC, steps);
  assert.deepEqual(r.states.map(x=>x.notices), [0,1,1,2,2,2,2,2,3]);
  assert.equal(r.states[6].balance,null); assert.equal(r.states[6].level,"critical");
  assert.equal(r.states[7].level,null); assert.equal(r.states[8].level,"low");
});

const dahrFunction = section("async function dahrAttest(", "\nasync function probePublicRPCs(");
const probeFunction = section("async function probePublicRPCs(", "\nasync function probePublicNodes(");
const productionPolicy = SRC.match(/^const PAID_DAHR_ENABLED = false;[^\n]*$/m);
assert.ok(productionPolicy, "production policy must be fixed off, independent of configuration");
function probeRun(fixture) {
  // Only test fixtures can inject true to exercise the preserved relay implementation.
  const policy = fixture.testOnlyEnable === true ? "const PAID_DAHR_ENABLED = true;" : productionPolicy[0];
  return new AsyncFunction("fixture", `
  const process = {env:{DNO_DAHR_ENABLED:fixture.config}};
  ${policy}
  let dahrAvailable = null;
  const dahrErrorLog = {success:()=>[],error:()=>[]};
  const INSTANCE_ROLE = fixture.role || 'oracle';
  const calls = {reads:0,createDahr:0,startProxy:0,sdkTouches:0,primaryChecks:0};
  const CROSS_VALIDATION_RPCS = [{name:'a',url:'https://public-a.example/info'},{name:'b',url:'https://public-b.example/info'}];
  const publicRpcStats = {a:{total:0,reachable:0,totalLatency:0},b:{total:0,reachable:0,totalLatency:0}};
  const log = () => {};
  const checkPrimaryOracle = async () => { calls.primaryChecks++; return {silent:false}; };
  const withTimeout = async promise => await promise;
  const PUBLIC_PROBE_TIMEOUT_MS = 1000, INFO_BODY_MAX_BYTES = 1000;
  const cappedJson = async () => { calls.reads++; return {ok:fixture.httpOK!==false,status:503,headersMs:1,
    data:{version:'fixture',peerlist:[{sync:{block:10}}]}}; };
  const demos = {get web2() {
    calls.sdkTouches++;
    if (fixture.rejectSdkAccess) throw Error('SDK must not be accessed');
    return fixture.noSdk ? {} : {createDahr:async()=>{ calls.createDahr++; return {startProxy:async()=>{
      calls.startProxy++; return {txHash:'f'.repeat(64),responseHash:'e'.repeat(64),status:200};
    }}; }};
  }};
  ${dahrFunction}
  ${probeFunction}
  const result = await probePublicRPCs(demos);
  return {calls,attestationRecords:result.attestations.length};
`)(fixture);
}
for (const config of [undefined, "false", "true", "TRUE", '"true"', "1", "yes"]) {
  await check("ordinary reads remain and disabled relay never accesses SDK " + String(config), async () => {
    const result = await probeRun({config,rejectSdkAccess:true});
    assert.deepEqual(result.calls, {reads:2,createDahr:0,startProxy:0,sdkTouches:0,primaryChecks:0});
    assert.equal(result.attestationRecords, 0);
  });
}
await check("synthetic true retains the existing relay implementation", async () => {
  const result = await probeRun({config:"true",testOnlyEnable:true});
  assert.equal(result.calls.reads, 2); assert.equal(result.calls.startProxy, 2);
  assert.equal(result.attestationRecords, 2);
});
for (const fixture of [{httpOK:false}, {noSdk:true}, {role:"validator"}]) {
  await check("synthetic true keeps existing failure/standby behavior " + JSON.stringify(fixture), async () => {
    const result = await probeRun({config:"true",testOnlyEnable:true,...fixture});
    assert.equal(result.calls.reads, 2); assert.equal(result.calls.startProxy, 0);
  });
}
await check("disabled health cannot retain an available value", () => {
  assert.equal(paidDahrAvailable(false, true), false);
  assert.equal(paidDahrAvailable(true, false), false);
  assert.equal(paidDahrAvailable(true, true), true);
});
await check("health response preserves field order while gating availability", () => {
  const expression = SRC.match(/attestation: (\{ available: [^\n]+?\}),\n/);
  assert.ok(expression, "health attestation expression must exist");
  const state = {available:true,lastCount:2,lastOkAt:123};
  if (expression[1].includes("healthAttAvailable")) {
    assert.ok(SRC.includes("var healthAttAvailable = paidDahrAvailable(PAID_DAHR_ENABLED, attestationAvailable("),
      "upstream recency predicate must be gated, not replaced");
  }
  const value = new Function("paidDahrAvailable","PAID_DAHR_ENABLED","latestAttestationState","healthAttAvailable",
    "return ("+expression[1]+");")(paidDahrAvailable,false,state,false);
  assert.deepEqual(Object.keys(value), ["available","last_count","last_ok_at"]);
  assert.equal(value.available,false); assert.equal(value.last_ok_at,123);
});
await check("paid control changes the health ETag before conditional response handling", () => {
  assert.equal(paidDahrEtag('W/"health-1"', false), 'W/"health-1-pd0"');
  assert.notEqual(paidDahrEtag('W/"health-1"', false), paidDahrEtag('W/"health-1"', true));
  const start = SRC.indexOf('if (reqPath === "/health")');
  const gate = SRC.indexOf("healthV.etag = paidDahrEtag(healthV.etag, PAID_DAHR_ENABLED);", start);
  assert.ok(start >= 0 && gate > start && gate < SRC.indexOf("if (notModified(req, res, healthV, {}))", start));
});
await check("startup policy is fixed off and ignores private enable settings", () => {
  assert.ok(SRC.includes("const PAID_DAHR_ENABLED = false;"));
  assert.ok(!SRC.includes("process.env.DNO_DAHR_ENABLED"));
  assert.ok(SRC.includes('log("  Paid DAHR: disabled");'));
  assert.ok(!SRC.includes('log("  DAHR: attestation enabled (auto-detect SDK support)");'));
});

console.log(`WALLET_POLICY: ${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
