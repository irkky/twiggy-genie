import { cities } from "../../../shared/constants/cities";
import type { Profile } from "../../../shared/types/profile";
import type { Restaurant } from "../../../shared/types/food";
export function distance(a: number, b: number, c: number, d: number) {
  const rad = Math.PI / 180;
  return (
    12742 *
    Math.asin(
      Math.min(
        1,
        Math.sqrt(
          Math.sin(((a - c) * rad) / 2) ** 2 +
            Math.cos(a * rad) *
              Math.cos(c * rad) *
              Math.sin(((b - d) * rad) / 2) ** 2,
        ),
      ),
    )
  );
}
export function travel(r: Restaurant, p: Profile) {
  const [a, b] = cities[p.city];
  return Math.ceil(3 * distance(r.lat, r.lng, p.lat ?? a, p.lng ?? b));
}
