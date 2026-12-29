import { once } from "node:events";
import { type AddressInfo, connect, createServer, type Socket } from "node:net";

/** A TCP proxy in front of MongoDB, used to cause real network outages in tests. */
export async function startNetworkProxy(target: { host: string; port: number }) {
  const sockets = new Set<Socket>();
  let online = true;

  const server = createServer((client) => {
    if (!online) return client.destroy();
    const upstream = connect(target);
    for (const [from, to] of [[client, upstream], [upstream, client]] as const) {
      sockets.add(from);
      from.pipe(to);
      from.on("error", () => to.destroy());
      from.on("close", () => {
        sockets.delete(from);
        to.destroy();
      });
    }
  });
  server.listen(0, "127.0.0.1");
  await once(server, "listening");

  const dropConnections = () => sockets.forEach((socket) => socket.destroy());

  return {
    port: (server.address() as AddressInfo).port,
    /** Breaks open connections; new ones still work. */
    dropConnections,
    goOffline() {
      online = false;
      dropConnections();
    },
    goOnline() {
      online = true;
    },
    async close() {
      dropConnections();
      server.close();
      await once(server, "close");
    },
  };
}
