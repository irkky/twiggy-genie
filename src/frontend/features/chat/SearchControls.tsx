import { useEffect, useRef, useState } from "react";
import { PencilSimple } from "@phosphor-icons/react/dist/csr/PencilSimple";
import { Sparkle } from "@phosphor-icons/react/dist/csr/Sparkle";
import { LockSimple } from "@phosphor-icons/react/dist/csr/LockSimple";
import { show } from "@/frontend/store/ui-store";
import type { Food } from "@/shared/types/food";
import type { SearchContext } from "@/shared/types/message";
import type { SearchControl } from "@/shared/schemas/chat";

type Actions = {
  hi: boolean;
  disabled: boolean;
  apply: (action: SearchControl, dish?: string) => void;
};
type Field = Exclude<SearchControl["kind"], "dish">;
const diets = {
  veg: ["Veg only", "सिर्फ़ शाकाहारी"],
  jain: ["Jain", "जैन"],
  eggetarian: ["Eggetarian", "अंडा सहित"],
  nonveg: ["All diets", "सभी आहार"],
};

export function useLiveSearch(search?: SearchContext) {
  const [expired, expire] = useState<number>();
  const until = search?.until;
  useEffect(() => {
    if (!until) return;
    const timer = setTimeout(
      () => expire(until),
      Math.max(0, until - Date.now()),
    );
    return () => clearTimeout(timer);
  }, [until]);
  return until && until !== expired ? search : undefined;
}

export function SearchControls({
  search,
  hi,
  disabled,
  apply,
}: { search: SearchContext } & Actions) {
  const [field, edit] = useState<Field>();
  const tr = (en: string, hindi: string) => (hi ? hindi : en);
  const { budget, each, eta, spice, focus } = search;
  const labels = {
    budget: tr("Total budget", "कुल बजट"),
    each: tr("Per dish", "प्रति डिश"),
    eta: tr("Delivery time", "डिलीवरी समय"),
    spice: tr("Spice level", "तीखापन"),
  };
  function chip(key: Field, label: string, active = true) {
    return (
      <button
        type="button"
        aria-expanded={field === key}
        className={active ? "" : "unset"}
        aria-label={labels[key] + " · " + label}
        disabled={disabled}
        onClick={() => edit(field === key ? undefined : key)}
      >
        {label}
        <PencilSimple />
      </button>
    );
  }
  return (
    <div
      className="searchControls"
      onKeyDown={(e) => {
        if (e.key === "Escape") edit(undefined);
      }}
    >
      {focus && (
        <div className="searchFocus">
          <b>{tr("In focus", "अभी चर्चा में")}</b> {focus.name} ·{" "}
          {focus.restaurant}
        </div>
      )}
      <div
        className="filterRow"
        role="group"
        aria-label={tr("Current search", "मौजूदा खोज")}
      >
        <button
          type="button"
          disabled={disabled}
          title={tr("Food preferences", "खाने की पसंद")}
          onClick={() => show("Food preferences")}
        >
          <LockSimple />
          {diets[search.diet][hi ? 1 : 0]}
        </button>
        {chip("budget", "≤ ₹" + budget)}
        {each != null && chip("each", "≤ ₹" + each + tr(" each", " प्रति"))}
        {chip(
          "spice",
          spice === "mild"
            ? tr("Mild", "हल्का")
            : spice === "spicy"
              ? tr("Spicy", "तीखा")
              : tr("Spice", "तीखापन"),
          !!spice,
        )}
        {chip(
          "eta",
          eta != null
            ? "≤ " + eta + tr(" min", " मिनट")
            : tr("Delivery", "समय"),
          eta != null,
        )}
        {search.excluded.map((x) => (
          <span key={x}>
            <LockSimple />
            {tr("No ", "बिना ") + x.replaceAll("_", " ")}
          </span>
        ))}
      </div>
      {field && (
        <form
          key={field}
          className="editFilter"
          onSubmit={(e) => {
            e.preventDefault();
            if (field === "spice") return;
            const value = Number(new FormData(e.currentTarget).get("value"));
            apply({ kind: field, value });
          }}
        >
          {field === "spice" ? (
            <>
              {(["mild", "spicy", "any"] as const).map((value, i) => (
                <button
                  key={value}
                  type="button"
                  disabled={disabled || (spice ?? "any") === value}
                  onClick={() => apply({ kind: "spice", value })}
                >
                  {tr(
                    ["Mild", "Spicy", "Any spice"][i],
                    ["हल्का", "तीखा", "कोई भी"][i],
                  )}
                </button>
              ))}
            </>
          ) : (
            <>
              <label>
                {labels[field]} {field !== "eta" ? "₹" : ""}
                <input
                  type="number"
                  inputMode="numeric"
                  name="value"
                  required
                  min={1}
                  max={field === "eta" ? 240 : 100000}
                  defaultValue={search[field] ?? 30}
                />
                {field === "eta" && tr(" min", " मिनट")}
              </label>
              <button disabled={disabled} type="submit">
                {tr("Apply", "लागू करें")}
              </button>
              {field === "eta" && eta != null && (
                <button
                  type="button"
                  disabled={disabled}
                  onClick={() => apply({ kind: "eta", value: null })}
                >
                  {tr("Any time", "कभी भी")}
                </button>
              )}
            </>
          )}
          <button type="button" onClick={() => edit(undefined)}>
            {tr("Cancel", "रद्द करें")}
          </button>
        </form>
      )}
    </div>
  );
}

export function DishQuestions({
  food,
  apply,
  disabled,
  hi,
}: Actions & { food: Food }) {
  const [open, toggle] = useState(false);
  const panel = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (open) panel.current?.scrollIntoView({ block: "nearest" });
  }, [open]);
  return (
    <div
      className="dishQuestions"
      onKeyDown={(e) => {
        if (e.key === "Escape") toggle(false);
      }}
    >
      <button
        type="button"
        className="askGenie"
        disabled={disabled}
        aria-expanded={open}
        onClick={() => toggle(!open)}
      >
        <Sparkle />
        {hi ? "जीनी से पूछें" : "Ask Genie"}
      </button>
      {open && (
        <div ref={panel} role="group" aria-label={food.name}>
          {(["details", "spice", "allergens"] as const).map((question, i) => (
            <button
              key={question}
              type="button"
              disabled={disabled}
              onClick={() =>
                apply({ kind: "dish", id: food.id, question }, food.name)
              }
            >
              {
                (hi
                  ? ["डिश की जानकारी", "कितना तीखा है?", "एलर्जेन देखें"]
                  : ["Dish details", "How spicy?", "Listed allergens"])[i]
              }
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
