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
import { useVoice } from "./useVoice";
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
    [tool, L] = useState("");
  const voice = useVoice(text, T);
  const { hi, speech } = voice;
  const tr = (en: string, hindi: string) => (hi ? hindi : en);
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
  async function send(prompt: string) {
    if (!ready || busy || voice.active || !prompt.trim()) return;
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
        body: JSON.stringify({
          text: prompt,
          cid: thread,
          requestId: crypto.randomUUID?.(),
          expectedRevision: thread ? messages.at(-1)?.revision : undefined,
          language: hi ? "hi" : "en",
        }),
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
            voice.speak(x.message.text);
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
    <section
      lang={hi ? "hi" : "en"}
      className={"chat " + (chatting ? "conversation" : "")}
    >
      <div className="between chatTools">
        <div className="eyebrow">
          <i /> {tr("Genie online", "जीनी ऑनलाइन")}
        </div>
        <div className="row">
          <button className="tiny" onClick={() => show("Conversations")}>
            <ClockCounterClockwise /> {tr("History", "इतिहास")}
          </button>
          <button
            className="tiny"
            onClick={() => {
              fresh();
              T("");
              input.current?.focus();
            }}
            disabled={busy || voice.active}
          >
            <Plus /> {tr("New chat", "नई चैट")}
          </button>
        </div>
      </div>
      {!chatting ? (
        <div className="hero">
          <div>
            <h1>
              {tr("What are you", "आज क्या")}
              <br />
              <span>{tr("craving", "खाने")}</span> {tr("today?", "का मन है?")}
            </h1>
            <p>
              {tr(
                "Tell me your mood, budget or what’s off the menu.",
                "अपनी पसंद, बजट या परहेज़ बताइए।",
              )}
            </p>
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
              <p lang={/[\u0900-\u097f]/.test(msg.text) ? "hi" : "en"}>
                {msg.text}
              </p>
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
                    <Button onClick={() => send(tr("Yes", "हाँ"))}>
                      {msg.phase === "again"
                        ? tr("Confirm again", "दोबारा पुष्टि करें")
                        : tr("Yes, place order", "हाँ, ऑर्डर कर दो")}
                    </Button>
                    <Button
                      variant="outline"
                      onClick={() => send(tr("No", "नहीं"))}
                    >
                      {tr("No", "नहीं")}
                    </Button>
                  </div>
                )}
            </div>
          ))}
          {busy && (
            <div className="assistant">
              {stream || "Genie · " + (tool || tr("Thinking…", "सोच रहा हूँ…"))}
            </div>
          )}
          <div ref={end} />
        </div>
      )}
      {latest && (
        <button className="link" onClick={() => go("Orders")}>
          {tr("Live order", "मौजूदा ऑर्डर")} ·{" "}
          {latest.status.replaceAll("_", " ")} <ArrowRight />
        </button>
      )}
      <div className="composer">
        {voice.status && (
          <div className="voiceStatus" role="status">
            {voice.analyser && <Waveform analyser={voice.analyser} />}
            <span>{voice.status}</span>
            {voice.active && (
              <button className="link" onClick={voice.cancel}>
                {tr("Cancel", "रद्द करें")}
              </button>
            )}
            {voice.retry && (
              <button className="link" disabled={busy} onClick={voice.retry}>
                {tr("Try browser dictation", "ब्राउज़र से बोलकर लिखें")}
              </button>
            )}
          </div>
        )}
        <textarea
          readOnly={voice.active}
          ref={input}
          aria-label={tr("Message Genie", "जीनी को संदेश भेजें")}
          value={text}
          maxLength={1500}
          rows={2}
          placeholder={tr(
            "Try “Something spicy under ₹300, no peanuts”",
            "लिखें “₹300 से कम में कुछ तीखा, बिना मूंगफली के”",
          )}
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
              aria-label={tr("Switch to Hindi", "अंग्रेज़ी में बदलें")}
              disabled={voice.active || busy}
              onClick={voice.toggleLanguage}
            >
              {hi ? "हिन्दी · EN" : "EN · हिन्दी"}
            </button>
            <button
              className="icon"
              aria-label={tr("Speak responses", "जवाब सुनें")}
              aria-pressed={speech}
              onClick={voice.toggleSpeech}
            >
              {speech ? <SpeakerHigh /> : <SpeakerSlash />}
            </button>
          </div>
          <div className="row">
            <button
              className="icon"
              aria-label={
                voice.recording
                  ? tr("Stop recording", "रिकॉर्डिंग रोकें")
                  : tr("Voice input", "बोलकर लिखें")
              }
              title={tr(
                "Record up to 30 seconds for Groq transcription",
                "Groq से लिखवाने के लिए 30 सेकंड तक बोलें",
              )}
              disabled={busy || !ready || (voice.active && !voice.recording)}
              aria-pressed={voice.recording}
              onClick={voice.toggle}
            >
              {voice.recording ? <Stop /> : <Microphone size={23} />}
            </button>
            <button
              aria-label={tr("Send message", "संदेश भेजें")}
              disabled={busy || !ready || voice.active}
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
            <button
              onClick={() =>
                send(tr("Something spicy under 300", "300 रुपये से कम में कुछ तीखा"))
              }
            >
              <Fire weight="fill" />
              {tr("Spicy under ₹300", "₹300 से कम में तीखा")}
            </button>
            <button
              onClick={() =>
                send(tr("A light vegetarian lunch", "हल्का शाकाहारी खाना"))
              }
            >
              <Leaf />
              {tr("Light & fresh", "हल्का और ताज़ा")}
            </button>
            <button
              onClick={() =>
                send(
                  orders.some((x) => x.status === "DELIVERED")
                    ? tr("My usual", "मेरा रोज़ का खाना")
                    : tr(
                        "Suggest something for dinner",
                        "रात के खाने के लिए कुछ सुझाओ",
                      ),
                )
              }
            >
              <CookingPot />
              {orders.some((x) => x.status === "DELIVERED")
                ? tr("My usual", "मेरा रोज़ का खाना")
                : tr("Dinner ideas", "रात का खाना")}
            </button>
          </div>
          <div className="between pickTitle">
            <h2>
              <Sparkle weight="fill" /> {tr("Genie’s picks", "जीनी की पसंद")}
            </h2>
            <button className="link" onClick={() => go("Explore")}>
              {tr("View all", "सभी देखें")} <ArrowRight />
            </button>
          </div>
          {foods.length ? (
            <Grid foods={foods} cart={cart} />
          ) : !menu.length ? (
            <p>{tr("Finding nearby dishes…", "आसपास के व्यंजन खोज रहा हूँ…")}</p>
          ) : (
            <p>
              {tr(
                "No featured picks match your preferences. Explore the full menu.",
                "आपकी पसंद का व्यंजन नहीं मिला। पूरा मेन्यू देखें।",
              )}
            </p>
          )}
        </>
      )}
      <footer>
        {tr(
          "Simulated orders · No real payments",
          "डेमो ऑर्डर · कोई असली भुगतान नहीं",
        )}{" "}
        <button onClick={() => show("Account")}>
          {user.name === "Guest"
            ? tr("Sign in or register", "लॉग इन या पंजीकरण")
            : user.name}
        </button>
      </footer>
    </section>
  );
}
