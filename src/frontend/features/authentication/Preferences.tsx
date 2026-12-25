"use client";
import { useState } from "react";
import { useForm, useWatch } from "react-hook-form";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { MapPin } from "@phosphor-icons/react/dist/csr/MapPin";
import { Trash } from "@phosphor-icons/react/dist/csr/Trash";
import { cities } from "@/shared/constants/cities";
import { diets, risks } from "@/shared/constants/dietary";
import type { Profile } from "@/shared/types/profile";
import type { AddressLabel } from "@/shared/schemas/saved";

import { fail, fresh, set } from "@/frontend/store/ui-store";
import { Button } from "@/frontend/components/ui/Button";
import { saveProfile, type User } from "./profile";
import { useSaved } from "./SaveButton";
export const dietNames = {
  veg: "Vegetarian",
  jain: "Jain",
  eggetarian: "Eggetarian",
  nonveg: "Non-vegetarian",
};
function usePreferences() {
  const qc = useQueryClient();
  return useMutation({
    mutationKey: ["profile-save"],
    scope: { id: "saved-items" },
    mutationFn: (data: object) => saveProfile(qc, data),
    onSuccess: () => {
      fresh();
      set({ notice: "Preferences saved" });
    },
    onError: fail,
  });
}
export function Preferences({ user }: { user: User }) {
  const { register, handleSubmit, control, setValue } = useForm<Profile>({
    defaultValues: user.profile,
  });
  const { mutate, isPending } = usePreferences();
  const cuisine = useWatch({ control, name: "cuisine" });
  return (
    <form
      className="stack"
      onSubmit={handleSubmit((data) =>
        mutate({ ...data, allergens: data.allergens || [] }),
      )}
    >
      <div className="pair">
        <label>
          Diet
          <select {...register("diet")}>
            {diets.map((x) => (
              <option key={x} value={x}>
                {dietNames[x]}
              </option>
            ))}
          </select>
        </label>
        <label>
          Budget (₹)
          <input
            type="number"
            required
            min="1"
            max="100000"
            {...register("budget", { valueAsNumber: true })}
          />
        </label>
      </div>
      <fieldset>
        <legend>Allergens to exclude</legend>
        <div className="choiceChips">
          {risks.map((x) => (
            <label key={x}>
              <input type="checkbox" value={x} {...register("allergens")} />
              {x.replace("_", " ")}
            </label>
          ))}
        </div>
      </fieldset>
      <label>
        Favourite cuisine
        <input placeholder="Any" maxLength={50} {...register("cuisine")} />
      </label>
      <div className="choiceChips">
        {["South Indian", "North Indian", "Chinese", "Street Food"].map((x) => (
          <button
            key={x}
            type="button"
            aria-pressed={cuisine === x}
            onClick={() => setValue("cuisine", cuisine === x ? "" : x)}
          >
            {x}
          </button>
        ))}
      </div>
      <label>
        Preferred spice
        <select
          {...register("spice", {
            setValueAs: (v) => (v === "" || v == null ? undefined : Number(v)),
          })}
        >
          <option value="">Any</option>
          {[0, 1, 2, 3, 4, 5].map((x) => (
            <option key={x} value={x}>
              {x}
              {x === 0 ? " · No spice" : x === 5 ? " · Very hot" : ""}
            </option>
          ))}
        </select>
      </label>
      <Button disabled={isPending}>Save preferences</Button>
    </form>
  );
}
export function Addresses({ user }: { user: User }) {
  const { profile: p, saved } = user;
  const { register, control, setValue, handleSubmit, reset } = useForm<Profile>(
    { defaultValues: p },
  );
  const [lat, lng] = useWatch({ control, name: ["lat", "lng"] });
  const [label, choose] = useState<AddressLabel>();
  const [locating, locate] = useState(false);
  const { mutate, isPending } = usePreferences();
  const remove = useSaved();
  const busy = locating || isPending || remove.isPending;
  function clearLocation() {
    setValue("lat", undefined);
    setValue("lng", undefined);
  }
  return (
    <div className="stack">
      <div className="accountList">
        {(["Home", "Work"] as const).map((key) => {
          const d = saved?.addresses[key];
          return (
            <div className="savedRow" key={key}>
              <button
                disabled={busy}
                onClick={() => {
                  choose(key);
                  reset({
                    ...p,
                    lat: undefined,
                    lng: undefined,
                    ...(d ?? { address: "" }),
                  });
                }}
              >
                <MapPin />
                <span>
                  <b>{key}</b>
                  <small>{d ? d.address + ", " + d.city : "Add address"}</small>
                </span>
              </button>
              {d && (
                <>
                  <button
                    className="link"
                    disabled={busy}
                    onClick={() => mutate({ destination: d })}
                  >
                    Use {key}
                  </button>
                  <button
                    aria-label={"Remove " + key}
                    className="icon"
                    disabled={busy}
                    onClick={() => {
                      if (
                        confirm(
                          "Remove this saved address? Your current delivery location stays the same.",
                        )
                      ) {
                        remove.mutate({ removeAddress: key });
                        choose(undefined);
                        reset(p);
                      }
                    }}
                  >
                    <Trash />
                  </button>
                </>
              )}
            </div>
          );
        })}
      </div>
      <form
        className="stack"
        onSubmit={handleSubmit((data) =>
          mutate({ destination: data, saveAs: label }),
        )}
      >
        <h3>{label ? "Edit " + label : "Delivery address"}</h3>
        <label>
          Delivery city
          <select
            disabled={locating}
            {...register("city", {
              onChange: () => {
                clearLocation();
                setValue("address", "");
              },
            })}
          >
            {Object.keys(cities).map((x) => (
              <option key={x}>{x}</option>
            ))}
          </select>
        </label>
        <label>
          Address
          <input
            required
            disabled={locating}
            maxLength={220}
            {...register("address", { onChange: clearLocation })}
          />
        </label>
        <button
          type="button"
          className="link"
          disabled={busy}
          onClick={() => {
            if (!navigator.geolocation) return fail("Location is unavailable.");
            locate(true);
            navigator.geolocation.getCurrentPosition(
              (pos) => {
                setValue("lat", pos.coords.latitude);
                setValue("lng", pos.coords.longitude);
                locate(false);
              },
              () => {
                locate(false);
                fail("Location unavailable. Enter your address manually.");
              },
              { timeout: 10000 },
            );
          }}
        >
          <MapPin />
          {locating ? "Locating…" : "Use my coordinates"}
        </button>
        <small>
          {lat != null && lng != null
            ? "Using " + lat.toFixed(3) + ", " + lng.toFixed(3)
            : "ETA uses the city centre unless you share coordinates."}
        </small>
        <label>
          Save as
          <select
            value={label ?? ""}
            onChange={(e) =>
              choose((e.target.value as AddressLabel) || undefined)
            }
          >
            <option value="">Current delivery only</option>
            <option>Home</option>
            <option>Work</option>
          </select>
        </label>
        <Button disabled={busy}>
          {isPending
            ? "Updating delivery address…"
            : label
              ? "Save and use " + label
              : "Update delivery address"}
        </Button>
      </form>
    </div>
  );
}
