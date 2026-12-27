"use client";
import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { MapPin } from "@phosphor-icons/react/dist/csr/MapPin";
import { Heart } from "@phosphor-icons/react/dist/csr/Heart";
import { Receipt } from "@phosphor-icons/react/dist/csr/Receipt";
import { Leaf } from "@phosphor-icons/react/dist/csr/Leaf";
import { Sparkle } from "@phosphor-icons/react/dist/csr/Sparkle";
import { CaretRight } from "@phosphor-icons/react/dist/csr/CaretRight";
import { ArrowLeft } from "@phosphor-icons/react/dist/csr/ArrowLeft";
import { SpeakerHigh } from "@phosphor-icons/react/dist/csr/SpeakerHigh";
import { SoundSettings } from "@/frontend/sound/SoundSettings";
import { useSounds } from "@/frontend/sound/effects";
import { Microphone } from "@phosphor-icons/react/dist/csr/Microphone";
import { UserCircle } from "@phosphor-icons/react/dist/csr/UserCircle";
import { SignOut } from "@phosphor-icons/react/dist/csr/SignOut";
import { api } from "@/frontend/services/api-client";
import { set, show, go, fail, useUI } from "@/frontend/store/ui-store";
import { useShop } from "@/frontend/hooks/useShop";
import { Button } from "@/frontend/components/ui/Button";
import { price } from "@/frontend/utils/currency";
import type { Order } from "@/shared/types/order";
import type { Food } from "@/shared/types/food";
import type { User } from "./profile";
import { Addresses, Preferences, dietNames } from "./Preferences";
import { Favourites } from "./Saved";
import {
  useVoiceSettings,
  toggleLanguage,
  toggleSpeech,
} from "../chat/voiceSettings";

import { initials } from "./profile";
async function logout() {
  try {
    await api("auth/sign-out", {});
    await api("logout", {});
    localStorage.removeItem("twig-thread");
    history.replaceState(null, "", "/");
    location.reload();
  } catch (e) {
    fail(e);
  }
}
function Identity({ user }: { user: User }) {
  return (
    <div className="identity">
      <span className="monogram" aria-hidden>
        {user.email ? initials(user.name) : <UserCircle />}
      </span>
      <div>
        <h3>{user.name}</h3>
        <small>{user.email || "Guest session"}</small>
      </div>
    </div>
  );
}
function Overview({ user, orders }: { user: User; orders: Order[] }) {
  const { reorder: orderAgain, busy } = useShop();
  const { profile: p, saved } = user;
  const { hi, speech } = useVoiceSettings();
  const recent = orders.find((o) => o.status === "DELIVERED");
  const count = saved?.favourites.length ?? 0;
  const hour = new Date().getHours();
  const sound = useSounds((s) => s.settings);
  const links = [
    {
      name: "Food preferences",
      icon: Leaf,
      detail: [
        dietNames[p.diet],
        price(p.budget) + " budget",
        p.allergens.length
          ? "Excludes " + p.allergens.join(", ").replaceAll("_", " ")
          : "",
      ]
        .filter(Boolean)
        .join(" · "),
    },
    {
      name: "Saved addresses",
      icon: MapPin,
      detail: p.address + ", " + p.city,
    },
    { name: "Favourites", icon: Heart, detail: "Dishes and restaurants" },
    {
      name: "My orders",
      icon: Receipt,
      detail: "Track, reorder and view receipts",
    },
    {
      name: "Genie memory",
      icon: Sparkle,
      detail: "What Genie remembers in this chat",
    },
    {
      name: "Language & voice",
      icon: Microphone,
      detail:
        (hi ? "हिन्दी" : "English") +
        " · Spoken replies " +
        (speech ? "on" : "off"),
    },
    {
      name: "Sound & notifications",
      icon: SpeakerHigh,
      detail: sound.enabled
        ? sound.theme + " · " + sound.volume + "% volume"
        : "Muted · Preview sounds",
    },
    ...(user.email
      ? [
          {
            name: "Account settings",
            icon: UserCircle,
            detail: "Edit name or switch account",
          },
        ]
      : []),
  ];
  return (
    <div className="stack">
      <div className="profileCard">
        <div className="eyebrow">
          Good {hour < 12 ? "morning" : hour < 17 ? "afternoon" : "evening"},{" "}
          {user.email ? user.name.split(" ")[0] : "food lover"}!
        </div>
        <Identity user={user} />
        {user.email ? (
          <div className="profileStats">
            <button onClick={() => go("Orders")}>
              <b>{orders.length}</b> Orders
            </button>
            <button onClick={() => show("Favourites")}>
              <b>{count}</b> Favourites
            </button>
          </div>
        ) : (
          <Button onClick={() => show("Account")}>Sign in or register</Button>
        )}
      </div>
      {recent && (
        <div className="between reorderRow">
          <div>
            <small>Order again</small>
            <b>{recent.summary.items.map((d) => d.name).join(", ")}</b>
          </div>
          <Button
            variant="outline"
            disabled={busy}
            onClick={() => orderAgain(recent)}
          >
            Reorder
          </Button>
        </div>
      )}
      <div className="accountList">
        {links.map(({ name, icon: Icon, detail }) => (
          <button
            className="accountLink"
            key={name}
            onClick={() => (name === "My orders" ? go("Orders") : show(name))}
          >
            <Icon />
            <span>
              <b>{name}</b>
              <small>{detail}</small>
            </span>
            <CaretRight />
          </button>
        ))}
      </div>
      <Button variant="ghost" onClick={logout}>
        <SignOut />
        {user.email ? "Sign out" : "End guest session"}
      </Button>
    </div>
  );
}
function Settings({ user }: { user: User }) {
  const [name, edit] = useState(user.name);
  const [saving, save] = useState(false);
  const qc = useQueryClient();
  return (
    <form
      className="stack"
      onSubmit={async (e) => {
        e.preventDefault();
        save(true);
        try {
          await api("auth/update-user", { name: name.trim() });
          await qc.invalidateQueries({ queryKey: ["user"] });
          show("Profile");
        } catch (e) {
          fail(e);
        } finally {
          save(false);
        }
      }}
    >
      <label>
        Display name
        <input
          autoComplete="name"
          value={name}
          onChange={(e) => edit(e.target.value)}
          required
          maxLength={60}
        />
      </label>
      <label>
        Email
        <input type="email" readOnly value={user.email ?? ""} />
      </label>
      <Button disabled={!name.trim() || name.trim() === user.name || saving}>
        Save name
      </Button>
      <Button type="button" variant="outline" onClick={() => show("Account")}>
        Switch account
      </Button>
    </form>
  );
}
function Voice() {
  const { hi, speech, recording } = useVoiceSettings();
  return (
    <div className="stack">
      <fieldset>
        <legend>Chat language on this device</legend>
        <div className="choiceChips">
          {["English", "हिन्दी"].map((name, i) => (
            <button
              key={name}
              aria-pressed={hi === !!i}
              disabled={recording}
              onClick={() => {
                if (hi !== !!i) toggleLanguage();
              }}
            >
              {name}
            </button>
          ))}
        </div>
      </fieldset>
      <label>
        <input type="checkbox" checked={speech} onChange={toggleSpeech} /> Read
        replies aloud
      </label>
      <small>
        Spoken replies stay on until you turn them off or reload this tab.
      </small>
    </div>
  );
}
function Memory() {
  const { thread, messages } = useUI();
  const { data, error } = useQuery({
    queryKey: ["memory", thread, messages.at(-1)?.revision],
    enabled: !!thread,
    queryFn: () =>
      api<{ taste?: { cuisine?: string; spice?: number }; nicknames: number }>(
        "conversations/" + thread + "/memory",
      ),
  });
  if (!thread)
    return (
      <p>
        Start a chat and tell Genie what you like. Your saved food preferences
        apply across chats.
      </p>
    );
  if (!data) return <p>{error?.message ?? "Checking this chat…"}</p>;
  return (
    <div className="stack">
      <h3>Current conversation</h3>
      <div className="bill">
        <div className="between">
          Cuisine<b>{data.taste?.cuisine ?? "Any"}</b>
        </div>
        <div className="between">
          Spice level<b>{data.taste?.spice ?? "Any"}</b>
        </div>
        <div className="between">
          Learned dish names<b>{data.nicknames}</b>
        </div>
      </div>
      <p>
        These preferences expire after 30 minutes of inactivity. Clearing them
        keeps your profile, order history and search limits.
      </p>
      {(data.taste || data.nicknames > 0) && (
        <Button
          variant="outline"
          onClick={() => {
            set({ prefill: "Clear my chat preferences" });
            go("Genie");
          }}
        >
          Review reset in chat
        </Button>
      )}
      <Button onClick={() => show("Food preferences")}>
        Edit saved preferences
      </Button>
    </div>
  );
}
export function ProfilePanel({
  user,
  orders,
  menu,
  section,
  browserOption,
}: {
  user: User;
  orders: Order[];
  menu: Food[];
  section: string;
  browserOption: React.ReactNode;
}) {
  if (section === "Profile") return <Overview user={user} orders={orders} />;
  return (
    <div className="stack">
      <button className="link" onClick={() => show("Profile")}>
        <ArrowLeft />
        My profile
      </button>
      {section === "Food preferences" ? (
        <>
          <Identity user={user} />
          <Preferences user={user} />
        </>
      ) : section === "Saved addresses" ? (
        <Addresses user={user} />
      ) : section === "Favourites" ? (
        <Favourites user={user} menu={menu} />
      ) : section === "Genie memory" ? (
        <Memory />
      ) : section === "Sound & notifications" ? (
        <SoundSettings>{browserOption}</SoundSettings>
      ) : section === "Language & voice" ? (
        <Voice />
      ) : (
        <Settings user={user} />
      )}
    </div>
  );
}
