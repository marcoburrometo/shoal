import { MarketError } from "@aq/domain";
import { authenticate } from "./auth";

const STATUS: Record<string, number> = { forbidden: 403, fish_not_found: 404, aquarium_not_found: 404, order_not_found: 404, bad_name: 400 };

/** Authenticated JSON handler: maps domain errors to HTTP codes, hides unexpected failures. */
export async function authed(req: Request, fn: (uid: string, body: Record<string, unknown>) => Promise<unknown>): Promise<Response> {
  const uid = await authenticate(req);
  if (!uid) return Response.json({ error: "unauthenticated" }, { status: 401 });
  const body = req.method === "GET" ? {} : ((await req.json().catch(() => null)) as Record<string, unknown> | null);
  if (body === null) return Response.json({ error: "bad_request" }, { status: 400 });
  try {
    return Response.json((await fn(uid, body)) ?? { ok: true });
  } catch (e) {
    if (e instanceof MarketError) return Response.json({ error: e.code }, { status: STATUS[e.code] ?? 409 });
    console.error(JSON.stringify({ msg: "handler_error", error: String(e) }));
    return Response.json({ error: "internal" }, { status: 500 });
  }
}

export const str = (v: unknown, max = 64): string | null => (typeof v === "string" && v.length > 0 && v.length <= max ? v : null);
