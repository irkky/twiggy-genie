"use client";
import { useState, useEffect, useRef } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { ArrowUp } from "@phosphor-icons/react/dist/csr/ArrowUp";
import { ArrowRight } from "@phosphor-icons/react/dist/csr/ArrowRight";
import { Microphone } from "@phosphor-icons/react/dist/csr/Microphone";
import { ClockCounterClockwise } from "@phosphor-icons/react/dist/csr/ClockCounterClockwise";
import { Plus } from "@phosphor-icons/react/dist/csr/Plus";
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
import { QuickReplies } from "./QuickReplies";
import { usePicks } from "./usePicks";
import type { User } from "@/frontend/features/authentication/profile";
import { Button } from "@/frontend/components/ui/Button";
import { OrderCard } from "@/frontend/features/orders/OrderCard";
import { ReceiptView } from "@/frontend/features/checkout/ReceiptView";
import { Grid } from "@/frontend/features/catalogue/Food";
import { Genie } from "@/frontend/components/illustrations/Genie";
import { Mark } from "@/frontend/components/illustrations/BrandMark";
import { useVoice } from "./useVoice";
import { Waveform } from "./Waveform";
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
  const { picks, meal, weather, returning } = usePicks(
    ready && !chatting,
    user.profile,
    orders,
    menu,
    cart,
  );
  const foods = picks.map((pick) => pick.dish);
  const replies = (
    <QuickReplies
      last={messages.at(-1)}
      returning={returning}
      meal={meal}
      weather={picks.some((x) => x.seasonal) ? weather : null}
      budget={Math.min(300, user.profile.budget)}
      hi={hi}
      send={send}
      disabled={!ready || busy || voice.active || !!text.trim()}
    />
  );
  const weatherLabel =
    weather === "rain"
      ? tr("Rainy", "बारिश")
      : weather === "hot"
        ? tr("Hot", "गर्मी")
        : weather === "cold"
          ? tr("Cold", "ठंड")
          : null;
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
    voice.clearReview();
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
              {user.name !== "Guest" &&
                tr("Hi, ", "नमस्ते ") + user.name.split(" ")[0] + "! "}
              {picks.some((x) => x.familiar)
                ? tr(
                    "Your picks include a dish you’ve ordered before.",
                    "आपकी पसंद में पहले मँगाया हुआ खाना भी है।",
                  )
                : tr(
                    "Tell me your mood, budget or what’s off the menu.",
                    "अपनी पसंद, बजट या परहेज़ बताइए।",
                  )}
              {weatherLabel && (
                <>
                  <br />
                  {weatherLabel} · {user.profile.city} · <WeatherCredit />
                </>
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
              {msg.weather && <WeatherCredit />}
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
          {!busy && replies}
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
            {voice.correction && (
              <button
                className="link"
                type="button"
                onClick={voice.applyCorrection}
              >
                {voice.correction.name}?
              </button>
            )}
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
          onChange={(e) => {
            voice.clearReview();
            T(e.target.value);
          }}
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
          {replies}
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
        <button onClick={() => show(user.email ? "Profile" : "Account")}>
          {!user.email
            ? tr("Sign in or register", "लॉग इन या पंजीकरण")
            : user.name}
        </button>
      </footer>
    </section>
  );
}

function WeatherCredit() {
  return (
    <a
      className="weatherCredit"
      href="https://open-meteo.com/"
      target="_blank"
      rel="noopener noreferrer"
    >
      Open-Meteo
    </a>
  );
}
