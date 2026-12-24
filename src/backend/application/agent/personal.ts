import type { ComposeSuggestion, PersonalTurn } from "./turn";
import {
  learn,
  mealAt,
  recommend,
  remainingBudget,
  type Meal,
} from "../../../shared/recommendations";
import type { Cart } from "../../../shared/types/cart";
import type { Message } from "../../../shared/types/message";
import type { Profile } from "../../../shared/types/profile";
import type { MCP, State } from "./agent-types";
import type { Understanding } from "../nlu/understand";
import { applyPreferences, fits } from "./preferences";
import { family } from "./recovery";
import { suggestionText } from "./wording";
import { invalidate } from "./state";

export async function personalReply(
  {
    kind,
    like,
    weather,
    at,
    more,
    refine,
    forWeather,
    craving,
    retrieval,
  }: PersonalTurn,
  turn: Understanding,
  p: Profile,
  s: State,
  m: MCP,
  lang: "en" | "hi" | "hinglish",
  snapshot?: Cart,
  invitation?: string,
  compose?: ComposeSuggestion,
): Promise<Message> {
  const tr = (en: string, hi: string, mix: string) =>
    lang === "hi" ? hi : lang === "hinglish" ? mix : en;
  const say = (text: string, phase = "memory"): Message => ({
    role: "assistant",
    text,
    phase,
    mode: "Local",
  });
  invalidate(s);
  s.edit = undefined;
  s.swap = undefined;
  if (kind === "remember") {
    const spice = like === "spicy" ? 5 : like === "mild" ? 1 : undefined;
    s.taste = {
      ...s.taste,
      ...(spice == null ? { cuisine: like } : { spice }),
    };
    return say(
      tr(
        "I’ll favour " +
          like +
          " options in this chat. Your saved settings are unchanged.",
        "इस चैट में " +
          (like === "spicy" ? "तीखे" : like === "mild" ? "हल्के" : like) +
          " विकल्प पहले दिखाऊँगा। आपकी प्रोफ़ाइल नहीं बदली है।",
        "Is chat mein " +
          like +
          " options pehle dikhaunga. Saved settings same hain.",
      ),
    );
  }
  if (kind === "forget") {
    s.taste = undefined;
    return say(
      tr(
        "I’ve cleared your taste preferences for this chat. Your profile, order history and search limits are unchanged.",
        "इस चैट की पसंद हटा दी है। प्रोफ़ाइल, पिछले ऑर्डर और खोज की शर्तें नहीं बदली हैं।",
        "Chat ki pasand hata di. Profile, orders aur search limits same hain.",
      ),
    );
  }
  if (kind === "preferences") {
    const describe = (x: Pick<Profile, "cuisine" | "spice">) =>
      [
        x.cuisine,
        x.spice == null
          ? null
          : tr("spice ", "तीखापन ", "spice ") + x.spice + "/5",
      ]
        .filter(Boolean)
        .join(", ");
    const saved = [
      p.diet,
      "₹" + p.budget,
      describe(p),
      p.allergens.length
        ? tr("avoid ", "परहेज़ ", "avoid ") + p.allergens.join(", ")
        : "",
    ]
      .filter(Boolean)
      .join(" · ");
    return say(
      tr("Saved preferences — ", "प्रोफ़ाइल की पसंद — ", "Saved pasand — ") +
        saved +
        (s.taste
          ? tr(
              ". In this chat I’ll favour ",
              "। इस चैट की पसंद — ",
              ". Is chat ki pasand — ",
            ) + describe(s.taste)
          : ""),
    );
  }
  const taste = learn((await m.call("get_order_history")).orders);
  const last = taste.last;
  if (kind === "last" || kind === "summary") {
    if (!last)
      return say(
        tr(
          "I don’t have a delivered personal order to go on yet.",
          "अभी आपका कोई निजी ऑर्डर डिलीवर नहीं हुआ है।",
          "Abhi koi personal order deliver nahi hua hai.",
        ),
      );
    if (kind === "last") {
      const basket = last.summary;
      const items = basket.items
        .map((x) => x.quantity + " × " + x.name)
        .join(", ");
      return say(
        tr(
          "Your last delivered personal order",
          "आपका पिछला डिलीवर हुआ निजी ऑर्डर",
          "Aapka last delivered personal order",
        ) +
          " — " +
          items +
          " · " +
          basket.items[0].restaurant +
          " · ₹" +
          basket.total +
          ".",
      );
    }
    const [name, { count }] = [...taste.dishes].sort(
      (a, b) => b[1].count - a[1].count || b[1].weight - a[1].weight,
    )[0];
    return say(
      tr(
        "Across your recent personal deliveries, " +
          name +
          " appeared in " +
          count +
          " of " +
          taste.count +
          " orders. Average order total ₹" +
          taste.average +
          ".",
        "आपके पिछले " +
          taste.count +
          " निजी ऑर्डर में से " +
          count +
          " में " +
          name +
          " था। औसत खर्च ₹" +
          taste.average +
          "।",
        "Aapke " +
          taste.count +
          " recent personal orders mein " +
          count +
          " baar " +
          name +
          " tha. Average bill ₹" +
          taste.average +
          ".",
      ),
    );
  }
  const cart = snapshot ?? (await m.call("view_cart")).cart;
  const history = [
    ...new Set([
      ...(s.browse?.seen ?? []),
      ...(refine ? [] : (s.options ?? [])).map(family),
    ]),
  ].slice(-60);
  const seen = history.map((key) => key.slice(key.indexOf(" ") + 1));
  const prior = s.filters;
  applyPreferences(turn.limits, s);
  const restaurant = cart.items[0]?.restaurant_id ?? prior?.restaurant_id;
  s.filters = { ...s.filters, restaurant_id: restaurant };
  s.topic = "offers";
  s.browse = { seen: history, bounds: [], style: kind, craving, retrieval };
  s.alternativeFor = undefined;
  s.focus = undefined;
  s.options = [];
  s.qty = 1;
  const budget = Math.min(
    s.unitCap ?? Infinity,
    remainingBudget(p, cart, s.cap),
  );
  const meal =
    (turn.canonical.match(/\b(breakfast|lunch|dinner)\b/)?.[0] as
      Meal | undefined) ?? mealAt(at);
  const menu =
    budget > 0
      ? (
          await m.call("get_recommendations", {
            ...s.filters,
            max_price: budget,
            limit: 500,
          })
        ).dishes
      : [];
  const style = !last && kind !== "new" ? "personal" : kind;
  const ranked = recommend(
    menu.filter((d) => fits(d, s, p)),
    { ...p, ...s.taste },
    taste,
    {
      budget,
      restaurant,
      style,
      seen,
      meal,
      weather,
      more,
      forWeather,
      craving,
      retrieval,
    },
  );
  const top = ranked[0];
  if (!top) {
    if (more)
      return say(
        tr(
          "There are no more matches for these preferences.",
          "इन शर्तों पर और विकल्प नहीं मिले।",
          "In preferences mein aur matches nahi mile.",
        ),
        "alternative",
      );
    const empty =
      style === "new"
        ? tr(
            "No new dishes fit these limits.",
            "इन शर्तों पर कोई नया व्यंजन नहीं मिला।",
            "In limits mein koi nayi dish nahi mili.",
          )
        : style === "similar"
          ? tr(
              "No other dish from that restaurant or cuisine fits your current limits.",
              "उस रेस्टोरेंट या व्यंजन प्रकार का कोई दूसरा विकल्प नहीं मिला।",
              "Us restaurant ya cuisine ka koi aur match nahi mila.",
            )
          : style === "favourites"
            ? tr(
                "None of your past picks fit right now.",
                "अभी पिछली पसंद का कोई विकल्प नहीं मिला।",
                "Abhi purani pasand ka koi match nahi mila.",
              )
            : tr(
                "I couldn’t find a match within your current preferences and remaining budget.",
                "आपकी पसंद और बचे बजट में कुछ नहीं मिला।",
                "Aapki pasand aur bache budget mein match nahi mila.",
              );
    return say(empty, "alternative");
  }
  s.options = ranked.map((x) => x.dish);
  const d = top.dish;
  if (compose) invitation = await compose(s.options);
  s.focus = d.id;
  const times = taste.dishes.get(top.family)?.count;
  const preferredCuisine =
    (s.taste?.cuisine ?? p.cuisine)?.trim().toLowerCase() ===
    d.cuisine.toLowerCase();
  function reason() {
    if (forWeather && !weather)
      return tr(
        "I can’t check the weather right now. Here’s a pick within your limits.",
        "अभी मौसम की जानकारी नहीं मिली। आपकी पसंद के अनुसार एक विकल्प है।",
        "Abhi weather nahi mila. Ye aapki preferences se match karta hai.",
      );
    if (!last && (kind === "favourites" || kind === "similar"))
      return tr(
        "No personal deliveries yet. Here’s a match for your profile.",
        "अभी पिछला ऑर्डर नहीं है। आपकी प्रोफ़ाइल के हिसाब से यह पसंद आ सकता है।",
        "Abhi order history nahi hai. Profile se ye match mila.",
      );
    if (kind === "similar" && top.similar)
      return tr(
        "This matches the cuisine or restaurant of your last delivery.",
        "यह आपके पिछले ऑर्डर के व्यंजन प्रकार या रेस्टोरेंट से मिलता है।",
        "Ye last order ke cuisine ya restaurant se match karta hai.",
      );
    if (times && !(forWeather && top.seasonal))
      return tr(
        top.family +
          " appeared in " +
          times +
          " of your recent personal orders.",
        top.family + " आपके पिछले ऑर्डरों में " + times + " बार था।",
        top.family + " aapke recent orders mein " + times + " baar tha.",
      );
    if (top.seasonal)
      return tr(
        "A pick for the " +
          (weather === "rain" ? "rain" : weather + " weather") +
          " in " +
          p.city +
          ".",
        p.city + " के मौसम के हिसाब से मेरी पसंद।",
        p.city + " ke mausam ke liye meri pick.",
      );
    if (preferredCuisine)
      return tr(
        "You prefer " + d.cuisine + " food.",
        "आपको " + d.cuisine + " पसंद है।",
        "Aapko " + d.cuisine + " pasand hai.",
      );
    if (retrieval) return;
    if (top.timely && lang === "en" && !craving)
      return "Here’s an idea for " + meal + ".";
    if (taste.cuisines.has(d.cuisine))
      return tr(
        "You’ve ordered " + d.cuisine + " food before.",
        "आपने पहले भी " + d.cuisine + " खाना मँगाया है।",
        "Aap pehle bhi " + d.cuisine + " order kar chuke hain.",
      );
    if (craving) return;
    return tr(
      "This fits your ₹" + budget + " budget.",
      "यह ₹" + budget + " के बजट में है।",
      "Ye ₹" + budget + " ke budget mein hai.",
    );
  }
  const fallback = tr(
    more
      ? "How about {pick} instead?"
      : craving === "comfort"
        ? "How about {pick} today?"
        : "How does {pick} sound?",
    more
      ? "फिर {pick} कैसा रहेगा?"
      : craving === "tangy"
        ? "आज {pick} हो जाए?"
        : "{pick} कैसा रहेगा?",
    more
      ? "Phir {pick} try karein?"
      : craving === "tangy"
        ? "Aaj {pick} ho jaye?"
        : "{pick} kaisa rahega?",
  );
  return {
    ...say(
      suggestionText(d, 1, lang, invitation ?? fallback, reason()),
      "suggest",
    ),
    foods: s.options,
    weather: top.seasonal || undefined,
  };
}
