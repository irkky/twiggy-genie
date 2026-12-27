"use client";
import "@/frontend/styles/profile.css";
import { SoundToggle } from "@/frontend/sound/SoundSettings";
import { mountSounds } from "@/frontend/sound/effects";
import "@/frontend/styles/checkout.css";
import "@/frontend/styles/orders.css";

import { LiveOrders } from "@/frontend/features/orders/LiveOrders";
import {
  streamLimit,
  useOrderUpdates,
} from "@/frontend/features/orders/OrderAlerts";
import {
  isActive,
  reconcileOrders,
} from "@/frontend/features/orders/orderState";
import { useEffect } from "react";
import dynamic from "next/dynamic";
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
import { CloudSlash } from "@phosphor-icons/react/dist/csr/CloudSlash";
import {
  EmptyState,
  Placeholder,
  Notice,
} from "@/frontend/components/ui/Feedback";
import "@/frontend/styles/polish.css";
import { Code } from "@phosphor-icons/react/dist/csr/Code";
import type { Food, Restaurant } from "@/shared/types/food";
import type { Cart } from "@/shared/types/cart";
import type { Message } from "@/shared/types/message";
import type { Order } from "@/shared/types/order";
import { api } from "@/frontend/services/api-client";
import { useUI, go, set, show, reportError } from "@/frontend/store/ui-store";
import { price } from "@/frontend/utils/currency";
import { usePendingCart } from "@/frontend/hooks/cartQueue";
import {
  start,
  menuKey,
  type Bootstrap,
  type User,
} from "@/frontend/features/authentication/profile";
import { Button } from "@/frontend/components/ui/Button";
import { Sheet } from "@/frontend/components/ui/Sheet";
import { sections, initials } from "@/frontend/features/authentication/profile";

import {
  SaveButton,
  SavedContext,
} from "@/frontend/features/authentication/SaveButton";
import "@/frontend/styles/discovery.css";
import { useVoiceSettings } from "@/frontend/features/chat/voiceSettings";
import { History } from "@/frontend/features/chat/ChatHistory";
import { Basket } from "@/frontend/features/cart/Basket";

import { OrderCard } from "@/frontend/features/orders/OrderCard";
import { Detail, Grid } from "@/frontend/features/catalogue/Food";
import { Mark } from "@/frontend/components/illustrations/BrandMark";
import { Chat } from "@/frontend/features/chat/Chat";
const OrderHistory = dynamic(
  () =>
    import("@/frontend/features/orders/OrderHistory").then(
      (m) => m.OrderHistory,
    ),
  { loading: () => <Placeholder label="Loading panel" /> },
);
const OrderSuccess = dynamic(
  () =>
    import("@/frontend/features/orders/OrderSuccess").then(
      (m) => m.OrderSuccess,
    ),
  { loading: () => <Placeholder label="Loading panel" /> },
);
const Checkout = dynamic(
  () => import("@/frontend/features/checkout/Checkout").then((m) => m.Checkout),
  { loading: () => <Placeholder label="Loading panel" /> },
);
const ProfilePanel = dynamic(
  () =>
    import("@/frontend/features/authentication/ProfilePanel").then(
      (m) => m.ProfilePanel,
    ),
  { loading: () => <Placeholder label="Loading panel" /> },
);
const Playground = dynamic(
  () =>
    import("@/frontend/features/playground/MCPPlayground").then(
      (m) => m.Playground,
    ),
  { loading: () => <Placeholder label="Loading playground" /> },
);
const Explore = dynamic(
  () => import("@/frontend/features/catalogue/Explore").then((m) => m.Explore),
  { loading: () => <Placeholder label="Loading explore" /> },
);
const Account = dynamic(
  () =>
    import("@/frontend/features/authentication/Account").then((m) => m.Account),
  { loading: () => <Placeholder label="Loading account" /> },
);
const Group = dynamic(
  () => import("@/frontend/features/groups/Group").then((m) => m.Group),
  { loading: () => <Placeholder label="Loading group" /> },
);
const nav = {
  Genie: ChatCircleDots,
  Explore: Compass,
  Orders: Receipt,
  Group: UsersThree,
};
const emptyOrders: Order[] = [];
export function Home() {
  const qc = useQueryClient();
  const { page, sheet, trackingId, notice, selected, restaurant, chatSession } =
    useUI();
  const user = useQuery({
    queryKey: ["user"],
    queryFn: async () => {
      if (qc.getQueryData(["user"])) return api<User>("profile");
      const initial = await api<Bootstrap>("bootstrap", start);
      qc.setQueryData(["cart"], initial.cart);
      return initial.user;
    },
  });
  const ready = !!user.data;
  const pending = usePendingCart((s) => s.cart);
  const basket = useQuery({
    queryKey: ["cart"],
    enabled: ready,
    queryFn: async () => (await api<{ cart: Cart }>("cart")).cart,
    refetchInterval: (q) => (!pending && q.state.data?.group ? 3500 : false),
  });
  const cart = pending ?? basket.data;
  const profile = user.data?.profile ?? start;
  const catalog = useQuery({
    queryKey: menuKey(profile, !!cart?.group),
    enabled: ready,
    queryFn: ({ signal }) =>
      api<{ restaurants: Restaurant[]; dishes: Food[] }>(
        "restaurants?limit=500&open_only=false",
        undefined,
        "GET",
        signal,
      ),
  });
  const orders = useQuery({
    queryKey: ["orders"],
    enabled: ready && (page === "Orders" || !!catalog.data || !!sheet),
    queryFn: async () => (await api<{ orders: Order[] }>("orders")).orders,
    structuralSharing: (old, next) =>
      reconcileOrders(old as Order[] | undefined, next as Order[]),
    refetchInterval: (q) => {
      const count = q.state.data?.filter(isActive).length ?? 0;
      return count > streamLimit ||
        (count && typeof EventSource === "undefined")
        ? 4000
        : count
          ? 12000
          : false;
    },
  });

  const list = orders.data ?? emptyOrders;
  const placedId = useUI((s) => s.justPlaced);
  const placed = list.find(
    (o) => o.order_id === placedId && o.status !== "CANCELLED",
  );
  const active = list.filter(isActive);
  const tracking = list.find((o) => o.order_id === trackingId);
  const { settings, notifications, browserOption } = useOrderUpdates(
    orders.data,
  );
  useEffect(mountSounds, []);
  useEffect(() => {
    useVoiceSettings.setState({
      hi: localStorage.getItem("twig-lang") === "hi-IN",
    });
    if (!ready) return;
    const qs = new URLSearchParams(location.search);
    const sync = (event?: HashChangeEvent) => {
      const section = location.hash.slice(1);
      set({
        page: new URLSearchParams(location.search).has("join")
          ? "Group"
          : Object.hasOwn(nav, section)
            ? section
            : "Genie",
        // Loading the profile must not dismiss an already open settings sheet.
        ...(event ? { sheet: "" } : {}),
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
        .catch(reportError);
    return () => window.removeEventListener("hashchange", sync);
  }, [ready]);
  const who: User = user.data || { name: "Guest", profile: start };

  const error =
    user.error ||
    catalog.error ||
    basket.error ||
    (page === "Orders" && !orders.data ? orders.error : null);
  const menu = catalog.data?.dishes || [];
  const wide = basket.isPending ? (
    <Placeholder label="Loading cart" />
  ) : basket.error ? null : (
    <Basket cart={cart} menu={menu} />
  );
  const count = cart?.items.reduce((n, d) => n + d.quantity, 0) ?? 0;
  const alert = notice && <Notice notice={notice} />;
  return (
    <SavedContext.Provider value={who.saved}>
      <button
        className="skipMain"
        onClick={() => document.querySelector("main")?.focus()}
      >
        Skip to main content
      </button>
      <header className="top">
        <div className="wrap topInner">
          <button className="logo" onClick={() => go("Genie")}>
            <Mark />
            Twiggy<span>Genie</span>
          </button>
          <nav aria-label="Main">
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
              disabled={!ready || !!pending}
              onClick={() => show("Saved addresses")}
            >
              <MapPin weight="fill" />
              {profile.city}
              <CaretDown weight="bold" />
            </button>
            <SoundToggle />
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
        <main tabIndex={-1}>
          {error ? (
            <EmptyState
              icon={<CloudSlash weight="duotone" />}
              title="Couldn’t load your table."
              action={
                <Button
                  onClick={() => {
                    for (const query of [user, catalog, basket, orders])
                      if (query.isError) void query.refetch();
                  }}
                >
                  Retry
                </Button>
              }
            >
              <span role="alert">{error.message}</span>
            </EmptyState>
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
              {placed ? (
                <OrderSuccess order={placed}>{settings}</OrderSuccess>
              ) : (
                <h1>
                  Your orders<span>.</span>
                </h1>
              )}
              {orders.error && orders.data && (
                <div role="status">
                  Updates paused. Showing the last known status.{" "}
                  <button
                    className="link"
                    onClick={() => void orders.refetch()}
                  >
                    Refresh orders
                  </button>
                </div>
              )}
              {!placed && settings}
              {placed ? null : orders.isPending ? (
                <Placeholder label="Loading orders" />
              ) : list.length ? (
                <OrderHistory orders={list} />
              ) : (
                <EmptyState
                  icon={<Receipt weight="duotone" />}
                  title="No orders yet"
                  action={
                    <Button onClick={() => go("Explore")}>
                      Browse the menu
                    </Button>
                  }
                >
                  After checkout, track your simulated delivery here and reorder
                  your favourites.
                </EmptyState>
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
      {!sheet && page !== "Orders" && active.length > 0 ? (
        <LiveOrders orders={active} count={count} />
      ) : (
        !sheet &&
        cart &&
        count > 0 && (
          <button className="cartDock" onClick={() => show("Your cart")}>
            <span>
              <Bag weight="fill" /> {count} {count === 1 ? "item" : "items"} ·{" "}
              {price(cart.total)}
            </span>
            <strong>View cart →</strong>
          </button>
        )
      )}
      {!sheet && notifications}
      {!sheet && alert}
      {sheet && (
        <Sheet title={sheet} close={() => show("")}>
          {sections.includes(sheet) ? (
            <ProfilePanel
              key={sheet}
              user={who}
              section={sheet}
              browserOption={browserOption}
              orders={list}
              menu={menu}
            />
          ) : sheet === "Track order" ? (
            tracking ? (
              <OrderCard key={tracking.order_id} o={tracking} />
            ) : (
              <p>This order is no longer in your recent orders.</p>
            )
          ) : sheet === "Your cart" ? (
            wide
          ) : sheet === "Account" ? (
            <Account />
          ) : sheet === "Conversations" ? (
            <History />
          ) : sheet === "MCP Playground" ? (
            <Playground profile={profile} />
          ) : sheet === "Review order" && cart ? (
            <Checkout cart={cart} menu={menu} profile={profile} />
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
