export const recommendationStyles = [
  "personal",
  "new",
  "similar",
  "favourites",
] as const;
export type RecommendationStyle = (typeof recommendationStyles)[number];
