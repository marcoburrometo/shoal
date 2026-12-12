/**
 * M0 skeleton of the authoritative simulation service (Cloud Run).
 * Rooms, leases, WebSocket protocol and checkpoints arrive in M2.
 */
import { createServer } from "node:http";
import { PROTOCOL_VERSION } from "@aq/protocol";

const port = Number(process.env.PORT ?? 8080);

const server = createServer((req, res) => {
  if (req.url === "/healthz") {
    res.writeHead(200, { "content-type": "application/json" });
    res.end(JSON.stringify({ ok: true, protocol: PROTOCOL_VERSION }));
    return;
  }
  res.writeHead(404).end();
});

server.listen(port, () => console.log(JSON.stringify({ msg: "simulation service listening", port })));

for (const sig of ["SIGTERM", "SIGINT"] as const) process.on(sig, () => server.close(() => process.exit(0)));
