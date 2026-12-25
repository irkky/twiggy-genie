"use client";
import { useState, useEffect } from "react";
import { useQuery, useQueryClient, useMutation } from "@tanstack/react-query";
import { Trash } from "@phosphor-icons/react/dist/csr/Trash";
import { PushPin } from "@phosphor-icons/react/dist/csr/PushPin";
import { PencilSimple } from "@phosphor-icons/react/dist/csr/PencilSimple";
import { api } from "@/frontend/services/api-client";
import { go, set, fresh, useUI, fail } from "@/frontend/store/ui-store";
import { Placeholder } from "@/frontend/components/ui/Feedback";
import { Button } from "@/frontend/components/ui/Button";
import { useVoiceSettings } from "./voiceSettings";
import type { Message } from "@/shared/types/message";

type Thread = { id: string; title: string; pinned: boolean; updated: string };
export async function resume(id: string) {
  const { sheet, chatSession: session, messages: before } = useUI.getState();
  const messages = await api<Message[]>("conversations/" + id);
  if (
    useUI.getState().sheet !== sheet ||
    useUI.getState().sending ||
    useUI.getState().chatSession !== session ||
    useUI.getState().messages !== before
  )
    return;
  set((s) => ({
    messages,
    thread: id,
    prefill: "",
    chatSession: s.chatSession + 1,
  }));
  localStorage.setItem("twig-thread", id);
  go("Genie");
}
export function History() {
  const qc = useQueryClient();
  const { hi } = useVoiceSettings();
  const tr = (en: string, hindi: string) => (hi ? hindi : en);
  const thread = useUI((s) => s.thread);
  const [query, type] = useState(""),
    [search, filter] = useState(""),
    [editing, edit] = useState<Thread>();
  useEffect(() => {
    const timer = setTimeout(() => filter(query.trim()), 220);
    return () => clearTimeout(timer);
  }, [query]);
  const { data, error, isPending } = useQuery({
    queryKey: ["chats", search],
    queryFn: () =>
      api<Thread[]>("conversations?q=" + encodeURIComponent(search)),
    gcTime: 30_000,
  });
  function hideThread(id: string) {
    qc.setQueriesData<Thread[]>({ queryKey: ["chats"] }, (rows) =>
      rows?.some((t) => t.id === id) ? rows.filter((t) => t.id !== id) : rows,
    );
  }
  const work = useMutation({
    onMutate: async ({ id, change }) => {
      if (change !== "delete") return;
      await qc.cancelQueries({ queryKey: ["chats"] });
      const previous = qc.getQueriesData<Thread[]>({ queryKey: ["chats"] });
      hideThread(id);
      return previous;
    },
    mutationFn: async ({
      id,
      change,
    }: {
      id: string;
      change?: "delete" | { title: string } | { pinned: boolean };
    }) => {
      const path = "conversations/" + id;
      if (!change) {
        await resume(id);
        return;
      }
      if (change === "delete") {
        await api(path, undefined, "DELETE");
        if (id === useUI.getState().thread) fresh();
        qc.removeQueries({ queryKey: ["memory", id] });
      } else await api(path, change, "PATCH");
      edit(undefined);
      if (change === "delete") {
        // A new search may have populated another list during the delete.
        hideThread(id);
      } else await qc.invalidateQueries({ queryKey: ["chats"] });
    },
    onError: (error, { id }, previous) => {
      for (const [key, rows] of previous ?? []) {
        const index = rows?.findIndex((t) => t.id === id) ?? -1;
        if (!rows || index < 0) continue;
        qc.setQueryData<Thread[]>(key, (current) => {
          if (!current) return rows;
          if (current.some((t) => t.id === id)) return current;
          return current.toSpliced(index, 0, rows[index]);
        });
      }
      fail(error);
    },
  });
  const busy = work.isPending;
  return (
    <div className="stack historyList">
      <Button disabled={busy} onClick={fresh}>
        {tr("New conversation", "नई बातचीत")}
      </Button>
      <label>
        {tr("Search conversations", "बातचीत खोजें")}
        <input
          type="search"
          maxLength={100}
          placeholder={tr("Search titles and messages", "नाम या संदेश खोजें")}
          value={query}
          onChange={(e) => {
            type(e.target.value);
            edit(undefined);
          }}
        />
      </label>
      {isPending ? (
        <Placeholder
          label={tr("Loading conversations", "बातचीत लोड हो रही है")}
        />
      ) : error ? (
        <p role="alert">{error.message}</p>
      ) : !data?.length ? (
        <p>
          {search
            ? tr("No conversations found.", "कोई बातचीत नहीं मिली।")
            : tr(
                "Your past chats will appear here.",
                "आपकी पिछली बातचीत यहाँ दिखेगी।",
              )}
        </p>
      ) : null}
      <div>
        {data?.map((t) => {
          const action = (label: string) => label + " · " + t.title;
          return editing?.id === t.id ? (
            <form
              className="stack renameChat"
              key={t.id}
              onSubmit={(e) => {
                e.preventDefault();
                work.mutate({
                  id: t.id,
                  change: { title: editing.title.trim() },
                });
              }}
            >
              <label>
                {tr("Conversation title", "बातचीत का नाम")}
                <input
                  autoFocus
                  value={editing.title}
                  required
                  maxLength={80}
                  onChange={(e) => edit({ ...editing, title: e.target.value })}
                />
              </label>
              <div className="row">
                <Button disabled={busy || !editing.title.trim()}>
                  {tr("Save", "सहेजें")}
                </Button>
                <Button
                  type="button"
                  variant="ghost"
                  onClick={() => edit(undefined)}
                >
                  {tr("Cancel", "रद्द करें")}
                </Button>
              </div>
            </form>
          ) : (
            <div className="historyItem" key={t.id}>
              <button
                disabled={busy}
                aria-current={t.id === thread ? "true" : undefined}
                onClick={() => work.mutate({ id: t.id })}
              >
                <b>{t.title}</b>
                <small>
                  {t.pinned ? tr("Pinned · ", "पिन की गई · ") : ""}
                  {new Date(t.updated).toLocaleDateString(
                    hi ? "hi-IN" : "en-IN",
                    { day: "numeric", month: "short", year: "numeric" },
                  )}
                </small>
              </button>
              <button
                className="icon"
                disabled={busy}
                aria-label={action(
                  t.pinned ? tr("Unpin", "पिन हटाएँ") : tr("Pin", "पिन करें"),
                )}
                onClick={() =>
                  work.mutate({ id: t.id, change: { pinned: !t.pinned } })
                }
              >
                <PushPin weight={t.pinned ? "fill" : "regular"} />
              </button>
              <button
                className="icon"
                disabled={busy}
                aria-label={action(tr("Rename", "नाम बदलें"))}
                onClick={() => edit(t)}
              >
                <PencilSimple />
              </button>
              <button
                className="icon"
                disabled={busy}
                aria-label={action(tr("Delete", "हटाएँ"))}
                onClick={() => {
                  if (
                    confirm(
                      tr(
                        "Delete this conversation and its feedback?",
                        "बातचीत और इसकी प्रतिक्रिया हटाएँ?",
                      ),
                    )
                  )
                    work.mutate({ id: t.id, change: "delete" });
                }}
              >
                <Trash />
              </button>
            </div>
          );
        })}
      </div>
    </div>
  );
}
