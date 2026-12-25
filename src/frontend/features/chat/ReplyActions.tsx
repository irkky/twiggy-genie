import { SpeakerHigh } from "@phosphor-icons/react/dist/csr/SpeakerHigh";
import { Stop } from "@phosphor-icons/react/dist/csr/Stop";
import type { Playback } from "./playback";
import { useMutation } from "@tanstack/react-query";
import { ThumbsUp } from "@phosphor-icons/react/dist/csr/ThumbsUp";
import { ThumbsDown } from "@phosphor-icons/react/dist/csr/ThumbsDown";
import { Copy } from "@phosphor-icons/react/dist/csr/Copy";
import { ArrowsClockwise } from "@phosphor-icons/react/dist/csr/ArrowsClockwise";
import { api } from "@/frontend/services/api-client";
import { set, fail, useUI } from "@/frontend/store/ui-store";
import type { Message } from "@/shared/types/message";

export function ReplyActions({
  message,
  onReplay,
  onStop,
  playback,
  recording,
  thread,
  hi,
  retry,
  disabled,
}: {
  message: Message;
  onReplay: () => void;
  onStop: () => void;
  playback?: Playback;
  recording: boolean;
  thread?: string;
  hi: boolean;
  retry?: () => void;
  disabled: boolean;
}) {
  const tr = (en: string, hindi: string) => (hi ? hindi : en);
  const vote = useMutation({
    mutationFn: (feedback: Message["feedback"]) =>
      api(
        "conversations/" + thread,
        { revision: message.revision, feedback: feedback ?? null },
        "PATCH",
      ),
    onSuccess: (_, feedback) => {
      if (useUI.getState().thread !== thread) return;
      set((s) => ({
        messages: s.messages.map((m) =>
          m.role === "assistant" && m.revision === message.revision
            ? { ...m, feedback }
            : m,
        ),
      }));
    },
    onError: fail,
  });
  async function copy() {
    try {
      await navigator.clipboard.writeText(message.text);
      set({ notice: tr("Reply copied", "जवाब कॉपी किया") });
    } catch {
      fail(
        tr(
          "Copy unavailable. Select the text to copy it.",
          "कॉपी करने के लिए जवाब का टेक्स्ट चुनें।",
        ),
      );
    }
  }
  const playing = playback && !playback.error;
  const listenLabel = playing
    ? tr("Stop playback", "सुनना रोकें")
    : tr("Replay reply", "फिर से सुनें");
  const copyLabel = tr("Copy reply", "जवाब कॉपी करें");
  return (
    <>
      {playback?.error && <small role="alert">{playback.error}</small>}
      <div className="replyActions">
        <button
          className="icon"
          title={listenLabel}
          aria-label={listenLabel}
          disabled={recording}
          onClick={playing ? onStop : onReplay}
        >
          {playing ? <Stop /> : <SpeakerHigh />}
        </button>
        <button
          className="icon"
          title={copyLabel}
          aria-label={copyLabel}
          onClick={copy}
        >
          <Copy />
        </button>
        {thread &&
          message.revision != null &&
          (["up", "down"] as const).map((value) => {
            const Icon = value === "up" ? ThumbsUp : ThumbsDown;
            const label =
              value === "up"
                ? tr("Helpful", "मददगार")
                : tr("Not helpful", "मददगार नहीं");
            const active = message.feedback === value;
            return (
              <button
                key={value}
                className="icon"
                title={label}
                aria-label={label}
                aria-pressed={active}
                disabled={vote.isPending}
                onClick={() => vote.mutate(active ? undefined : value)}
              >
                <Icon weight={active ? "fill" : "regular"} />
              </button>
            );
          })}
        {retry && (
          <button className="tiny" disabled={disabled} onClick={retry}>
            <ArrowsClockwise />
            {tr("Retry", "फिर पूछें")}
          </button>
        )}
      </div>
    </>
  );
}
