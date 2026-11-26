/* eslint-disable complexity -- This script mirrors src/auth/session.ts line for line;
   splitting it further would stop it being a faithful replica of the code under test. */

import { createHmac, timingSafeEqual } from "node:crypto";

/**
 * Standalone check of the session token algorithm, mirroring src/auth/session.ts.
 *
 * The real module imports next/headers and cannot run outside Next, so the algorithm is
 * replicated here precisely. A bug in signing would sign users out constantly, so this
 * is tested before trusting the login flow.
 *
 * Run: node --env-file-if-exists=.env db/scripts/verify-session-token.mjs
 */
const SECRET = process.env.AUTH_SECRET ?? "test-secret";
const results = [];
const check = (name, fn) => {
  try {
    fn();
    results.push(`PASS  ${name}`);
  } catch (error) {
    results.push(`FAIL  ${name} -> ${error.message}`);
  }
};

const sign = (data) => createHmac("sha256", SECRET).update(data).digest("hex");

function createToken(payload) {
  const body = Buffer.from(JSON.stringify(payload), "utf8").toString("base64url");
  const signed = `v1.${body}`;
  return `${signed}.${sign(signed)}`;
}

function verifyToken(token) {
  if (!token) return null;
  const parts = token.split(".");
  if (parts.length !== 3 || parts[0] !== "v1") return null;
  const [version, body, signature] = parts;
  const expected = sign(`${version}.${body}`);
  const a = Buffer.from(signature, "utf8");
  const b = Buffer.from(expected, "utf8");
  if (a.length !== b.length || !timingSafeEqual(a, b)) return null;
  const payload = JSON.parse(Buffer.from(body, "base64url").toString("utf8"));
  if (typeof payload?.uid !== "number" || typeof payload?.exp !== "number") return null;
  if (payload.exp <= Date.now()) return null;
  return payload;
}

const base = {
  uid: 11,
  email: "methodologist@tor.example",
  name: "Методист ТОиР",
  roles: ["methodologist"],
};

check("round-trips a valid token", () => {
  const token = createToken({ ...base, exp: Date.now() + 60_000 });
  const payload = verifyToken(token);
  if (!payload || payload.uid !== 11 || payload.roles[0] !== "methodologist") {
    throw new Error(`unexpected payload: ${JSON.stringify(payload)}`);
  }
});

check("rejects a tampered payload", () => {
  const token = createToken({ ...base, exp: Date.now() + 60_000 });
  const [v, , s] = token.split(".");
  const forgedBody = Buffer.from(
    JSON.stringify({ ...base, uid: 999, exp: Date.now() + 60_000 }),
  ).toString("base64url");
  if (verifyToken(`${v}.${forgedBody}.${s}`) !== null) {
    throw new Error("forged token accepted");
  }
});

check("rejects a tampered signature", () => {
  const token = createToken({ ...base, exp: Date.now() + 60_000 });
  const parts = token.split(".");
  parts[2] = "0".repeat(64);
  if (verifyToken(parts.join(".")) !== null) {
    throw new Error("bad signature accepted");
  }
});

check("rejects an expired token", () => {
  const token = createToken({ ...base, exp: Date.now() - 1_000 });
  if (verifyToken(token) !== null) {
    throw new Error("expired token accepted");
  }
});

check("rejects malformed input", () => {
  for (const bad of [undefined, "", "abc", "v1.x", "v2.a.b"]) {
    if (verifyToken(bad) !== null) {
      throw new Error(`accepted malformed token: ${bad}`);
    }
  }
});

console.log(results.join("\n"));
const failures = results.filter((r) => r.startsWith("FAIL")).length;
console.log(`\n${results.length - failures}/${results.length} checks passed`);
process.exit(failures === 0 ? 0 : 1);
