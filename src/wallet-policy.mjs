// Pure wallet policy. Normalize explicit node units to integer OS; display DEM.
const OS_PER_DEM = 1000000000n;

export function paidDahrEnabled(value) {
  return value === "true";
}

export function paidDahrAvailable(enabled, available) {
  return enabled === true && available === true;
}

export function paidDahrEtag(etag, enabled) {
  const bit = enabled === true ? "-pd1" : "-pd0";
  return etag.endsWith('"') ? etag.slice(0, -1) + bit + '"' : etag + bit;
}

export function balanceUsesOs(network) {
  if (!network || typeof network !== "object" || Array.isArray(network)
      || "result" in network || "response" in network || "error" in network) return null;
  const flag = network?.forks?.osDenomination?.activated;
  return typeof flag === "boolean" ? flag : null;
}

function unsignedInteger(raw) {
  if (typeof raw === "bigint") return raw >= 0n ? raw : null;
  if (typeof raw === "string" && /^\d+$/.test(raw)) return BigInt(raw);
  if (typeof raw === "number" && Number.isSafeInteger(raw) && raw >= 0) return BigInt(raw);
  return null;
}

export function readWalletBalance(info, address, usesOs, lowDem = 500, criticalDem = 100) {
  if (!info || typeof info !== "object" || Array.isArray(info)
      || "result" in info || "response" in info || "error" in info
      || typeof usesOs !== "boolean") return null;
  const own = key => Object.prototype.hasOwnProperty.call(info, key);
  const identity = value => typeof value === "string" && /^(?:0x)?[0-9a-f]+$/i.test(value)
    ? value.replace(/^0x/i, "").toLowerCase() : null;
  const expected = identity(address);
  // SDK 4.0.14 invents balance=0n for missing/null fields. Only a raw account
  // read can prove presence; identity and nonce must also come from the node.
  if (!expected || !own("pubkey") || identity(info.pubkey) !== expected
      || !own("nonce") || unsignedInteger(info.nonce) === null || !own("balance")) return null;
  const amount = unsignedInteger(info.balance);
  if (amount === null) return null;
  const os = usesOs ? amount : amount * OS_PER_DEM;
  if (!Number.isSafeInteger(lowDem) || !Number.isSafeInteger(criticalDem)
      || criticalDem < 0 || lowDem < criticalDem) throw new TypeError("Invalid DEM balance thresholds");

  const whole = os / OS_PER_DEM;
  const remainder = os % OS_PER_DEM;
  const fraction = remainder === 0n ? "" : "." + remainder.toString().padStart(9, "0").replace(/0+$/, "");
  const dem = whole.toString() + fraction;
  const level = os <= BigInt(criticalDem) * OS_PER_DEM ? "critical"
    : os <= BigInt(lowDem) * OS_PER_DEM ? "low" : null;
  // The existing private view accepts a number. Its rounded display is separate
  // from exact threshold comparisons and the exact text used in logs/notices.
  const displayNumber = whole <= BigInt(Number.MAX_SAFE_INTEGER) ? Number(dem) : null;
  return { os, dem, displayNumber, level };
}
