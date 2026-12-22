import photos from "../../../data/food-images.json";
import type { Food } from "@/shared/types/food";
export function base(d: Food) {
  return d.name.replace(/ \((Combo|Special|Large|Regular)\)$/, "");
}
export function photo(d: Food) {
  const f = photos[base(d) as keyof typeof photos];
  return f ? "/food/" + f.id + ".jpg" : undefined;
}
