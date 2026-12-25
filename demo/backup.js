import { Keypair, PublicKey } from "@qdayguy/q-day-continuity/web3";
import { hkdf } from "@noble/hashes/hkdf.js";
import { sha256 } from "@noble/hashes/sha2.js";
const enc = new TextEncoder();
const tag = "qday/devnet/backup/v1";
const random = (n) => crypto.getRandomValues(new Uint8Array(n));
async function key(password, salt) {
  if (password.trim().length < 16)
    throw Error("Use at least 16 characters for the backup password.");
  const base = await crypto.subtle.importKey(
    "raw",
    enc.encode(password),
    "PBKDF2",
    false,
    ["deriveKey"],
  );
  return crypto.subtle.deriveKey(
    { name: "PBKDF2", salt, iterations: 600000, hash: "SHA-256" },
    base,
    { name: "AES-GCM", length: 256 },
    false,
    ["encrypt", "decrypt"],
  );
}
export async function seal(owner, deposit, password, reference) {
  const salt = random(16),
    iv = random(12),
    seed = random(32);
  const payload = reference
    ? Buffer.concat([
        seed,
        reference.frame.toBuffer(),
        reference.token.toBuffer(),
        Buffer.from("policy-v1"),
      ])
    : Buffer.concat([seed, owner.toBuffer(), Buffer.from(String(deposit))]);
  try {
    const encrypted = await crypto.subtle.encrypt(
      { name: "AES-GCM", iv, additionalData: enc.encode(tag) },
      await key(password, salt),
      payload,
    );
    return JSON.stringify({
      format: tag,
      data: Buffer.concat([salt, iv, Buffer.from(encrypted)]).toString(
        "base64",
      ),
    });
  } finally {
    seed.fill(0);
    payload.fill(0);
  }
}
export async function unseal(file, password) {
  if (!file || file.size > 2048) throw Error("Select a Q-Day backup file.");
  const { format, data } = JSON.parse(await file.text());
  if (format !== tag || typeof data !== "string")
    throw Error("Unknown backup format");
  const bytes = Buffer.from(data, "base64");
  const plain = Buffer.from(
    await crypto.subtle.decrypt(
      {
        name: "AES-GCM",
        iv: bytes.subarray(16, 28),
        additionalData: enc.encode(tag),
      },
      await key(password, bytes.subarray(0, 16)),
      bytes.subarray(28),
    ),
  );
  try {
    if (plain.length === 105 && plain.subarray(96).toString() === "policy-v1")
      return {
        seed: Uint8Array.from(plain.subarray(0, 32)),
        frame: new PublicKey(plain.subarray(32, 64)),
        token: new PublicKey(plain.subarray(64, 96)),
        separate: true,
      };
    const deposit = BigInt(plain.subarray(64).toString());
    if (deposit < 1000000n || deposit > 10000000n)
      throw Error("Deposit out of range");
    return {
      seed: Uint8Array.from(plain.subarray(0, 32)),
      owner: new PublicKey(plain.subarray(32, 64)),
      deposit,
    };
  } finally {
    plain.fill(0);
  }
}
export function derive(seed, label) {
  return hkdf(sha256, seed, enc.encode(tag), enc.encode(label), 32);
}
export function account(seed, label) {
  const bytes = derive(seed, label);
  try {
    return Keypair.fromSeed(bytes);
  } finally {
    bytes.fill(0);
  }
}
