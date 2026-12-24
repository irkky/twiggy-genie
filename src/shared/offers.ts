export const offers = [
  {
    code: "GENIE10",
    minimum: 250,
    label: "10% off up to ₹50",
    savings: (total: number) => Math.min(50, Math.floor(total / 10)),
  },
  { code: "FLAT60", minimum: 600, label: "₹60 off", savings: () => 60 },
] as const;

export function quoteOffer(code: string, subtotal: number) {
  const offer = offers.find((o) => o.code === code);
  if (!offer || subtotal < offer.minimum) return;
  return { code: offer.code, subtotal, discount: offer.savings(subtotal) };
}
