import type { ServerWebSocket } from "bun";
import type { Args } from "../args.ts";
import { AcceptedSocket, MatchRooms, Peer } from "../../src/net/index.ts";

/** Longest message a player may send. A session's are well under a kilobyte. */
const MAX_MESSAGE = 16 * 1024;

/** A relay for `Match`: seats players, starts them together and passes their inputs on. */
export function relayServer(opts: { port: number; players: number }): { port: number; rooms: MatchRooms; stop(): void } {
  const rooms = new MatchRooms({ players: opts.players });
  const server = Bun.serve<{ socket: AcceptedSocket | null }, never>({
    port: opts.port,
    fetch(req, srv) {
      if (srv.upgrade(req, { data: { socket: null } })) return undefined;
      return new Response(`Blackiron relay: ${rooms.size} rooms\n`);
    },
    websocket: {
      maxPayloadLength: MAX_MESSAGE,
      // A Channel's heartbeat comes every five seconds.
      idleTimeout: 30,
      open(ws: ServerWebSocket<{ socket: AcceptedSocket | null }>) {
        const socket = (ws.data.socket = new AcceptedSocket({ send: (d) => ws.send(d) !== 0, close: (code, reason) => ws.close(code, reason) }));
        rooms.accept(new Peer(socket, { maxMessageLength: MAX_MESSAGE }));
      },
      message(ws, data) { ws.data.socket?.receive(data); },
      close(ws, code, reason) { ws.data.socket?.closed(code, reason); },
    },
  });
  return { port: server.port as number, rooms, stop: () => void server.stop(true) };
}

export async function relay(args: Args): Promise<void> {
  const { port } = relayServer({ port: args.num("port", 4260), players: args.num("players", 2) });
  console.log(`Blackiron relay on ws://localhost:${port}`);
  console.log(`  new Channel({ net: app.platform.net, url: "ws://localhost:${port}" })`);
  await new Promise(() => {});
}
