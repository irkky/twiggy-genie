import photos from "../../../data/food-images.json";
type Dish = { name: string };
type Credit = {
  id: string;
  source: string;
  photographer: string;
  license?: string;
};
const catalogue: Readonly<Partial<Record<string, Credit>>> = photos;

export function base(d: Dish) {
  return d.name.replace(/ \((Combo|Special|Large|Regular)\)$/, "");
}
export function photoCredit(d: Dish) {
  const key = Object.hasOwn(catalogue, d.name) ? d.name : base(d);
  return Object.hasOwn(catalogue, key) ? catalogue[key] : undefined;
}

export function photo(d: Dish) {
  const f = photoCredit(d);
  return f ? "/food/" + f.id + ".jpg" : undefined;
}
