import { Sparkle } from "@phosphor-icons/react/dist/csr/Sparkle";
import { CookingPot } from "@phosphor-icons/react/dist/csr/CookingPot";
import { ClockCounterClockwise } from "@phosphor-icons/react/dist/csr/ClockCounterClockwise";
import type { Message } from "@/shared/types/message";
import type { Meal, Weather } from "@/shared/recommendations";

const mealNames: Record<Meal, [string, string]> = {
  breakfast: ["Breakfast", "नाश्ता"],
  lunch: ["Lunch", "दोपहर का खाना"],
  "evening snacks": ["Snack", "शाम का नाश्ता"],
  dinner: ["Dinner", "रात का खाना"],
  "late night": ["Late-night", "देर रात का खाना"],
};

export function QuickReplies({
  last,
  returning,
  meal,
  weather,
  budget,
  hi,
  send,
  disabled,
}: {
  last?: Message;
  returning: boolean;
  meal: Meal;
  weather?: Weather | null;
  budget: number;
  hi: boolean;
  send: (text: string) => void;
  disabled: boolean;
}) {
  const tr = (en: string, hindi: string) => (hi ? hindi : en);
  const ideas = [
    tr(mealNames[meal][0] + " ideas", mealNames[meal][1]),
    tr("Suggest something for me", "मेरी पसंद का कुछ दिखाओ"),
    Sparkle,
  ] as const;
  const novel = [
    tr("Try something new", "कुछ नया"),
    tr("Try something new", "कुछ नया दिखाओ"),
    CookingPot,
  ] as const;
  const favourites = [
    tr("My favourites", "मेरी पसंद"),
    tr("Show my favourites", "मेरे पसंदीदा व्यंजन दिखाओ"),
    ClockCounterClockwise,
  ] as const;
  const similar = [
    tr("Like my last order", "पिछले जैसा"),
    tr("Similar to my last order", "पिछले ऑर्डर जैसा कुछ दिखाओ"),
    Sparkle,
  ] as const;
  const choices: (readonly [string, string, typeof Sparkle])[] = [];
  if (!last) {
    const seasonal =
      weather === "rain"
        ? tr("Rainy-day picks", "बारिश की पसंद")
        : weather === "hot"
          ? tr("Hot-day picks", "गर्मी की पसंद")
          : weather === "cold"
            ? tr("Cold-day picks", "ठंड की पसंद")
            : null;
    choices.push(
      seasonal
        ? [
            seasonal,
            tr("Suggest something for this weather", "मौसम के हिसाब से कुछ सुझाओ"),
            Sparkle,
          ]
        : ideas,
    );
    if (returning) choices.push(favourites, novel);
    else {
      if (budget > 0)
        choices.push([
          tr("Up to ₹" + budget, "₹" + budget + " तक"),
          tr(
            "Suggest something within " + budget,
            budget + " रुपये के अंदर कुछ दिखाओ",
          ),
          CookingPot,
        ]);
      choices.push([
        tr("Light & fresh", "हल्का खाना"),
        tr("Suggest something light", "हल्का खाना दिखाओ"),
        Sparkle,
      ]);
    }
  } else if (last.role === "assistant") {
    if (last.phase === "suggest" && last.foods?.length) {
      if (last.foods.length > 1) {
        choices.push(
          [
            tr("Cheapest", "सबसे सस्ता"),
            tr("Which is cheapest?", "सबसे सस्ता कौन सा है?"),
            Sparkle,
          ],
          [
            tr("Fastest", "सबसे जल्दी"),
            tr("Which is fastest?", "सबसे जल्दी कौन सा है?"),
            ClockCounterClockwise,
          ],
          [
            tr("Best rated", "सबसे अच्छी रेटिंग"),
            tr("Which is highest rated?", "सबसे अच्छी रेटिंग किसकी है?"),
            Sparkle,
          ],
        );
      }
      choices.push([
        tr("More options", "और विकल्प"),
        tr("Show more options", "और विकल्प दिखाओ"),
        CookingPot,
      ]);
      choices.push(returning ? similar : novel);
    } else if (last.phase === "alternative" && !last.preview && !last.order) {
      choices.push(
        [
          tr("My preferences", "मेरी पसंद"),
          tr("What are my preferences?", "मेरी पसंद क्या है?"),
          Sparkle,
        ],
        novel,
      );
    } else if (last.phase === "memory")
      choices.push(...(returning ? [similar, favourites, novel] : [ideas]));
  }
  if (!choices.length) return null;
  return (
    <div className="prompts">
      {choices.map(([label, prompt, Icon]) => (
        <button key={label} disabled={disabled} onClick={() => send(prompt)}>
          <Icon />
          {label}
        </button>
      ))}
    </div>
  );
}
