"use client";
import "@/frontend/styles/chat.css";
import { replyEffect } from "@/frontend/sound/feedback";
import { Comparison } from "./Comparison";
import { Progress, Welcome, stepLabel } from "./ChatProgress";
import { ReplyActions } from "./ReplyActions";
import { PencilSimple } from "@phosphor-icons/react/dist/csr/PencilSimple";
import { request, readJson } from "@/frontend/services/api-client";
import { Fragment, useState, useEffect } from "react";
import { ArrowDown } from "@phosphor-icons/react/dist/csr/ArrowDown";
import { controlText } from "@/shared/search-control";
import type { SearchControl } from "@/shared/schemas/chat";
import { SearchControls, DishQuestions, useLiveSearch } from "./SearchControls";
import { MessageBody, DayDivider, MessageTime } from "./MessageBody";
import { featuredChoice } from "./choice";
import { useChatScroll } from "./useChatScroll";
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
import {
  useUI,
  openDish,
  go,
  set,
  show,
  fail,
  fresh,
} from "@/frontend/store/ui-store";
import { QuickReplies } from "./QuickReplies";
import { usePendingCart } from "@/frontend/hooks/cartQueue";
import { usePicks } from "./usePicks";
import type { User } from "@/frontend/features/authentication/profile";
import { Button } from "@/frontend/components/ui/Button";
import { OrderCard } from "@/frontend/features/orders/OrderCard";
import { ReceiptView } from "@/frontend/features/checkout/ReceiptView";
import { HomeSections } from "./HomeSections";
import { Grid, Skeletons } from "@/frontend/features/catalogue/Food";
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
  loading,
}: {
  menu: Food[];
  cart?: Cart;
  orders: Order[];
  user: User;
  ready: boolean;
  loading: boolean;
}) {
  const { messages, thread, prefill, sending } = useUI();
  const syncing = usePendingCart((s) => !!s.cart);
  const busy = !!sending;
  const qc = useQueryClient();
  const [text, T] = useState(prefill),
    [editing, edit] = useState<{ index: number; draft: string }>(),
    [stream, S] = useState(""),
    [tool, L] = useState("");
  const voice = useVoice(text, T);
  const { hi, speech, stopPlayback } = voice;
  useEffect(
    () =>
      useUI.subscribe((now, prior) => {
        if (prior.thread && prior.thread !== now.thread) stopPlayback();
      }),
    [stopPlayback],
  );
  const tr = (en: string, hindi: string) => (hi ? hindi : en);
  const { input, end, composer, away, jump } = useChatScroll(
    messages,
    busy,
    text,
  );
  const search = useLiveSearch(messages.at(-1)?.search);
  const disabled =
    !ready || busy || syncing || voice.active || !!text.trim() || !!editing;
  function apply(action: SearchControl, dish?: string) {
    if (!disabled && search)
      void send(controlText(action, hi, dish), false, action);
  }
  const chatting = messages.length > 0;
  const languageLabel = chatting
    ? tr("EN", "हिंदी")
    : hi
      ? "हिन्दी · EN"
      : "EN · हिन्दी";
  const sections = usePicks(
    ready && !chatting,
    user.profile,
    orders,
    menu,
    cart,
  );
  const { picks, meal, weather, returning } = sections;
  const foods = picks.map((pick) => pick.dish);
  const replies = (
    <QuickReplies
      last={messages.at(-1)}
      returning={returning}
      meal={meal}
      weather={
        sections.seasonal.length || picks.some((x) => x.seasonal)
          ? weather
          : null
      }
      budget={Math.min(300, user.profile.budget)}
      hi={hi}
      send={send}
      disabled={disabled}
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
  useEffect(() => {
    if (prefill) {
      const task = requestAnimationFrame(() => {
        edit(undefined);
        T(prefill);
        set({ prefill: "" });
        input.current?.focus();
      });
      return () => cancelAnimationFrame(task);
    }
  }, [prefill, input]);
  async function send(prompt: string, retry = false, action?: SearchControl) {
    if (
      !ready ||
      usePendingCart.getState().cart ||
      useUI.getState().sending ||
      voice.active ||
      !prompt.trim()
    )
      return;
    voice.stopPlayback();
    const next: Message[] = [
      ...messages,
      { role: "user", text: prompt, at: Date.now() },
    ];
    const token = Symbol();
    const current = () => useUI.getState().sending === token;
    set({ messages: next, sending: token });
    edit(undefined);
    S("");
    L("");
    T("");
    const start = performance.now();
    let firstText = false;
    let result: Message | undefined;
    let complete = false;
    try {
      const r = await request(
        "/api/chat",
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            text: prompt,
            searchControl: action,
            source: prompt === text && !retry ? voice.source : undefined,
            uncertain: prompt === text && !retry ? voice.uncertain : undefined,
            retry: retry || undefined,
            cid: thread,
            requestId: crypto.randomUUID?.(),
            expectedRevision: thread ? messages.at(-1)?.revision : undefined,
            language: hi ? "hi" : "en",
          }),
        },
        30000,
      );
      if (!r.ok) await readJson(r);
      const reader = r.body!.pipeThrough(new TextDecoderStream()).getReader();
      let buf = "";
      for (;;) {
        const { value, done } = await reader.read();
        if (done) break;
        const parts = (buf + value).split("\n");
        buf = parts.pop()!;
        for (const part of parts) {
          const x = JSON.parse(part);
          if (!current()) return;
          if (x.error) throw Error(x.error);
          if (x.cid) {
            set({ thread: x.cid });
            localStorage.setItem("twig-thread", x.cid);
          }
          if (x.tool) L(x.tool);
          if (x.delta) {
            if (!firstText) {
              performance.measure("genie.firstText", { start });
              firstText = true;
            }
            S((v) => v + x.delta);
          }
          if (x.message && !complete) {
            S("");
            result = x.message;
            performance.measure("genie.total", { start });
            complete = true;
            voice.clearReview();
            set((s) => ({ messages: [...s.messages, x.message] }));
            replyEffect(x.message, cart);
            voice.speak(x.message.text, next.length);
          }
        }
      }
      if (!complete)
        throw Error(
          tr(
            "Reply interrupted. Check your cart before continuing.",
            "जवाब अधूरा है। आगे बढ़ने से पहले कार्ट देखें।",
          ),
        );
    } catch (e) {
      if (!current() || complete) return;
      fail(
        e instanceof SyntaxError ||
          e instanceof TypeError ||
          (e instanceof DOMException && e.name === "TimeoutError")
          ? new Error(
              tr(
                "Reply interrupted. Check your cart and Orders before sending again.",
                "जवाब अधूरा है। दोबारा भेजने से पहले कार्ट और ऑर्डर देखें।",
              ),
            )
          : e,
      );
      if (!retry && !action) T((draft) => draft || prompt);
      set((s) => ({ messages: s.messages.slice(0, messages.length), thread }));
      if (!thread) localStorage.removeItem("twig-thread");
    } finally {
      // On an interrupted stream, reconcile the cart and orders before allowing another turn.
      if (result && current()) set({ sending: undefined });
      const keys = ["chats"];
      if (
        !result ||
        result.preview ||
        result.trace?.some((t) =>
          /cart_item|to_cart|from_cart|clear_cart|reorder|place_order/.test(t),
        )
      )
        keys.push("cart");
      if (
        !result ||
        result.order ||
        result.trace?.some((t) => /place_order|cancel_order/.test(t))
      )
        keys.push("orders");
      await Promise.all(
        keys.map((key) => qc.invalidateQueries({ queryKey: [key] })),
      );
      if (current()) set({ sending: undefined });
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
          <button
            className="tiny"
            disabled={busy || voice.active}
            onClick={() => show("Conversations")}
          >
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
              {ready && <Welcome user={user} meal={meal} hi={hi} />}
              {picks.some((x) => x.familiar) &&
                tr(
                  " You’ve ordered one of today’s picks before.",
                  " आज की पसंद में पहले मँगाया हुआ खाना भी है।",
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
        <div className="thread">
          {messages.map((msg, i) => {
            const last = i === messages.length - 1;
            const replacing = msg.phase === "swap-options";
            const active =
              last && msg.role === "assistant" ? search : undefined;
            return (
              <Fragment key={i}>
                <DayDivider at={msg.at} prior={messages[i - 1]?.at} hi={hi} />
                <div
                  className={msg.role}
                  data-latest-reply={
                    last && msg.role === "assistant" ? true : undefined
                  }
                >
                  {msg.role === "user" && (
                    <button
                      className="editPrompt"
                      title={tr("Edit message", "संदेश बदलें")}
                      aria-label={tr("Edit message", "संदेश बदलें")}
                      disabled={busy || voice.active}
                      onClick={() => {
                        edit({ index: i, draft: editing?.draft ?? text });
                        voice.clearReview();
                        T(msg.text);
                        input.current?.focus();
                        input.current?.scrollIntoView({ block: "nearest" });
                      }}
                    >
                      <PencilSimple />
                    </button>
                  )}
                  {msg.role === "assistant" && (
                    <strong className="who">
                      <Mark />
                      Genie <MessageTime at={msg.at} hi={hi} />
                    </strong>
                  )}
                  <MessageBody message={msg} live={last} />
                  {active && !replacing && (
                    <SearchControls
                      search={active}
                      disabled={disabled}
                      hi={hi}
                      apply={apply}
                    />
                  )}
                  {msg.weather && <WeatherCredit />}
                  {msg.guideSources?.map(({ name, url }) => (
                    <a key={name} href={url} rel="noreferrer" target="_blank">
                      {name} · {tr("Example recipe", "उदाहरण रेसिपी")} ↗{" "}
                    </a>
                  ))}
                  {!!msg.foods?.length && (
                    <Comparison foods={msg.foods} hi={hi}>
                      <Grid
                        foods={msg.foods}
                        cart={cart}
                        featured={
                          replacing ? undefined : featuredChoice(msg, hi)
                        }
                        replacement={
                          replacing
                            ? {
                                label: tr("Replace", "बदलें"),
                                disabled: disabled || !last,
                                choose: (index) => {
                                  if (last && !disabled)
                                    void send(
                                      "Replace with option " + (index + 1),
                                    );
                                },
                              }
                            : undefined
                        }
                        renderAsk={(d) =>
                          active ? (
                            <DishQuestions
                              hi={hi}
                              food={d}
                              disabled={disabled}
                              apply={apply}
                            />
                          ) : (
                            <button
                              className="askGenie"
                              onClick={() => openDish(d)}
                            >
                              {tr("View details", "जानकारी देखें")}
                              <ArrowRight />
                            </button>
                          )
                        }
                      />
                    </Comparison>
                  )}
                  {msg.preview && <ReceiptView cart={msg.preview} />}
                  {msg.order &&
                    orders.some(
                      (o) =>
                        o.order_id === msg.order?.order_id &&
                        o.status !== msg.order.status,
                    ) && (
                      <small>
                        {tr(
                          "Status has changed since this reply. The card shows the latest update.",
                          "जवाब के बाद स्थिति बदल गई। नीचे नई स्थिति देखें।",
                        )}
                      </small>
                    )}
                  {msg.order && (
                    <OrderCard
                      o={
                        orders.find(
                          (o) => o.order_id === msg.order?.order_id,
                        ) || msg.order
                      }
                    />
                  )}
                  {i === messages.length - 1 &&
                    msg.phase &&
                    ["confirm", "again", "clear-confirm"].includes(
                      msg.phase,
                    ) && (
                      <div className="row">
                        <Button
                          disabled={syncing || busy}
                          onClick={() => send(tr("Yes", "हाँ"))}
                        >
                          {msg.phase === "clear-confirm"
                            ? tr("Yes, clear cart", "हाँ, कार्ट खाली करो")
                            : msg.phase === "again"
                              ? tr("Confirm again", "दोबारा पुष्टि करें")
                              : tr("Yes, place order", "हाँ, ऑर्डर कर दो")}
                        </Button>
                        <Button
                          variant="outline"
                          disabled={syncing || busy}
                          onClick={() => send(tr("No", "नहीं"))}
                        >
                          {tr("No", "नहीं")}
                        </Button>
                      </div>
                    )}
                  {last &&
                    !busy &&
                    (replacing || msg.phase === "swap-source" ? (
                      <Button
                        variant="outline"
                        disabled={disabled}
                        onClick={() => send(tr("Keep the original", "रहने दो"))}
                      >
                        {tr("Keep the original", "मूल आइटम रखें")}
                      </Button>
                    ) : (
                      replies
                    ))}
                  {(!!msg.trace?.length || !!msg.mode) && (
                    <details>
                      <summary>
                        {tr("How Genie helped", "जीनी ने कैसे मदद की")}
                      </summary>
                      {msg.mode && (
                        <div>
                          <CheckCircle />{" "}
                          {msg.mode === "Local"
                            ? tr("Local rules", "स्थानीय नियम")
                            : msg.mode}
                        </div>
                      )}
                      {[...new Set(msg.trace)].map((t, n) => (
                        <div key={n}>
                          <CheckCircle /> {stepLabel(t, hi)}
                        </div>
                      ))}
                    </details>
                  )}
                  {msg.role === "assistant" && (
                    <ReplyActions
                      thread={thread}
                      message={msg}
                      playback={
                        voice.playback?.index === i ? voice.playback : undefined
                      }
                      onReplay={() => voice.speak(msg.text, i, true)}
                      onStop={voice.stopPlayback}
                      recording={voice.active}
                      hi={hi}
                      disabled={
                        busy || voice.active || !!text.trim() || !!editing
                      }
                      retry={
                        msg.retryable &&
                        i === messages.length - 1 &&
                        messages[i - 1]?.role === "user"
                          ? () => send(messages[i - 1].text, true)
                          : undefined
                      }
                    />
                  )}
                </div>
                {msg.role === "user" && <MessageTime at={msg.at} hi={hi} />}
              </Fragment>
            );
          })}
          {busy && <Progress stream={stream} tool={tool} hi={hi} />}
          <div ref={end} />
        </div>
      )}
      <div className="composer" ref={composer}>
        {chatting && away && (
          <button
            className="jumpLatest"
            onClick={jump}
            aria-label={tr("Jump to latest", "नवीनतम संदेश पर जाएँ")}
          >
            <ArrowDown weight="bold" />
            <span>{tr("Latest", "नवीनतम")}</span>
          </button>
        )}
        {editing && (
          <div className="editBanner">
            <span>
              {tr("Editing message", "संदेश बदलें")}{" "}
              {Math.floor(editing.index / 2) + 1} ·{" "}
              {tr("Sends as a new turn", "नया संदेश भेजा जाएगा")}
            </span>
            <button
              className="link"
              disabled={voice.active}
              onClick={() => {
                T(editing.draft);
                edit(undefined);
                input.current?.focus();
              }}
            >
              {tr("Cancel", "रद्द करें")}
            </button>
          </div>
        )}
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
          rows={1}
          placeholder={
            chatting
              ? tr("Ask Genie…", "जीनी से पूछें…")
              : tr(
                  "Try “Something spicy under ₹300, no peanuts”",
                  "लिखें “₹300 से कम में कुछ तीखा, बिना मूंगफली के”",
                )
          }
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
              aria-label={
                languageLabel + " · " + tr("Switch to Hindi", "अंग्रेज़ी में बदलें")
              }
              disabled={voice.active || busy}
              onClick={voice.toggleLanguage}
            >
              {languageLabel}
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
              disabled={busy || syncing || !ready || voice.active}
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
          {!ready || loading ? (
            <>
              <div className="between pickTitle" aria-hidden="true">
                <h2>
                  <Sparkle weight="fill" /> {tr("Genie’s picks", "जीनी की पसंद")}
                </h2>
              </div>
              <Skeletons />
            </>
          ) : (
            <HomeSections
              sections={sections}
              menu={menu}
              cart={cart}
              hi={hi}
              canResume={!voice.active && !text.trim()}
            >
              <div className="between pickTitle">
                <h2>
                  <Sparkle weight="fill" /> {tr("Genie’s picks", "जीनी की पसंद")}
                </h2>
                <button className="link" onClick={() => go("Explore")}>
                  {tr("View all", "सभी देखें")} <ArrowRight />
                </button>
              </div>
              {foods.length ? (
                <Grid
                  foods={foods}
                  cart={cart}
                  badges={
                    new Map(
                      picks.map((x) => [
                        x.dish.id,
                        x.familiar
                          ? tr("Ordered before", "पहले मँगाया")
                          : x.seasonal
                            ? tr("Weather pick", "मौसम के लिए")
                            : x.timely
                              ? tr("Meal pick", "आज की पसंद")
                              : "",
                      ]),
                    )
                  }
                />
              ) : sections.inCart.length ? null : (
                <p>
                  {tr(
                    "No featured picks match your preferences. Explore the full menu.",
                    "आपकी पसंद का व्यंजन नहीं मिला। पूरा मेन्यू देखें।",
                  )}
                </p>
              )}
            </HomeSections>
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
