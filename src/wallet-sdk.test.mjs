// Real SDK 4.0.14 getter with a fixture transport. No Demos construction, wallet,
// agent import, environment file, live RPC or real notification is used.
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";
import { ADDRESS, account, runBalanceChecks } from "../tools/wallet-test-harness.mjs";

const HERE = dirname(fileURLToPath(import.meta.url));
const SRC = readFileSync(join(HERE, "agent.mjs"), "utf8");
const expectedSource = "6b91d4518b2eb903befac8b4a878dd18c05bc4f6a1b8005d9741e6d108a55299";
const args = process.argv.slice(2);
let getter, mode;
if (args.length === 2 && args[0] === "--source") {
  const raw = readFileSync(args[1]);
  assert.equal(createHash("sha256").update(raw).digest("hex"), expectedSource,
    "Must be the exact published SDK 4.0.14 class source");
  const source = raw.toString("utf8");
  const start = source.indexOf("    async getAddressInfo(address) {");
  const end = source.indexOf("\n    /**", start);
  assert.ok(start >= 0 && end > start);
  // Execute the unmodified published method, with only its RPC transport stubbed.
  getter = new Function("return ({" + source.slice(start, end).trim() + "});")().getAddressInfo;
  mode = "published 4.0.14 method; full installed-module import UNEXECUTED";
} else if (args.length === 0) {
  const pkg = join(HERE, "../node_modules/@kynesyslabs/demosdk");
  assert.equal(JSON.parse(readFileSync(join(pkg, "package.json"))).version, "4.0.14");
  assert.equal(createHash("sha256").update(readFileSync(join(pkg, "build/websdk/demosclass.js"))).digest("hex"), expectedSource);
  const { Demos } = await import("@kynesyslabs/demosdk/websdk");
  getter = Demos.prototype.getAddressInfo;
  assert.equal(typeof getter, "function");
  mode = "installed SDK 4.0.14 prototype method; no instance or wallet";
} else {
  throw Error("Use no arguments for the installed SDK, or --source <published class file>");
}

let passed = 0, failed = 0;
async function check(name, run) {
  try { await run(); passed++; }
  catch (error) { failed++; console.error("FAIL " + name + ": " + error.message); }
}
const sdkRead = async raw => getter.call({nodeCall: async (method, params) => {
  assert.equal(method, "getAddressInfo"); assert.equal(params.address, ADDRESS);
  return raw;
}}, ADDRESS);

for (const raw of [{}, "Method not implemented: getAddressInfo", {message:"unavailable"},
  {error:"unavailable"}, {pubkey:ADDRESS,nonce:7}, {...account(1),balance:null}]) {
  await check("SDK-fabricated zero cannot reach alerts " + passed, async () => {
    const normalized = await sdkRead(raw);
    assert.equal(normalized.balance, 0n, "Regression must traverse the real SDK coercion");
    const r = await runBalanceChecks(SRC, [{fork:true,account:raw}]);
    assert.equal(r.states[0].balance, null); assert.equal(r.notices.length, 0);
  });
}
for (const [fork, raw] of [[false,"974"],[true,"974000000000"]]) {
  await check("974 DEM is correct for explicit fork=" + fork, async () => {
    assert.equal((await sdkRead(account(raw))).balance, BigInt(raw));
    const r = await runBalanceChecks(SRC, [{fork,account:account(raw)}]);
    assert.equal(r.states[0].balance, 974); assert.equal(r.notices.length, 0);
  });
}
for (const fork of [true,false]) {
  await check("genuine zero alerts for explicit fork=" + fork, async () => {
    assert.equal((await sdkRead(account("0"))).balance, 0n);
    const r = await runBalanceChecks(SRC, [{fork,account:account("0")}]);
    assert.equal(r.states[0].balance, 0); assert.equal(r.states[0].level, "critical");
    assert.equal(r.notices.length, 1);
  });
}
await check("SDK null remains null and raw account is unavailable", async () => {
  assert.equal(await sdkRead(null), null);
  const r = await runBalanceChecks(SRC, [{fork:false,account:null}]);
  assert.equal(r.states[0].balance, null); assert.equal(r.notices.length, 0);
});
await check("identity mismatch cannot make a genuine SDK zero our wallet balance", async () => {
  const raw={...account("0"),pubkey:"0x"+"cd".repeat(32)};
  assert.equal((await sdkRead(raw)).balance, 0n);
  const r = await runBalanceChecks(SRC, [{fork:true,account:raw}]);
  assert.equal(r.states[0].balance, null); assert.equal(r.notices.length, 0);
});
console.log("SDK_MODE: " + mode);
console.log(`WALLET_SDK: ${passed} passed, ${failed} failed`);
process.exit(failed || passed === 0 ? 1 : 0);
