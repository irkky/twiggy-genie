import { useEffect, useLayoutEffect, useRef, useState } from "react";
import type { Message } from "@/shared/types/message";

export function useChatScroll(
  messages: Message[],
  busy: boolean,
  text: string,
) {
  const input = useRef<HTMLTextAreaElement>(null);
  const end = useRef<HTMLDivElement>(null);
  const composer = useRef<HTMLDivElement>(null);
  const [away, setAway] = useState(false);
  const reading = useRef(false);
  const count = messages.length;
  const role = messages.at(-1)?.role;

  useLayoutEffect(() => {
    const box = input.current;
    if (!box) return;
    function fit() {
      if (!box) return;
      box.style.height = "auto";
      box.style.height = box.scrollHeight + "px";
    }
    fit();
    window.addEventListener("resize", fit);
    return () => window.removeEventListener("resize", fit);
  }, [text, role]);

  function gap() {
    if (!end.current || !composer.current) return 0;
    return (
      end.current.getBoundingClientRect().bottom -
      composer.current.getBoundingClientRect().top
    );
  }
  function jump() {
    reading.current = false;
    window.scrollBy({ top: Math.max(0, gap() + 12), behavior: "instant" });
  }
  // Only move for a new turn. A tall result should begin at its heading,
  // while a short result can stay beside the user's question.
  useLayoutEffect(() => {
    if (!end.current) return;
    if (role === "user") reading.current = false;
    if (!reading.current) {
      const start =
        role === "assistant"
          ? end.current.parentElement?.querySelector("[data-latest-reply]")
          : null;
      const heading = start ? start.getBoundingClientRect().top - 18 : Infinity;
      const offset = Math.min(Math.max(0, gap() + 12), heading);
      if (offset) window.scrollBy({ top: offset, behavior: "instant" });
    }
  }, [count, role]);

  useEffect(() => {
    const anchor = end.current,
      bar = composer.current;
    if (!anchor || !bar) return;
    let last = window.scrollY;
    function measure() {
      const distance = gap();
      setAway(distance > 28);
      if (busy) {
        if (distance <= 28) reading.current = false;
        else if (window.scrollY < last) reading.current = true;
      }
      last = window.scrollY;
    }
    const observer = new ResizeObserver(measure);
    observer.observe(bar);
    if (anchor.parentElement) observer.observe(anchor.parentElement);
    window.addEventListener("scroll", measure, { passive: true });
    window.addEventListener("resize", measure);
    measure();
    return () => {
      observer.disconnect();
      window.removeEventListener("scroll", measure);
      window.removeEventListener("resize", measure);
    };
  }, [busy, count]);
  return { input, end, composer, away, jump };
}
