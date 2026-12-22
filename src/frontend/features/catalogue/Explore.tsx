"use client";
import { useState } from "react";
import { SlidersHorizontal } from "@phosphor-icons/react/dist/csr/SlidersHorizontal";
import { MagnifyingGlass } from "@phosphor-icons/react/dist/csr/MagnifyingGlass";
import type { Food, Restaurant } from "@/shared/types/food";
import type { Cart } from "@/shared/types/cart";
import { Button } from "@/frontend/components/ui/Button";
import { Grid } from "./Food";
export function Explore({
  dishes,
  cart,
  restaurants,
}: {
  dishes: Food[];
  cart?: Cart;
  restaurants: Restaurant[];
}) {
  const [f, F] = useState({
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
  });
  const [panel, P] = useState(false),
    [n, N] = useState(12);
  const change = (key: string, v: string | boolean) => {
    F({ ...f, [key]: v });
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
      <div className="filters">
        {Object.entries({
          restaurant: restaurants.map((r) => r.id),
          cuisine: [...new Set(restaurants.map((r) => r.cuisine))],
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
            <div key={r.id}>
              <h2>{r.name}</h2>
              {r.cuisine} · {r.rating} stars · {r.open_hours} ·{" "}
              {r.is_open ? "Open" : "Closed"}
            </div>
          ))}
      <p>{result.length} dishes matching your profile</p>
      <Grid foods={result.slice(0, n)} cart={cart} />
      {n < result.length && (
        <Button variant="outline" onClick={() => N(n + 12)}>
          Show more
        </Button>
      )}
    </section>
  );
}
