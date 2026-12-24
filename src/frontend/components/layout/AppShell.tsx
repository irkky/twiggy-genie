"use client";
import "@/frontend/styles/profile.css";
import "@/frontend/styles/checkout.css";
import { useEffect } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { ChatCircleDots } from "@phosphor-icons/react/dist/csr/ChatCircleDots";
import { Compass } from "@phosphor-icons/react/dist/csr/Compass";
import { Receipt } from "@phosphor-icons/react/dist/csr/Receipt";
import { UsersThree } from "@phosphor-icons/react/dist/csr/UsersThree";
import { MapPin } from "@phosphor-icons/react/dist/csr/MapPin";
import { CaretDown } from "@phosphor-icons/react/dist/csr/CaretDown";
import { Moon } from "@phosphor-icons/react/dist/csr/Moon";
import { Sun } from "@phosphor-icons/react/dist/csr/Sun";
import { UserCircle } from "@phosphor-icons/react/dist/csr/UserCircle";
import { Bag } from "@phosphor-icons/react/dist/csr/Bag";
import { SlidersHorizontal } from "@phosphor-icons/react/dist/csr/SlidersHorizontal";
import { Leaf } from "@phosphor-icons/react/dist/csr/Leaf";
import { X } from "@phosphor-icons/react/dist/csr/X";
import { Code } from "@phosphor-icons/react/dist/csr/Code";
import type { Food, Restaurant } from "@/shared/types/food";
import type { Cart } from "@/shared/types/cart";
import type { Message } from "@/shared/types/message";
import type { Order } from "@/shared/types/order";
import { api } from "@/frontend/services/api-client";
import { useUI, go, set, show, fail } from "@/frontend/store/ui-store";
import { price } from "@/frontend/utils/currency";
import { start, type User } from "@/frontend/features/authentication/profile";
import { Button } from "@/frontend/components/ui/Button";
import { Sheet } from "@/frontend/components/ui/Sheet";
import {
  ProfilePanel,
  sections,
  initials,
} from "@/frontend/features/authentication/ProfilePanel";
import {
  SaveButton,
  SavedContext,
} from "@/frontend/features/authentication/SaveButton";
import "@/frontend/styles/discovery.css";
import { useVoiceSettings } from "@/frontend/features/chat/voiceSettings";
import { Account } from "@/frontend/features/authentication/Account";
import { History } from "@/frontend/features/chat/ChatHistory";
import { Group } from "@/frontend/features/groups/Group";
import { Playground } from "@/frontend/features/playground/MCPPlayground";
import { Basket } from "@/frontend/features/cart/Basket";
import { Checkout } from "@/frontend/features/checkout/Checkout";
import { OrderCard } from "@/frontend/features/orders/OrderCard";
import { Detail, Grid } from "@/frontend/features/catalogue/Food";
import { Explore } from "@/frontend/features/catalogue/Explore";
import { Mark } from "@/frontend/components/illustrations/BrandMark";
import { Chat } from "@/frontend/features/chat/Chat";
const nav = {
  Genie: ChatCircleDots,
  Explore: Compass,
  Orders: Receipt,
  Group: UsersThree,
};
export function Home() {
  const qc = useQueryClient();
  const { page, sheet, notice, selected, restaurant, chatSession } = useUI();
  const user = useQuery({
    queryKey: ["user"],
    queryFn: async () => {
      const r = await fetch("/api/profile");
      if (r.status === 401) {
        await api("demo", start);
        return api<User>("profile");
      }
      if (!r.ok) throw Error("Unable to open your profile.");
      return (await r.json()) as User;
    },
  });
  const ready = !!user.data;
  const catalog = useQuery({
    queryKey: ["menu"],
    enabled: ready,
    queryFn: () =>
      api<{ restaurants: Restaurant[]; dishes: Food[] }>(
        "restaurants?limit=500&open_only=false",
      ),
  });
  const basket = useQuery({
    queryKey: ["cart"],
    enabled: ready,
    queryFn: async () => (await api<{ cart: Cart }>("cart")).cart,
    refetchInterval: (q) => (q.state.data?.group ? 3500 : false),
  });
  const orders = useQuery({
    queryKey: ["orders"],
    enabled: ready,
    queryFn: async () => (await api<{ orders: Order[] }>("orders")).orders,
    refetchInterval: (q) =>
      q.state.data?.some((o) => !["CANCELLED", "DELIVERED"].includes(o.status))
        ? 12000
        : false,
  });
  const cart = basket.data;
  const list = orders.data || [];
  const active = list.find(
    (o) => !["DELIVERED", "CANCELLED"].includes(o.status),
  )?.order_id;
  useEffect(() => {
    if (!active) return;
    const s = new EventSource("/api/orders/" + active + "/stream");
    s.onmessage = (e) => {
      const o = JSON.parse(e.data) as Order;
      qc.setQueryData<Order[]>(["orders"], (old) =>
        old?.map((x) => (x.order_id === active ? o : x)),
      );
      if (["DELIVERED", "CANCELLED"].includes(o.status)) s.close();
    };
    return () => s.close();
  }, [active, qc]);
  useEffect(() => {
    useVoiceSettings.setState({
      hi: localStorage.getItem("twig-lang") === "hi-IN",
    });
    document.documentElement.dataset.theme =
      localStorage.getItem("twig-theme") || "light";
    if (!ready) return;
    const qs = new URLSearchParams(location.search);
    const sync = () => {
      const section = location.hash.slice(1);
      set({
        page: new URLSearchParams(location.search).has("join")
          ? "Group"
          : Object.hasOwn(nav, section)
            ? section
            : "Genie",
        sheet: "",
      });
    };
    sync();
    window.addEventListener("hashchange", sync);
    if (qs.has("profile")) {
      show("Food preferences");
      history.replaceState(null, "", "/");
    }
    const saved = localStorage.getItem("twig-thread");
    const session = useUI.getState().chatSession;
    if (saved)
      api<Message[]>("conversations/" + saved)
        .then((messages) => {
          if (
            messages.length &&
            useUI.getState().chatSession === session &&
            !useUI.getState().messages.length
          )
            set({ thread: saved, messages });
        })
        .catch(fail);
    return () => window.removeEventListener("hashchange", sync);
  }, [ready]);
  useEffect(() => {
    if (notice) {
      const t = setTimeout(() => set({ notice: "" }), 4500);
      return () => clearTimeout(t);
    }
  }, [notice]);
  const who: User = user.data || { name: "Guest", profile: start };
  const profile = who.profile;
  const error = user.error || catalog.error || basket.error || orders.error;
  const menu = catalog.data?.dishes || [];
  const wide = <Basket cart={cart} menu={menu} />;
  const count = cart?.items.reduce((n, d) => n + d.quantity, 0) ?? 0;
  const alert = notice && (
    <button
      className="notice"
      role="status"
      onClick={() => set({ notice: "" })}
    >
      {notice}
      <X />
    </button>
  );
  return (
    <SavedContext.Provider value={who.saved}>
      <header className="top">
        <div className="wrap topInner">
          <button className="logo" onClick={() => go("Genie")}>
            <Mark />
            Twiggy<span>Genie</span>
          </button>
          <nav>
            {Object.entries(nav).map(([name, Icon]) => (
              <button
                key={name}
                className={page === name ? "active" : ""}
                onClick={() => go(name)}
                aria-current={page === name ? "page" : undefined}
              >
                <Icon weight={page === name ? "fill" : "regular"} />
                {name}
              </button>
            ))}
          </nav>
          <div className="topRight">
            <button
              className="location"
              onClick={() => show("Saved addresses")}
            >
              <MapPin weight="fill" />
              {profile.city}
              <CaretDown weight="bold" />
            </button>
            <button
              className="icon themeToggle"
              aria-label="Toggle dark mode"
              title="Toggle dark mode"
              onClick={() => {
                const root = document.documentElement;
                const theme = root.dataset.theme === "dark" ? "light" : "dark";
                root.dataset.theme = theme;
                localStorage.setItem("twig-theme", theme);
              }}
            >
              <Moon className="moon" />
              <Sun className="sun" />
            </button>
            <button
              className="icon avatar"
              aria-label="Profile and preferences"
              onClick={() => show("Profile")}
            >
              {who.email ? (
                <b>{initials(who.name)}</b>
              ) : (
                <UserCircle size={30} />
              )}
            </button>
            <button
              className="icon mobileCart"
              aria-label="Open cart"
              onClick={() => show("Your cart")}
            >
              <Bag />
              {!!cart?.items.length && <b>{count}</b>}
            </button>
          </div>
        </div>
      </header>
      <div className="wrap columns">
        <main>
          {error ? (
            <div className="stack">
              <h2>Couldn’t load your table.</h2>
              <p>{error.message}</p>
              <Button onClick={() => location.reload()}>Retry</Button>
            </div>
          ) : page === "Genie" ? (
            <Chat
              key={chatSession}
              cart={cart}
              menu={menu}
              orders={list}
              user={who}
              loading={catalog.isPending}
              ready={ready}
            />
          ) : page === "Explore" ? (
            <Explore
              loading={catalog.isPending}
              dishes={menu}
              cart={cart}
              restaurants={catalog.data?.restaurants || []}
            />
          ) : page === "Group" ? (
            <Group cart={cart} />
          ) : (
            <section className="stack">
              <h1>
                Your orders<span>.</span>
              </h1>
              {list.length ? (
                list.map((o) => <OrderCard key={o.order_id} o={o} />)
              ) : (
                <>
                  <p>
                    No orders yet. Your simulated deliveries will appear here.
                  </p>
                  <Button onClick={() => go("Explore")}>Explore dishes</Button>
                </>
              )}
            </section>
          )}
          <button
            className="devlink mobileDeveloper"
            onClick={() => show("MCP Playground")}
          >
            <Code /> MCP Playground
          </button>
        </main>
        <aside>
          {wide}
          <button className="prefs" onClick={() => show("Food preferences")}>
            <span className="between">
              <b>Food preferences</b>
              <SlidersHorizontal />
            </span>
            <span className="row">
              <Leaf weight="fill" />
              {profile.diet === "veg"
                ? "Vegetarian"
                : profile.diet === "nonveg"
                  ? "Non-vegetarian"
                  : profile.diet}{" "}
              <i /> {price(profile.budget)} budget
            </span>
            {!!profile.allergens.length && (
              <small>Excludes {profile.allergens.join(", ")}</small>
            )}
          </button>
          <button className="devlink" onClick={() => show("MCP Playground")}>
            <Code /> MCP Playground
          </button>
        </aside>
      </div>
      {!sheet && cart && count > 0 && (
        <button className="cartDock" onClick={() => show("Your cart")}>
          <span>
            <Bag weight="fill" /> {count} {count === 1 ? "item" : "items"} ·{" "}
            {price(cart.total)}
          </span>
          <strong>View cart →</strong>
        </button>
      )}
      {!sheet && alert}
      {sheet && (
        <Sheet title={sheet} close={() => show("")}>
          {sections.includes(sheet) ? (
            <ProfilePanel
              key={sheet}
              user={who}
              section={sheet}
              orders={list}
              menu={menu}
            />
          ) : sheet === "Your cart" ? (
            wide
          ) : sheet === "Account" ? (
            <Account />
          ) : sheet === "Conversations" ? (
            <History />
          ) : sheet === "MCP Playground" ? (
            <Playground profile={profile} />
          ) : sheet === "Review order" && cart ? (
            <Checkout key={cart.version} cart={cart} />
          ) : sheet === "Restaurant menu" ? (
            <div className="stack">
              <h3>
                {menu.find((d) => d.restaurant_id === restaurant)?.restaurant}
              </h3>
              {restaurant && (
                <div className="choiceChips">
                  <SaveButton kind="restaurant" id={restaurant} />
                </div>
              )}
              <Grid
                foods={menu.filter((d) => d.restaurant_id === restaurant)}
                cart={cart}
              />
            </div>
          ) : selected ? (
            <Detail d={selected} cart={cart}>
              <div className="choiceChips">
                <SaveButton kind="dish" id={selected.id} saved={who.saved} />
                <SaveButton
                  kind="restaurant"
                  id={selected.restaurant_id}
                  saved={who.saved}
                />
              </div>
            </Detail>
          ) : null}
          {alert}
        </Sheet>
      )}
    </SavedContext.Provider>
  );
}
