import type { SearchControl } from "./schemas/chat";

export function controlText(action: SearchControl, hi: boolean, dish?: string) {
  switch (action.kind) {
    case "dish":
      if (action.question === "allergens")
        return hi
          ? dish + " में कौन से एलर्जेन दर्ज हैं?"
          : "Which allergens are listed for " + dish + "?";
      if (action.question === "spice")
        return hi ? dish + " कितना तीखा है?" : "How spicy is " + dish + "?";
      return hi ? dish + " के बारे में बताओ" : "Tell me about " + dish;
    case "spice":
      return action.value === "any"
        ? hi
          ? "तीखेपन की शर्त हटाओ"
          : "Remove the spice filter"
        : action.value === "mild"
          ? hi
            ? "हल्का दिखाओ"
            : "Mild"
          : hi
            ? "तीखा दिखाओ"
            : "Spicy";
    case "eta":
      return action.value === null
        ? hi
          ? "समय की सीमा हटाओ"
          : "Any delivery time"
        : hi
          ? action.value + " मिनट के अंदर"
          : "Within " + action.value + " minutes";
    default:
      return hi
        ? (action.kind === "each" ? "हर डिश " : "") + "₹" + action.value + " तक"
        : "Up to " + action.value + (action.kind === "each" ? " each" : "");
  }
}
