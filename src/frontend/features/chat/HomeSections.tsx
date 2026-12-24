import { useQuery } from "@tanstack/react-query";
import { ArrowCounterClockwise } from "@phosphor-icons/react/dist/csr/ArrowCounterClockwise";
import { ChatCircleDots } from "@phosphor-icons/react/dist/csr/ChatCircleDots";
import { api } from "@/frontend/services/api-client";
import { fail, show } from "@/frontend/store/ui-store";
import { useShop } from "@/frontend/hooks/useShop";
import { price } from "@/frontend/utils/currency";
import { Grid } from "../catalogue/Food";
import { Recent } from "../catalogue/Discovery";
import { resume } from "./ChatHistory";
import type { usePicks } from "./usePicks";
import type { Cart } from "@/shared/types/cart";
import type { Food } from "@/shared/types/food";

export function HomeSections({
  sections,
  cart,
  menu,
  hi,
  canResume,
  children,
}: {
  sections: ReturnType<typeof usePicks>;
  cart?: Cart;
  menu: Food[];
  hi: boolean;
  canResume: boolean;
  children: React.ReactNode;
}) {
  const { update, busy } = useShop();
  const { data } = useQuery({
    queryKey: ["chats", ""],
    queryFn: () =>
      api<{ id: string; title: string; updated: string; pinned: boolean }[]>(
        "conversations",
      ),
    staleTime: 30000,
  });
  const latest = data?.length
    ? data.reduce((a, b) => (a.updated > b.updated ? a : b))
    : undefined;
  const { reorder, budget, weather } = sections;
  const tr = (en: string, hindi: string) => (hi ? hindi : en);
  const headings = {
    inCart: tr("In your cart", "आपके कार्ट में"),
    similar: tr("Based on your last order", "पिछले ऑर्डर जैसा"),
    seasonal:
      weather === "rain"
        ? tr("Rainy-day picks", "बारिश के लिए")
        : weather === "hot"
          ? tr("For a hot day", "गर्मी के लिए")
          : tr("Cold-weather picks", "ठंड के लिए"),
    fast: tr("Within 30 minutes", "30 मिनट के अंदर"),
    value: tr("Within your budget", "आपके बजट में") + " · " + price(budget),
  };
  return (
    <>
      {(latest || reorder) && (
        <div className="homeShortcuts">
          {latest && (
            <button
              disabled={!canResume}
              onClick={() => resume(latest.id).catch(fail)}
            >
              <ChatCircleDots />
              <span>
                {tr("Continue chat", "बातचीत जारी रखें")}
                <small>{latest.title}</small>
              </span>
            </button>
          )}
          {reorder && (
            <button
              disabled={busy}
              onClick={() =>
                update("reorder", { order_id: reorder.order_id }, () =>
                  show("Your cart"),
                )
              }
            >
              <ArrowCounterClockwise />
              <span>
                {tr("Order again", "दोबारा मँगाएँ")}
                <small>
                  {reorder.summary.items.map((x) => x.name).join(", ")}
                </small>
              </span>
            </button>
          )}
        </div>
      )}
      {children}
      <Recent restaurants menu={menu} hi={hi} />
      {(["inCart", "similar", "seasonal", "fast", "value"] as const).map(
        (key) =>
          sections[key].length ? (
            <section className="homeRow" key={key}>
              <h2>{headings[key]}</h2>
              <Grid foods={sections[key]} cart={cart} />
            </section>
          ) : null,
      )}
    </>
  );
}
