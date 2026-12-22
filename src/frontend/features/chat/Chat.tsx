"use client";
import { useState, useEffect, useRef } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { ArrowUp } from "@phosphor-icons/react/dist/csr/ArrowUp";
import { ArrowRight } from "@phosphor-icons/react/dist/csr/ArrowRight";
import { Microphone } from "@phosphor-icons/react/dist/csr/Microphone";
import { ClockCounterClockwise } from "@phosphor-icons/react/dist/csr/ClockCounterClockwise";
import { Plus } from "@phosphor-icons/react/dist/csr/Plus";
import { Fire } from "@phosphor-icons/react/dist/csr/Fire";
import { Leaf } from "@phosphor-icons/react/dist/csr/Leaf";
import { CookingPot } from "@phosphor-icons/react/dist/csr/CookingPot";
import { Sparkle } from "@phosphor-icons/react/dist/csr/Sparkle";
import { SpeakerHigh } from "@phosphor-icons/react/dist/csr/SpeakerHigh";
import { SpeakerSlash } from "@phosphor-icons/react/dist/csr/SpeakerSlash";
import { CheckCircle } from "@phosphor-icons/react/dist/csr/CheckCircle";
import { Stop } from "@phosphor-icons/react/dist/csr/Stop";
import type { Food } from "@/shared/types/food";
import type { Cart } from "@/shared/types/cart";
import type { Message } from "@/shared/types/message";
import type { Order } from "@/shared/types/order";
import { useUI, go, set, show, fail, fresh } from "@/frontend/store/ui-store";
import { base, photo } from "@/frontend/utils/food-images";
import type { User } from "@/frontend/features/authentication/profile";
import { Button } from "@/frontend/components/ui/Button";
import { OrderCard } from "@/frontend/features/orders/OrderCard";
import { ReceiptView } from "@/frontend/features/checkout/ReceiptView";
import { Grid } from "@/frontend/features/catalogue/Food";
import { Genie } from "@/frontend/components/illustrations/Genie";
import { Mark } from "@/frontend/components/illustrations/BrandMark";
import { Waveform } from "./Waveform";
function picks(menu: Food[], budget: number) {
  const hour = Number(
    new Intl.DateTimeFormat("en-GB", {
      timeZone: "Asia/Kolkata",
      hour: "2-digit",
      hourCycle: "h23",
    }).format(new Date()),
  );
  const names =
    hour >= 5 && hour < 11
      ? ["Masala Dosa", "Idli Sambar", "Aloo Paratha"]
      : hour >= 16 && hour < 19
        ? ["Pav Bhaji", "Chilli Paneer", "Pani Puri"]
        : hour >= 23 || hour < 5
          ? ["Masala Dosa", "Chilli Paneer", "Gulab Jamun"]
          : ["Kadai Paneer", "Mysore Masala Dosa", "Veg Hakka Noodles"];
  const options = menu.filter((d) => d.open && d.price <= budget && photo(d));
  const out: Food[] = [];
  for (const d of [
    ...names.map((n) => options.find((d) => base(d) === n)),
    ...options,
  ]) {
    if (d && !out.some((x) => base(x) === base(d))) out.push(d);
    if (out.length === 3) break;
  }
  return out;
}
export function Chat({
  menu,
  cart,
  orders,
  user,
  ready,
}: {
  menu: Food[];
  cart?: Cart;
  orders: Order[];
  user: User;
  ready: boolean;
}) {
  const { messages, thread, prefill } = useUI();
  const qc = useQueryClient();
  const [text, T] = useState(prefill),
    [busy, B] = useState(false),
    [stream, S] = useState(""),
    [tool, L] = useState(""),
    [speech, V] = useState(false),
    [listen, R] = useState(false);
  const recorder = useRef<{ stop: () => void } | null>(null);
  const input = useRef<HTMLTextAreaElement>(null);
  const end = useRef<HTMLDivElement>(null);
  const chatting = messages.length > 0;
  const foods = picks(menu, user.profile.budget);
  const latest = orders.find(
    (x) => !["CANCELLED", "DELIVERED"].includes(x.status),
  );
  useEffect(() => {
    if (prefill) {
      const task = requestAnimationFrame(() => {
        T(prefill);
        set({ prefill: "" });
        input.current?.focus();
      });
      return () => cancelAnimationFrame(task);
    }
  }, [prefill]);
  useEffect(() => {
    if (chatting) end.current?.scrollIntoView({ block: "nearest" });
  }, [messages, busy, chatting]);
  useEffect(
    () => () => {
      recorder.current?.stop();
      window.speechSynthesis?.cancel();
    },
    [],
  );
  function voice() {
    if (listen) {
      recorder.current?.stop();
      return;
    }
    type SR = {
      start: () => void;
      stop: () => void;
      lang: string;
      onend: () => void;
      onerror: () => void;
      onresult: (e: { results: { transcript: string }[][] }) => void;
    };
    const w = window as unknown as Record<string, new () => SR>;
    const SR = w.SpeechRecognition || w.webkitSpeechRecognition;
    if (!SR)
      return fail(
        "Voice input isn’t supported here. Try Chrome or type your request.",
      );
    const mic = new SR();
    recorder.current = mic;
    mic.lang = localStorage.getItem("twig-lang") || "en-IN";
    mic.onresult = (e) => T(e.results[0][0].transcript);
    mic.onerror = () =>
      fail("Could not hear you. Check microphone permission or type instead.");
    mic.onend = () => R(false);
    mic.start();
    R(true);
  }
  async function send(prompt: string) {
    if (!ready || busy || !prompt.trim()) return;
    const next: Message[] = [...messages, { role: "user", text: prompt }];
    set({ messages: next });
    B(true);
    S("");
    L("");
    T("");
    try {
      const r = await fetch("/api/chat", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ text: prompt, cid: thread }),
      });
      if (!r.ok) throw Error((await r.json()).error);
      const reader = r.body!.pipeThrough(new TextDecoderStream()).getReader();
      let buf = "";
      for (;;) {
        const { value, done } = await reader.read();
        if (done) break;
        const parts = (buf + value).split("\n");
        buf = parts.pop()!;
        for (const part of parts) {
          const x = JSON.parse(part);
          if (x.error) throw Error(x.error);
          if (x.cid) {
            set({ thread: x.cid });
            localStorage.setItem("twig-thread", x.cid);
          }
          if (x.tool) L(x.tool.replaceAll("_", " "));
          if (x.delta) S((v) => v + x.delta);
          if (x.message) {
            S("");
            B(false);
            set({ messages: [...next, x.message] });
            if (speech && window.speechSynthesis) {
              const utter = new SpeechSynthesisUtterance(x.message.text);
              utter.lang = localStorage.getItem("twig-lang") || "en-IN";
              speechSynthesis.speak(utter);
            }
          }
        }
      }
    } catch (e) {
      fail(e);
      T(prompt);
      set({ messages });
    } finally {
      B(false);
      await qc.invalidateQueries();
    }
  }
  return (
    <section className={"chat " + (chatting ? "conversation" : "")}>
      <div className="between chatTools">
        <div className="eyebrow">
          <i /> Genie online
        </div>
        <div className="row">
          <button className="tiny" onClick={() => show("Conversations")}>
            <ClockCounterClockwise /> History
          </button>
          <button
            className="tiny"
            onClick={() => {
              fresh();
              T("");
              input.current?.focus();
            }}
            disabled={busy}
          >
            <Plus /> New chat
          </button>
        </div>
      </div>
      {!chatting ? (
        <div className="hero">
          <div>
            <h1>
              What are you
              <br />
              <span>craving</span> today?
            </h1>
            <p>Tell me your mood, budget or what’s off the menu.</p>
          </div>
          <Genie />
        </div>
      ) : (
        <div className="thread" aria-live="polite">
          {messages.map((msg, i) => (
            <div className={msg.role} key={i}>
              {msg.role === "assistant" && (
                <strong className="who">
                  <Mark />
                  Genie
                </strong>
              )}
              <p>{msg.text}</p>
              {!!msg.trace?.length && (
                <details>
                  <summary>
                    {msg.trace.length} tool{" "}
                    {msg.trace.length === 1 ? "call" : "calls"} · {msg.mode}
                  </summary>
                  {msg.trace.map((t, n) => (
                    <div key={n}>
                      <CheckCircle /> {t}
                    </div>
                  ))}
                </details>
              )}
              {!!msg.foods?.length && <Grid foods={msg.foods} cart={cart} />}
              {msg.preview && <ReceiptView cart={msg.preview} />}
              {msg.order && (
                <OrderCard
                  o={
                    orders.find((o) => o.order_id === msg.order?.order_id) ||
                    msg.order
                  }
                />
              )}
              {i === messages.length - 1 &&
                msg.phase &&
                ["confirm", "again"].includes(msg.phase) && (
                  <div className="row">
                    <Button onClick={() => send("Yes")}>
                      {msg.phase === "again"
                        ? "Confirm again"
                        : "Yes, place order"}
                    </Button>
                    <Button variant="outline" onClick={() => send("No")}>
                      No
                    </Button>
                  </div>
                )}
            </div>
          ))}
          {busy && (
            <div className="assistant">
              {stream || "Genie · " + (tool || "Thinking…")}
            </div>
          )}
          <div ref={end} />
        </div>
      )}
      {latest && (
        <button className="link" onClick={() => go("Orders")}>
          Live order · {latest.status.replaceAll("_", " ")} <ArrowRight />
        </button>
      )}
      <div className="composer">
        <textarea
          ref={input}
          aria-label="Message Genie"
          value={text}
          maxLength={1500}
          rows={2}
          placeholder="Try “Something spicy under ₹300, no peanuts”"
          onChange={(e) => T(e.target.value)}
          onKeyDown={(e) => {
            if (
              e.key === "Enter" &&
              !e.shiftKey &&
              !e.nativeEvent.isComposing
            ) {
              e.preventDefault();
              send(text);
            }
          }}
        />
        <div className="between">
          <div className="row">
            <button
              className="tiny"
              aria-label="Toggle English or Hindi voice"
              onClick={() => {
                const lang =
                  localStorage.getItem("twig-lang") === "hi-IN"
                    ? "en-IN"
                    : "hi-IN";
                localStorage.setItem("twig-lang", lang);
                set({ notice: "Voice language · " + lang });
              }}
            >
              EN / हिं
            </button>
            <button
              className="icon"
              aria-label="Speak responses"
              aria-pressed={speech}
              onClick={() => {
                if (speech) window.speechSynthesis?.cancel();
                V(!speech);
              }}
            >
              {speech ? <SpeakerHigh /> : <SpeakerSlash />}
            </button>
          </div>
          <div className="row">
            {listen && <Waveform />}
            <button
              className="icon"
              aria-label="Voice input"
              aria-pressed={listen}
              onClick={voice}
            >
              {listen ? <Stop /> : <Microphone size={23} />}
            </button>
            <button
              aria-label="Send message"
              disabled={busy || !ready}
              className="send"
              onClick={() =>
                text.trim() ? send(text) : input.current?.focus()
              }
            >
              <ArrowUp weight="bold" />
            </button>
          </div>
        </div>
      </div>
      {!chatting && (
        <>
          <div className="prompts">
            <button onClick={() => send("Something spicy under 300")}>
              <Fire weight="fill" />
              Spicy under ₹300
            </button>
            <button onClick={() => send("A light vegetarian lunch")}>
              <Leaf />
              Light & fresh
            </button>
            <button
              onClick={() =>
                send(
                  orders.some((x) => x.status === "DELIVERED")
                    ? "My usual"
                    : "Suggest something for dinner",
                )
              }
            >
              <CookingPot />
              {orders.some((x) => x.status === "DELIVERED")
                ? "My usual"
                : "Dinner ideas"}
            </button>
          </div>
          <div className="between pickTitle">
            <h2>
              <Sparkle weight="fill" /> Genie’s picks
            </h2>
            <button className="link" onClick={() => go("Explore")}>
              View all <ArrowRight />
            </button>
          </div>
          {foods.length ? (
            <Grid foods={foods} cart={cart} />
          ) : !menu.length ? (
            <p>Finding nearby dishes…</p>
          ) : (
            <p>
              No featured picks match your preferences. Explore the full menu.
            </p>
          )}
        </>
      )}
      <footer>
        Simulated orders · No real payments{" "}
        <button onClick={() => show("Account")}>
          {user.name === "Guest" ? "Sign in or register" : user.name}
        </button>
      </footer>
    </section>
  );
}
