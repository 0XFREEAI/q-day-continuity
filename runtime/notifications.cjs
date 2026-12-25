"use strict";
const { DefaultDataPack } = require("rpc-websockets");
const methods = new Set([
  "accountNotification", "programNotification", "slotNotification",
  "slotsUpdatesNotification", "signatureNotification", "rootNotification",
  "logsNotification",
]);

// rpc-websockets 10 checks its notification field before requiring a response ID.
// Map only Solana subscription events. Never dispatch arbitrary lifecycle events.
class SolanaDataPack extends DefaultDataPack {
  decode(raw) {
    const msg = super.decode(raw);
    if (!msg || typeof msg !== "object" || Array.isArray(msg)) return null;
    if (Object.hasOwn(msg, "notification")) return null;
    if (!Object.hasOwn(msg, "method")) return msg;
    if (msg.jsonrpc !== "2.0" || !methods.has(msg.method) ||
        Object.hasOwn(msg, "id") || Object.hasOwn(msg, "error") ||
        Object.hasOwn(msg, "result") || !Number.isSafeInteger(msg.params?.subscription) ||
        msg.params.subscription < 0 || !Object.hasOwn(msg.params, "result")) return null;
    return { notification: msg.method, params: msg.params };
  }
}
module.exports = new SolanaDataPack();
