export const recommendationStyles = [
  "personal",
  "new",
  "similar",
  "favourites",
] as const;
export type RecommendationStyle = (typeof recommendationStyles)[number];

// Ranking hints only. Never treat these as catalogue facts or restrictions.
export const cravings = [
  "tangy",
  "hearty",
  "comfort",
  "value",
  "quick",
  "treat",
  "ideas",
] as const;
export type Craving = (typeof cravings)[number];
