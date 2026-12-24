// Only skip interpretation when the local parser understands the whole request.
// Keep unfamiliar dish names and cuisines available to the interpreter.
export function isPreferenceSearch(text: string) {
  const remaining = text
    .replace(
      /\b(?:no|without|avoid) (?:peanuts?|dairy|gluten|soy|eggs?|tree nuts?)\b/g,
      " ",
    )
    .replace(
      /\b(?:order|get|me|i|am|want|find|show|suggest|recommend|please|kuch|hai|chahiye|something|anything|food|for|dinner|lunch|snack|breakfast|meal|dish|a|an|that|arrives?|in|within|and|only|spicy|mild|light|vegetarian|veg|jain)\b/g,
      " ",
    );
  return /^[\s,.!?]*$/.test(remaining);
}
