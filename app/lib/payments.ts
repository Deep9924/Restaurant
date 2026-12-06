// Payment service boundary. Phase 1 runs a clearly-labelled simulation:
// no real Stripe keys exist. A real Stripe Connect integration drops in
// behind this same interface (createPayment -> PaymentIntent, confirm via webhook).
export interface PaymentResult { status: "succeeded" | "failed"; providerRef: string; message: string }
export async function createPayment(args: { amountCents: number; method: "card" | "cash"; cardToken?: string }): Promise<PaymentResult> {
  if (args.method === "cash") {
    return { status: "succeeded", providerRef: "cash-pending-staff-confirm", message: "Cash — staff confirm receipt at the counter" };
  }
  // Simulated card: token "decline" fails, anything else succeeds.
  if (args.cardToken === "decline") {
    return { status: "failed", providerRef: "", message: "Card declined (simulated). Try another card or pay cash." };
  }
  return { status: "succeeded", providerRef: `sim_${Date.now().toString(36)}`, message: "Card payment succeeded (simulated — Stripe test mode boundary)" };
}
