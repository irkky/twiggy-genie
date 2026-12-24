"use client";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { Heart } from "@phosphor-icons/react/dist/csr/Heart";
import { Storefront } from "@phosphor-icons/react/dist/csr/Storefront";
import { api } from "@/frontend/services/api-client";
import { fail, go, set } from "@/frontend/store/ui-store";
import type { Food } from "@/shared/types/food";
import type { Favourite, Saved, AddressLabel } from "@/shared/schemas/saved";
import type { User } from "./profile";
import { Photo } from "../catalogue/Food";
import { price } from "@/frontend/utils/currency";

export function useSaved() {
  const qc = useQueryClient();
  return useMutation({
    scope: { id: "saved-items" },
    mutationFn: (
      change:
        | (Pick<Favourite, "kind" | "id"> & { save: boolean })
        | { removeAddress: AddressLabel },
    ) => api<Saved>("profile/saved", change),
    onSuccess: (saved) =>
      qc.setQueryData<User>(["user"], (u) => u && { ...u, saved }),
    onError: fail,
  });
}
export function SaveButton({
  kind,
  id,
  removeName,
  saved,
}: {
  kind: Favourite["kind"];
  id: string;
  removeName?: string;
  saved?: Saved | null;
}) {
  const { mutate, isPending } = useSaved();
  const on = !!saved?.favourites.some((f) => f.kind === kind && f.id === id);
  return (
    <button
      className="saveHeart"
      aria-label={removeName ? "Remove " + removeName : "Save " + kind}
      aria-pressed={removeName ? undefined : on}
      disabled={isPending}
      onClick={() => mutate({ kind, id, save: !on })}
    >
      <Heart weight={on ? "fill" : "regular"} />
      {!removeName && (on ? "Saved " : "Save ") + kind}
    </button>
  );
}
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
                if (dish) set({ sheet: "Dish details", selected: dish });
                else set({ sheet: "Restaurant menu", restaurant: f.id });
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
