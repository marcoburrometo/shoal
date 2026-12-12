import { MarketError, fulfillLatePayment } from "@aq/domain";
import { context } from "@/server/store";
import { stripeClient } from "@/server/stripe";

export async function POST(req: Request) {
  const stripe = stripeClient();
  const secret = process.env.STRIPE_WEBHOOK_SECRET;
  if (!stripe || !secret) return Response.json({ error: "payments_not_configured" }, { status: 503 });

  const raw = await req.text();
  let event;
  try {
    event = stripe.webhooks.constructEvent(raw, req.headers.get("stripe-signature") ?? "", secret);
  } catch {
    return Response.json({ error: "bad_signature" }, { status: 400 });
  }
  if (event.type !== "checkout.session.completed" && event.type !== "checkout.session.async_payment_succeeded") return Response.json({ received: true });
  const s = event.data.object;
  // Only an actually paid session may assign goods; the success redirect never does.
  if (s.payment_status !== "paid" || !s.metadata?.orderId) return Response.json({ received: true });
  try {
    fulfillLatePayment(context(), { eventId: event.id, orderId: s.metadata.orderId, amountCents: s.amount_total ?? -1, currency: s.currency ?? "" });
  } catch (e) {
    if (e instanceof MarketError) return Response.json({ error: e.code }, { status: 422 });
    throw e;
  }
  return Response.json({ received: true });
}
