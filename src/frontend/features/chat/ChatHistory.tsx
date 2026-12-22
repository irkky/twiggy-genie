"use client";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Trash } from "@phosphor-icons/react/dist/csr/Trash";
import { api } from "@/frontend/services/api-client";
import { go, set, fresh, useUI } from "@/frontend/store/ui-store";
import { Button } from "@/frontend/components/ui/Button";
export function History() {
  const qc = useQueryClient();
  const { data } = useQuery({
    queryKey: ["chats"],
    queryFn: () => api<{ id: string; title: string }[]>("conversations"),
  });
  return (
    <div className="stack">
      <Button onClick={fresh}>New conversation</Button>
      {!data?.length && <p>Your past chats will appear here.</p>}
      {data?.map((t) => (
        <div className="between" key={t.id}>
          <button
            className="link"
            onClick={async () => {
              set({
                messages: await api("conversations/" + t.id),
                thread: t.id,
              });
              localStorage.setItem("twig-thread", t.id);
              go("Genie");
            }}
          >
            {t.title}
          </button>
          <button
            aria-label="Delete conversation"
            onClick={async () => {
              if (!confirm("Delete this conversation?")) return;
              await api("conversations/" + t.id, undefined, "DELETE");
              if (t.id === useUI.getState().thread) fresh();
              qc.invalidateQueries();
            }}
          >
            <Trash />
          </button>
        </div>
      ))}
    </div>
  );
}
