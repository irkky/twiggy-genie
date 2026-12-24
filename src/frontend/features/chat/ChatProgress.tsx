import type { Tool } from "@/shared/contracts/mcp-tools";
import { Genie } from "@/frontend/components/illustrations/Genie";
import type { Meal } from "@/shared/recommendations";
import type { User } from "../authentication/profile";
import { price } from "@/frontend/utils/currency";

const steps: Record<Tool, [string, string]> = {
  search_restaurants: [
    "Finding nearby dishes that fit your diet",
    "आपके आहार के अनुसार आसपास के व्यंजन खोज रहा हूँ",
  ],
  get_menu: ["Checking the restaurant menu", "रेस्टोरेंट का मेन्यू देख रहा हूँ"],
  get_recommendations: [
    "Comparing prices and delivery times",
    "आपकी पसंद के अनुसार कीमत और डिलीवरी का समय देख रहा हूँ",
  ],
  view_cart: ["Checking your cart and budget", "आपका कार्ट और बजट देख रहा हूँ"],
  get_order_history: ["Looking up your past orders", "आपके पिछले ऑर्डर देख रहा हूँ"],
  add_to_cart: ["Adding to your cart", "कार्ट में जोड़ रहा हूँ"],
  update_cart_item: ["Updating the quantity", "मात्रा बदल रहा हूँ"],
  replace_cart_item: ["Swapping dishes", "व्यंजन बदल रहा हूँ"],
  remove_from_cart: ["Removing an item", "कार्ट से हटा रहा हूँ"],
  clear_cart: ["Clearing your cart", "कार्ट खाली कर रहा हूँ"],
  reorder: [
    "Checking your previous order for availability",
    "पिछले ऑर्डर की उपलब्धता जाँच रहा हूँ",
  ],
  preview_order: ["Reviewing your order total", "ऑर्डर का कुल खर्च जाँच रहा हूँ"],
  place_order: ["Placing your confirmed order", "आपका ऑर्डर कर रहा हूँ"],
  cancel_order: ["Requesting cancellation", "ऑर्डर रद्द करने का अनुरोध भेज रहा हूँ"],
  track_order: ["Checking delivery progress", "डिलीवरी की स्थिति देख रहा हूँ"],
};
export function stepLabel(tool: string, hi: boolean) {
  return (
    steps[tool as Tool]?.[hi ? 1 : 0] ??
    (hi ? "आपका संदेश समझ रहा हूँ" : "Reading your request")
  );
}
export function Progress({
  tool,
  hi,
  stream,
}: {
  tool: string;
  hi: boolean;
  stream: string;
}) {
  return (
    <div className="genieProgress" role="status">
      <Genie />
      <div>
        {tool && stream && <small>{stepLabel(tool, hi)}…</small>}
        <span>{stream || stepLabel(tool, hi) + "…"}</span>
      </div>
    </div>
  );
}
const greetings: Record<Meal, [string, string]> = {
  breakfast: ["Good morning", "सुप्रभात"],
  lunch: ["Ready for lunch", "दोपहर के खाने का समय"],
  "evening snacks": ["Snack time", "नाश्ते का समय"],
  dinner: ["Good evening", "शुभ संध्या"],
  "late night": ["Up late", "देर रात की भूख"],
};
export function Welcome({
  user,
  meal,
  hi,
}: {
  user: User;
  meal: Meal;
  hi: boolean;
}) {
  const { cuisine, diet, budget } = user.profile;
  const food =
    cuisine?.trim() ||
    {
      veg: ["vegetarian", "शाकाहारी"],
      jain: ["Jain", "जैन"],
      eggetarian: ["egg-friendly", "अंडे वाले"],
      nonveg: ["veg and non-veg", "शाकाहारी और मांसाहारी"],
    }[diet][hi ? 1 : 0];
  const name = user.email ? ", " + user.name.trim().split(/\s+/)[0] : "";
  return (
    <>
      {greetings[meal][hi ? 1 : 0]}
      {name}
      {meal === "late night" || meal === "lunch" ? "? " : "! "}
      {hi
        ? price(budget) + " के अंदर " + food + " विकल्प खोजें?"
        : "Let’s find " + food + " options within " + price(budget) + "."}
    </>
  );
}
