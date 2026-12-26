import { useState } from "react";
import { MagnifyingGlass } from "@phosphor-icons/react/dist/csr/MagnifyingGlass";
import type { Order } from "@/shared/types/order";
import { stages } from "@/shared/constants/order";
import { OrderCard } from "./OrderCard";
import { filterOrders, isActive, statusNames } from "./orderState";

export function OrderHistory({ orders }: { orders: Order[] }) {
  const [query, search] = useState("");
  const [status, filter] = useState("");
  const visible = filterOrders(orders, query, status);
  const reset = () => {
    search("");
    filter("");
  };
  return (
    <>
      <div className="orderFilters">
        <label>
          <MagnifyingGlass aria-hidden />
          <input
            type="search"
            aria-label="Search orders"
            placeholder="Dish, restaurant or order ID"
            value={query}
            onChange={(e) => search(e.target.value)}
          />
        </label>
        <select
          aria-label="Order status"
          value={status}
          onChange={(e) => filter(e.target.value)}
        >
          <option value="">All statuses</option>
          {stages.map((stage) => (
            <option key={stage} value={stage}>
              {statusNames[stage]}
            </option>
          ))}
        </select>
        {(query || status) && (
          <button className="link" onClick={reset}>
            Reset
          </button>
        )}
      </div>
      {visible.length === 0 && (
        <p role="status">
          No matching orders. Try a different search or reset the filters.
        </p>
      )}
      {[true, false].map((active) => {
        const group = visible.filter((o) => isActive(o) === active);
        return group.length ? (
          <section className="stack orderGroup" key={String(active)}>
            <h2>
              {active ? "Active" : "Past"} orders <small>{group.length}</small>
            </h2>
            {group.map((o) => (
              <OrderCard o={o} key={o.order_id} history />
            ))}
          </section>
        ) : null;
      })}
    </>
  );
}
