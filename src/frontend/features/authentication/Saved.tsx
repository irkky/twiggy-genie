"use client";
import { SaveButton } from "./SaveButton";
import { Storefront } from "@phosphor-icons/react/dist/csr/Storefront";
import { go, openDish, openMenu } from "@/frontend/store/ui-store";
import type { Food } from "@/shared/types/food";
import type { User } from "./profile";
import { Photo } from "../catalogue/Food";
import { price } from "@/frontend/utils/currency";
export function Favourites({ user, menu }: { user: User; menu: Food[] }) {
  const list = user.saved?.favourites ?? [];
  if (!list.length)
    return (
      <div className="stack">
        <p>Open a dish and tap the heart to save it or its restaurant.</p>
        <button className="link" onClick={() => go("Explore")}>
          Explore dishes
        </button>
      </div>
    );
  return (
    <div className="accountList">
      {list.map((f) => {
        const dish =
          f.kind === "dish" ? menu.find((d) => d.id === f.id) : undefined;
        const available =
          dish ||
          (f.kind === "restaurant" &&
            menu.some((d) => d.restaurant_id === f.id));
        return (
          <div key={f.kind + f.id} className="savedRow">
            <button
              disabled={!available}
              onClick={() => {
                if (dish) openDish(dish);
                else openMenu(f.id);
              }}
            >
              {dish ? <Photo d={dish} thumbnail /> : <Storefront />}
              <span>
                <b>{f.name}</b>
                <small>
                  {dish
                    ? dish.restaurant + " · " + price(dish.price)
                    : available
                      ? "View menu"
                      : f.city + " · Unavailable in this menu"}
                </small>
              </span>
            </button>
            <SaveButton {...f} saved={user.saved} removeName={f.name} />
          </div>
        );
      })}
    </div>
  );
}
