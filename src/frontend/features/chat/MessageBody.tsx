import type { Message } from "@/shared/types/message";

function day(at: number) {
  return new Date(at).toDateString();
}
export function DayDivider({
  at,
  prior,
  hi,
}: {
  at?: number;
  prior?: number;
  hi: boolean;
}) {
  if (!at || (prior && day(at) === day(prior))) return null;
  const today = new Date();
  const yesterday = new Date(today);
  yesterday.setDate(today.getDate() - 1);
  const label =
    day(at) === today.toDateString()
      ? hi
        ? "आज"
        : "Today"
      : day(at) === yesterday.toDateString()
        ? hi
          ? "कल"
          : "Yesterday"
        : new Date(at).toLocaleDateString(hi ? "hi-IN" : "en-IN", {
            dateStyle: "medium",
          });
  return <div className="dayDivider">{label}</div>;
}
export function MessageTime({ at, hi }: { at?: number; hi: boolean }) {
  if (!at) return null;
  const date = new Date(at);
  return (
    <time dateTime={date.toISOString()} className="messageTime">
      {date.toLocaleTimeString(hi ? "hi-IN" : "en-IN", {
        hour: "numeric",
        minute: "2-digit",
      })}
    </time>
  );
}

// Decorate plain text only. Copy, feedback and speech still use the original.
function emphasize(line: string) {
  return line
    .split(
      /(₹[\d,]+(?:\.\d+)?|\d+\s*(?:minutes?\b|min\b|मिनट)|\d(?:\.\d)?\/5|\*\*[^*\n]+\*\*)/g,
    )
    .map((part, i) =>
      i % 2 ? (
        <strong key={i}>
          {part.startsWith("**") ? part.slice(2, -2) : part}
        </strong>
      ) : (
        part
      ),
    );
}
const bullet = /^\s*(?:[-*•]|\d+[.)])\s+/;
export function MessageBody({
  message,
  live,
}: {
  message: Message;
  live: boolean;
}) {
  const { role, text } = message;
  const lang = /[\u0900-\u097f]/.test(text)
    ? "hi"
    : /\b(?:dikhao|chahiye|kaunsa|mera|kya|hai|mujhe|lagbhag|kareeb|khaali|kaise|karun)\b/i.test(
          text,
        )
      ? "hi-Latn"
      : "en";
  if (role === "user") return <p lang={lang}>{text}</p>;
  const blocks = text.split(/\n{2,}/).flatMap((block) => {
    if (block.length < 220 || block.includes("\n")) return [block];
    const paragraphs: string[] = [];
    for (const sentence of new Intl.Segmenter("en", {
      granularity: "sentence",
    }).segment(block)) {
      if ((paragraphs.at(-1)?.length ?? 120) >= 120)
        paragraphs.push(sentence.segment);
      else paragraphs[paragraphs.length - 1] += sentence.segment;
    }
    return paragraphs;
  });
  return (
    <div
      className="replyText"
      lang={lang}
      aria-live={live ? "polite" : undefined}
    >
      {blocks.map((block, i) => {
        const lines = block.split("\n");
        const start = lines.findIndex((line) => bullet.test(line));
        if (start < 0 || !lines.slice(start).every((line) => bullet.test(line)))
          return <p key={i}>{emphasize(block)}</p>;
        const List = /^\s*\d/.test(lines[start]) ? "ol" : "ul";
        return (
          <div key={i}>
            {start > 0 && <p>{emphasize(lines.slice(0, start).join("\n"))}</p>}
            <List>
              {lines.slice(start).map((line, j) => (
                <li key={j}>{emphasize(line.replace(bullet, ""))}</li>
              ))}
            </List>
          </div>
        );
      })}
    </div>
  );
}
