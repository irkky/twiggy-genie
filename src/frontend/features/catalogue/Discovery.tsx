import { BowlFood } from "@phosphor-icons/react/dist/csr/BowlFood";
import { BowlSteam } from "@phosphor-icons/react/dist/csr/BowlSteam";
import { Carrot } from "@phosphor-icons/react/dist/csr/Carrot";
import { CookingPot } from "@phosphor-icons/react/dist/csr/CookingPot";
import { IceCream } from "@phosphor-icons/react/dist/csr/IceCream";
import { Shrimp } from "@phosphor-icons/react/dist/csr/Shrimp";
import { ForkKnife } from "@phosphor-icons/react/dist/csr/ForkKnife";
import { Storefront } from "@phosphor-icons/react/dist/csr/Storefront";
import { Plant } from "@phosphor-icons/react/dist/csr/Plant";
import { useUI, openMenu, openDish } from "@/frontend/store/ui-store";
import type { Food } from "@/shared/types/food";
import { Photo } from "./Food";
import { price } from "@/frontend/utils/currency";

const icons: Record<string, typeof BowlFood> = {
  "North Indian": CookingPot,
  "South Indian": Plant,
  "Street Food": Storefront,
  Healthy: Carrot,
  Chinese: BowlSteam,
  Biryani: BowlFood,
  Desserts: IceCream,
  Seafood: Shrimp,
};
export function Categories({
  names,
  current,
  choose,
}: {
  names: string[];
  current: string;
  choose: (name: string) => void;
}) {
  return (
    <div className="cuisines">
      {["", ...names].map((name) => {
        const Icon = icons[name] ?? ForkKnife;
        return (
          <button
            key={name}
            aria-pressed={current === name}
            onClick={() => choose(name === current ? "" : name)}
          >
            <Icon weight="duotone" />
            {name || "All dishes"}
          </button>
        );
      })}
    </div>
  );
}
export function Recent({
  menu,
  restaurants = false,
  hi = false,
}: {
  menu: Food[];
  restaurants?: boolean;
  hi?: boolean;
}) {
  const ids = useUI((s) => (restaurants ? s.places : s.recent));
  const items = ids.flatMap(
    (id) =>
      menu.find((d) => (restaurants ? d.restaurant_id : d.id) === id) ?? [],
  );
  if (!items.length) return null;
  return (
    <section className="recentFood">
      <h3>
        {restaurants
          ? hi
            ? "हाल में देखे रेस्टोरेंट"
            : "Recently explored restaurants"
          : "Recently viewed"}
      </h3>
      <div>
        {items.map((d) => (
          <button
            key={d.id}
            onClick={() =>
              restaurants ? openMenu(d.restaurant_id) : openDish(d)
            }
          >
            {restaurants ? (
              <Storefront weight="duotone" />
            ) : (
              <Photo d={d} thumbnail />
            )}
            <span>
              <b>{restaurants ? d.restaurant : d.name}</b>
              <small>
                {restaurants
                  ? d.cuisine
                  : price(d.price) + " · " + d.restaurant}
              </small>
            </span>
          </button>
        ))}
      </div>
    </section>
  );
}
