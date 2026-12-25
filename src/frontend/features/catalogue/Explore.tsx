"use client";
import { useState } from "react";
import { SlidersHorizontal } from "@phosphor-icons/react/dist/csr/SlidersHorizontal";
import { MagnifyingGlass } from "@phosphor-icons/react/dist/csr/MagnifyingGlass";
import type { Food, Restaurant } from "@/shared/types/food";
import type { Cart } from "@/shared/types/cart";
import { Button } from "@/frontend/components/ui/Button";
import { Categories, Recent } from "./Discovery";
import { SaveButton } from "../authentication/SaveButton";
import { EmptyState } from "@/frontend/components/ui/Feedback";
import { show } from "@/frontend/store/ui-store";
import { Grid, Skeletons } from "./Food";
export function Explore({
  dishes,
  loading,
  cart,
  restaurants,
}: {
  dishes: Food[];
  loading: boolean;
  cart?: Cart;
  restaurants: Restaurant[];
}) {
  const defaults = {
    search: "",
    cuisine: "",
    price: "",
    eta: "",
    rating: "",
    spice: "",
    sort: "",
    restaurant: "",
    diet: "",
    open: true,
  };
  const [f, F] = useState(defaults);
  const active = Object.keys(defaults).some(
    (k) => f[k as keyof typeof f] !== defaults[k as keyof typeof defaults],
  );
  const [panel, P] = useState(false),
    [n, N] = useState(12);
  function reset() {
    F(defaults);
    N(12);
  }
  const change = (key: string, v: string | boolean) => {
    F({
      ...f,
      ...(key === "cuisine"
        ? { restaurant: "" }
        : key === "restaurant"
          ? { cuisine: "" }
          : {}),
      [key]: v,
    });
    N(12);
  };
  const result = dishes.filter(
    (d) =>
      (!f.open || d.open) &&
      (!f.restaurant || d.restaurant_id === f.restaurant) &&
      (!f.cuisine || d.cuisine === f.cuisine) &&
      (!f.price || d.price <= +f.price) &&
      (!f.eta || d.eta <= +f.eta) &&
      d.rating >= +f.rating &&
      d.spice_level >= +f.spice &&
      (!f.diet ||
        (f.diet === "jain" ? d.jain_friendly : d.veg_type === f.diet)) &&
      (d.name + " " + d.restaurant + " " + d.cuisine + " " + d.id)
        .toLowerCase()
        .includes(f.search.toLowerCase()),
  );
  if (f.sort)
    result.sort((a, b) =>
      f.sort === "Rating"
        ? b.rating - a.rating
        : f.sort === "ETA"
          ? a.eta - b.eta
          : a.price - b.price,
    );
  return (
    <section className="stack">
      <h1>
        Explore<span>.</span>
      </h1>
      <div className="search">
        <MagnifyingGlass />
        <input
          aria-label="Search"
          placeholder="Search for dishes or restaurants"
          value={f.search}
          onChange={(e) => change("search", e.target.value)}
        />
        <button aria-expanded={panel} onClick={() => P(!panel)}>
          <SlidersHorizontal /> Filters
        </button>
      </div>
      <Categories
        names={[...new Set(dishes.map((d) => d.cuisine))]}
        current={f.cuisine}
        choose={(c) => change("cuisine", c)}
      />
      <div className="filters">
        {Object.entries({
          restaurant: restaurants.map((r) => r.id),

          sort: ["Price", "Rating", "ETA"],
          ...(panel
            ? {
                diet: ["veg", "jain", "egg", "nonveg"],
                price: ["150", "200", "300", "400", "500", "700"],
                rating: ["3", "4", "4.5"],
                spice: ["1", "2", "3", "4", "5"],
                eta: ["20", "30", "45", "60"],
              }
            : {}),
        }).map(([k, options]) => (
          <label key={k}>
            {(
              {
                price: "Max ₹",
                eta: "Max minutes",
                spice: "Min spice",
                rating: "Min stars",
              } as Record<string, string>
            )[k] || k}
            <select
              value={String(f[k as keyof typeof f])}
              onChange={(e) => change(k, e.target.value)}
            >
              <option value="">All</option>
              {options.map((x) => (
                <option value={x} key={x}>
                  {restaurants.find((r) => r.id === x)?.name || x}
                </option>
              ))}
            </select>
          </label>
        ))}
        {panel && (
          <label>
            <input
              type="checkbox"
              checked={f.open}
              onChange={(e) => change("open", e.target.checked)}
            />{" "}
            Open only
          </label>
        )}
      </div>
      {f.restaurant &&
        restaurants
          .filter((r) => r.id === f.restaurant)
          .map((r) => (
            <div className="bill" key={r.id}>
              <h2>{r.name}</h2>
              {r.cuisine} · {r.rating} stars · {r.open_hours} ·{" "}
              {r.is_open ? "Open" : "Closed"}
              <div className="choiceChips">
                <SaveButton id={r.id} kind="restaurant" />
              </div>
            </div>
          ))}
      {!active && <Recent menu={dishes} />}
      <div className="between">
        <p role="status">
          {loading
            ? "Finding dishes…"
            : result.length + " dishes matching your profile"}
        </p>
        {active && result.length > 0 && (
          <button className="link" onClick={reset}>
            Reset filters
          </button>
        )}
      </div>
      {loading ? (
        <Skeletons />
      ) : result.length ? (
        <Grid foods={result.slice(0, n)} cart={cart} />
      ) : (
        <EmptyState
          icon={<MagnifyingGlass weight="duotone" />}
          title="No dishes found"
          action={
            active ? (
              <Button onClick={reset}>Reset filters</Button>
            ) : (
              <Button onClick={() => show("Food preferences")}>
                Review preferences
              </Button>
            )
          }
        >
          {active
            ? "Try another dish or change your filters."
            : "No open kitchens match your food preferences right now."}
        </EmptyState>
      )}
      {n < result.length && (
        <Button variant="outline" onClick={() => N(n + 12)}>
          Show more
        </Button>
      )}
    </section>
  );
}
