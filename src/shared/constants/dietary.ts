export const diets = ["veg", "jain", "eggetarian", "nonveg"] as const;
export const risks = [
  "peanut",
  "tree_nut",
  "gluten",
  "soy",
  "shellfish",
  "dairy",
  "egg",
] as const;
export const aliases: Record<string, string> = {
  peanuts: "peanut",
  tree_nuts: "tree_nut",
  treenut: "tree_nut",
  milk: "dairy",
  eggs: "egg",
  soya: "soy",
  prawns: "shellfish",
  prawn: "shellfish",
  wheat: "gluten",
};
