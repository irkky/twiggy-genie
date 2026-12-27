"use client";
import Image from "next/image";
import { useState } from "react";
import { Clock } from "@phosphor-icons/react/dist/csr/Clock";
import { Star } from "@phosphor-icons/react/dist/csr/Star";
import { Plus } from "@phosphor-icons/react/dist/csr/Plus";
import { Minus } from "@phosphor-icons/react/dist/csr/Minus";
import { Storefront } from "@phosphor-icons/react/dist/csr/Storefront";
import type { Food } from "@/shared/types/food";
import type { Cart } from "@/shared/types/cart";
import { base, photo, photoCredit } from "@/frontend/utils/food-images";
import { price } from "@/frontend/utils/currency";
import { Fire } from "@phosphor-icons/react/dist/csr/Fire";
import { Sparkle } from "@phosphor-icons/react/dist/csr/Sparkle";
import { SaveButton } from "../authentication/SaveButton";
import { go, set, useUI, openMenu, openDish } from "@/frontend/store/ui-store";
import { Button } from "@/frontend/components/ui/Button";
import { useShop } from "@/frontend/hooks/useShop";
export function Photo({
  d,
  thumbnail = false,
}: {
  d: Food;
  thumbnail?: boolean;
}) {
  const [failed, setFailed] = useState<string>();
  const src = photo(d);
  return (
    <div className="photo">
      {src && failed !== src ? (
        <Image
          fill
          sizes={
            thumbnail
              ? "52px"
              : "(max-width: 600px) 55vw, (max-width: 970px) 40vw, 380px"
          }
          onError={() => setFailed(src)}
          alt=""
          src={src}
        />
      ) : (
        <div className="noPhoto" aria-hidden="true">
          <Storefront size={thumbnail ? 22 : 33} />
          {!thumbnail && d.cuisine}
        </div>
      )}
    </div>
  );
}
export function Diet({ d }: { d: Food }) {
  return (
    <span className={"diet " + d.veg_type} title={d.veg_type}>
      <span className="sr-only">{d.veg_type}</span>
    </span>
  );
}
function ask(d: Food) {
  set({ prefill: "Find " + d.name + " from " + d.restaurant });
  go("Genie");
}
export function Skeletons() {
  return (
    <div
      className="gridFood loadingFood"
      role="status"
      aria-label="Loading dishes"
    >
      {[1, 2, 3].map((i) => (
        <div key={i}>
          <div className="photo" />
          <i />
          <i />
        </div>
      ))}
    </div>
  );
}
export function Grid({
  foods,
  cart,
  badges,
  featured,
  renderAsk,
  replacement,
}: {
  foods: Food[];
  cart?: Cart;
  badges?: Map<string, string>;
  featured?: { id: string; label: string; reason: string };
  renderAsk?: (d: Food) => React.ReactNode;
  replacement?: {
    label: string;
    disabled: boolean;
    choose: (index: number) => void;
  };
}) {
  const { add, busy, editing, update } = useShop();
  const sending = useUI((s) => !!s.sending);
  return (
    <div className="gridFood">
      {foods.map((d, index) => {
        const line = cart?.items.find((x) => x.mine && x.id === d.id);
        const choice = featured?.id === d.id ? featured : undefined;
        const badge = replacement
          ? String(index + 1)
          : !d.open
            ? "Closed"
            : renderAsk
              ? choice?.label
              : badges?.get(d.id) ||
                (d.rating >= 4.8
                  ? "Top rated"
                  : d.eta <= 25
                    ? "Quick delivery"
                    : "");
        return (
          <article
            key={d.id}
            className={
              choice
                ? foods.length % 2
                  ? "genieChoice wideChoice"
                  : "genieChoice"
                : undefined
            }
          >
            <SaveButton kind="dish" id={d.id} compactName={d.name} />
            {badge && (
              <span className="dishBadge">
                {choice && <Sparkle weight="fill" />}
                {badge}
              </span>
            )}
            <button
              className="dish"
              disabled={!!replacement?.disabled}
              onClick={() =>
                replacement ? replacement.choose(index) : openDish(d)
              }
            >
              <Photo d={d} />
              <div className="dishLine">
                <Diet d={d} />
                <strong>{base(d)}</strong>
              </div>
            </button>
            <button
              className="meta menuLink"
              onClick={() => openMenu(d.restaurant_id)}
              title={"View menu · " + d.restaurant}
            >
              {d.restaurant} ·{" "}
              {d.name.match(/\((Regular|Combo|Special|Large)\)/)?.[1] ||
                d.cuisine}
            </button>
            <div className="metrics">
              <Star weight="fill" />
              {d.rating.toFixed(1)}
              <span>·</span>
              <Clock />
              {d.eta} min{" "}
              <span
                className="heat"
                aria-label={"Spice level " + d.spice_level + " of 5"}
                title={"Spice level " + d.spice_level + " of 5"}
              >
                <Fire weight="fill" />
                {d.spice_level}/5
              </span>
            </div>
            <div
              className="between"
              style={replacement ? { flexWrap: "wrap", gap: 6 } : undefined}
            >
              <b className="price">{price(d.price)}</b>
              {replacement ? (
                <button
                  type="button"
                  className="add"
                  disabled={replacement.disabled}
                  aria-label={replacement.label + " · " + d.name}
                  onClick={() => replacement.choose(index)}
                >
                  {replacement.label}
                </button>
              ) : line ? (
                <Quantity
                  label={d.name}
                  value={line.quantity}
                  removable
                  disabled={editing || (busy && cart?.group) || cart?.locked}
                  change={(quantity) =>
                    quantity
                      ? update("update_cart_item", { dish_id: d.id, quantity })
                      : update("remove_from_cart", {
                          dish_id: d.id,
                          member: line.member,
                        })
                  }
                />
              ) : (
                <button
                  disabled={!d.open || busy || cart?.locked}
                  className="add"
                  aria-label={"Add " + d.name}
                  onClick={() => add(d, cart)}
                >
                  {d.open ? (
                    <>
                      <Plus weight="bold" /> Add
                    </>
                  ) : (
                    "Closed"
                  )}
                </button>
              )}
            </div>
            {choice && <div className="choiceReason">{choice.reason}</div>}
            {replacement ? null : renderAsk ? (
              renderAsk(d)
            ) : (
              <button
                className="askGenie"
                disabled={sending}
                onClick={() => ask(d)}
              >
                <Sparkle />
                Ask Genie
              </button>
            )}
          </article>
        );
      })}
    </div>
  );
}
export function Detail({
  d,
  cart,
  children,
}: {
  d: Food;
  cart?: Cart;
  children?: React.ReactNode;
}) {
  const { add, busy, update } = useShop();
  const [q, qty] = useState(1);
  const credit = photoCredit(d);
  const sw = useUI((s) => s.sheet) === "Switch restaurant";
  return (
    <div className="stack">
      <Photo d={d} />
      <h2>
        <Diet d={d} /> {d.name}
      </h2>
      <p>
        {d.restaurant} · {d.cuisine} · {d.eta} min
      </p>
      <p>
        {d.veg_type} {d.jain_friendly ? " · Jain-friendly" : ""} · Spice{" "}
        {d.spice_level}/5 · Rating {d.rating}
      </p>
      <p>Listed allergens — {d.allergens.join(", ") || "None listed"}</p>
      <small>
        Catalogue information only. Kitchen cross-contact is unknown.
      </small>
      {!sw && children}
      {credit && (
        <small className="photoCredit">
          Photo by{" "}
          <a href={credit.source} target="_blank" rel="noopener noreferrer">
            {credit.photographer}
          </a>
          {credit.license && (
            <>
              {" "}
              ·{" "}
              <a
                href={credit.license}
                target="_blank"
                rel="noopener noreferrer"
              >
                CC BY-SA 4.0
              </a>
            </>
          )}
        </small>
      )}
      {sw ? (
        <>
          <p>
            This will clear the existing cart and start a new one from{" "}
            {d.restaurant}.
          </p>
          <Button
            disabled={busy || cart?.group}
            onClick={() => update("clear_cart", {}, () => add(d))}
          >
            {cart?.group ? "Finish the group first" : "Clear cart and add"}
          </Button>
        </>
      ) : (
        <>
          <div className="between">
            <Quantity value={q} change={qty} />
            <b>{price(q * d.price)}</b>
          </div>
          <Button
            disabled={busy || !d.open || cart?.locked}
            onClick={() => add(d, cart, q)}
          >
            {d.open ? "Add to cart" : "Closed"}
          </Button>
          <Button variant="outline" onClick={() => ask(d)}>
            Ask Genie
          </Button>
        </>
      )}
    </div>
  );
}
export function Quantity({
  value,
  change,
  disabled,
  label,
  removable,
}: {
  value: number;
  change: (x: number) => void;
  disabled?: boolean;
  label?: string;
  removable?: boolean;
}) {
  return (
    <div className="quantity">
      <button
        aria-label={
          (removable && value === 1 ? "Remove" : "Decrease quantity") +
          (label ? " " + label : "")
        }
        disabled={disabled || (!removable && value === 1)}
        onClick={() => change(value - 1)}
      >
        <Minus />
      </button>
      <b key={value}>{value}</b>
      <button
        aria-label={"Increase quantity" + (label ? " " + label : "")}
        disabled={disabled || value === 99}
        onClick={() => change(value + 1)}
      >
        <Plus />
      </button>
    </div>
  );
}
