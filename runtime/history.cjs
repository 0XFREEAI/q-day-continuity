"use strict";

// A finalized transaction may have aged out of the recent status cache.
// RPCs without history support must still be able to confirm live signatures.
module.exports = async function finalizedHistory(connection, signature) {
  let timer;
  try {
    const status = await Promise.race([
      connection.getSignatureStatus(signature, { searchTransactionHistory: true }),
      new Promise(resolve => { timer = setTimeout(resolve, 4000); }),
    ]);
    const value = status?.value;
    if (value?.confirmationStatus !== "finalized" || value.err === undefined ||
        !Number.isSafeInteger(value.slot) || value.slot < 0 ||
        !Number.isSafeInteger(status.context?.slot) || status.context.slot < value.slot)
      return null;
    return { context: status.context, value: { err: value.err } };
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
};
