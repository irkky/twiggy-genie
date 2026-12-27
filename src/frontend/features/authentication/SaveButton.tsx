"use client";
import { createContext, useContext } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { Heart } from "@phosphor-icons/react/dist/csr/Heart";
import { api } from "@/frontend/services/api-client";
import type { Favourite, Saved, AddressLabel } from "@/shared/schemas/saved";
import type { User } from "./profile";
import { effect } from "@/frontend/sound/effects";
import { fail } from "@/frontend/store/ui-store";
export const SavedContext = createContext<Saved | null | undefined>(null);
export function useSaved() {
  const qc = useQueryClient();
  return useMutation({
    scope: { id: "saved-items" },
    mutationFn: (
      change:
        | (Pick<Favourite, "kind" | "id"> & { save: boolean })
        | { removeAddress: AddressLabel },
    ) => api<Saved>("profile/saved", change),
    onSuccess: (saved, change) => {
      qc.setQueryData<User>(["user"], (u) => u && { ...u, saved });
      if (
        "save" in change &&
        change.save &&
        saved.favourites.some(
          (x) => x.kind === change.kind && x.id === change.id,
        )
      )
        effect("favourite");
    },
    onError: fail,
  });
}
export function SaveButton({
  kind,
  id,
  compactName,
  removeName,
  saved,
}: {
  kind: Favourite["kind"];
  id: string;
  compactName?: string;
  removeName?: string;
  saved?: Saved | null;
}) {
  const { mutate, isPending } = useSaved();
  const current = useContext(SavedContext);
  const on = !!(saved ?? current)?.favourites.some(
    (f) => f.kind === kind && f.id === id,
  );
  return (
    <button
      className={compactName ? "saveHeart cardHeart" : "saveHeart"}
      aria-label={
        removeName
          ? "Remove " + removeName
          : "Save " + kind + (compactName ? " " + compactName : "")
      }
      aria-pressed={removeName ? undefined : on}
      disabled={isPending}
      onClick={() => mutate({ kind, id, save: !on })}
    >
      <Heart weight={on ? "fill" : "regular"} />
      {!compactName && !removeName && (on ? "Saved " : "Save ") + kind}
    </button>
  );
}
