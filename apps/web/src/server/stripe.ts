import Stripe from "stripe";

export function stripeClient(): Stripe | null {
  const key = process.env.STRIPE_SECRET_KEY;
  if (!key) return null;
  if (process.env.NODE_ENV === "production" && key.startsWith("sk_test_") === false && process.env.ALLOW_LIVE_PAYMENTS !== "true") return null;
  return new Stripe(key);
}
