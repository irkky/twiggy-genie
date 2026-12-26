export const stages = [
  "PLACED",
  "ACCEPTED",
  "PREPARING",
  "OUT_FOR_DELIVERY",
  "DELIVERED",
  "CANCELLED",
] as const;
// Scheduled demo milestones in seconds since placement.
export const stageSeconds = [0, 10, 25, 50, 90] as const;
export const deliverySeconds = stageSeconds[4];
