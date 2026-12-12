import { MarketError, PRODUCTS, createOrder, expireReservations, type ProductType } from "@aq/domain";
import { authenticate } from "@/server/auth";
import { context } from "@/server/store";
import { stripeClient } from "@/server/stripe";

export async function POST(req: Request) {
  const uid = await authenticate(req);
  if (!uid) return Response.json({ error: "unauthenticated" }, { status: 401 });
  const stripe = stripeClient();
  if (!stripe) return Response.json({ error: "payments_not_configured" }, { status: 503 });

  const body = (await req.json().catch(() => null)) as Record<string, unknown> | null;
  const key = req.headers.get("idempotency-key");
  if (!body || !key || typeof body.productId !== "string" || !(body.productId in PRODUCTS) || typeof body.speciesId !== "string") {
    return Response.json({ error: "bad_request" }, { status: 400 });
  }
  const ctx = context();
  expireReservations(ctx);
  let order;
  try {
    // Price, quantity and ownership come from the server catalogue, never from the request.
    order = createOrder(ctx, {
      userId: uid,
      productId: body.productId as ProductType,
      speciesId: body.speciesId,
      aquariumId: typeof body.aquariumId === "string" ? body.aquariumId : undefined,
      newTankName: typeof body.newTankName === "string" ? body.newTankName : undefined,
      idempotencyKey: key,
    });
  } catch (e) {
    if (e instanceof MarketError) return Response.json({ error: e.code }, { status: 409 });
    return Response.json({ error: "bad_request" }, { status: 400 });
  }
  const origin = new URL(req.url).origin;
  const session = await stripe.checkout.sessions.create(
    {
      mode: "payment",
      client_reference_id: order.id,
      metadata: { orderId: order.id },
      line_items: [{ quantity: 1, price_data: { currency: order.currency, unit_amount: order.amountCents, product_data: { name: `Acquari: ${order.productId}` } } }],
      success_url: `${origin}/aquariums?paid=1`,
      cancel_url: `${origin}/aquariums`,
    },
    { idempotencyKey: `checkout:${order.id}` },
  );
  return Response.json({ url: session.url, orderId: order.id });
}
