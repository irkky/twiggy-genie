import type { z } from "zod";
import type { risks } from "../../../shared/constants/dietary";
import type { Profile } from "../../../shared/types/profile";
import type { dish } from "../../../shared/schemas/catalogue";
export function allowed(
  d: z.infer<typeof dish>,
  p: Pick<Profile, "diet" | "allergens">,
) {
  return (
    !d.allergens.some((a) =>
      p.allergens.includes(a as (typeof risks)[number]),
    ) &&
    (p.diet === "nonveg" ||
      (p.diet === "jain"
        ? d.jain_friendly && d.veg_type === "veg"
        : d.veg_type === "veg" ||
          (p.diet === "eggetarian" && d.veg_type === "egg")))
  );
}
