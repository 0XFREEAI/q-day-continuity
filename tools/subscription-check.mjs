import { WebSocketServer } from "ws";
import { once } from "node:events";
import assert from "node:assert/strict";

// This function also runs in Chromium with the browser export of Connection.
export async function subscribe(Connection, wsEndpoint) {
  const rpc = new Connection("http://127.0.0.1:8899", { wsEndpoint });
  let id, timer;
  try {
    return await new Promise((resolve, reject) => {
      timer = setTimeout(() => reject(Error("No slot notification")), 5000);
      id = rpc.onSlotChange(resolve);
    });
  } finally {
    clearTimeout(timer);
    await rpc.removeSlotChangeListener(id);
  }
}

export async function checkSubscriptions(run) {
  const server = new WebSocketServer({ host: "127.0.0.1", port: 0 });
  await once(server, "listening");
  const closed = Promise.withResolvers();
  server.on("connection", socket => {
    socket.on("message", bytes => {
      const { id, method, params } = JSON.parse(bytes.toString());
      const send = data => socket.send(JSON.stringify({ jsonrpc: "2.0", ...data }));
      if (method === "slotSubscribe") {
        send({ id, result: 42 });
        setTimeout(() => {
          if (socket.readyState !== 1) return;
          send({ method: "slotNotification",
            params: { subscription: 42, result: { parent: 9, root: 8, slot: 10 } } });
        }, 30);
      } else if (method === "slotUnsubscribe") {
        send({ id, result: true });
        closed.resolve(params);
      }
    });
  });
  let timer;
  try {
    const result = await run("ws://127.0.0.1:" + server.address().port);
    assert.deepEqual(result, { parent: 9, root: 8, slot: 10 });
    const limit = new Promise((_, reject) => {
      timer = setTimeout(() => reject(Error("Missing unsubscribe")), 3000);
    });
    assert.deepEqual(await Promise.race([closed.promise, limit]), [42]);
    // Let Web3.js close its idle socket before stopping the server.
    await Promise.all([...server.clients].map(s =>
      Promise.race([once(s, "close"), limit])));
  } finally {
    clearTimeout(timer);
    for (const s of server.clients) s.terminate();
    server.close();
  }
}
