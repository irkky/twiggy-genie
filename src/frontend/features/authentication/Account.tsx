"use client";
import { useState } from "react";
import { useForm, useWatch } from "react-hook-form";
import { useQueryClient } from "@tanstack/react-query";
import { ArrowRight } from "@phosphor-icons/react/dist/csr/ArrowRight";
import { MapPin } from "@phosphor-icons/react/dist/csr/MapPin";
import { Moon } from "@phosphor-icons/react/dist/csr/Moon";
import { Sun } from "@phosphor-icons/react/dist/csr/Sun";
import { TerminalWindow } from "@phosphor-icons/react/dist/csr/TerminalWindow";
import { cities } from "@/shared/constants/cities";
import { diets, risks } from "@/shared/constants/dietary";
import type { Profile } from "@/shared/types/profile";
import { api } from "@/frontend/services/api-client";
import { set, show, fail, fresh } from "@/frontend/store/ui-store";
import type { User } from "./profile";
import { Button } from "@/frontend/components/ui/Button";
export function ProfilePanel({ user }: { user: User }) {
  const {
    register,
    handleSubmit,
    setValue,
    control,
    formState: { isSubmitting },
  } = useForm<Profile>({ defaultValues: user.profile });
  const [lat, lng] = useWatch({ control, name: ["lat", "lng"] });
  const [dark, D] = useState(document.documentElement.dataset.theme === "dark");
  const qc = useQueryClient();
  async function save(data: Profile) {
    try {
      await api(
        "profile",
        {
          ...data,
          allergens: data.allergens || [],
          lat: data.lat || undefined,
          lng: data.lng || undefined,
        },
        "PATCH",
      );
      await qc.invalidateQueries();
      fresh();
      set({ notice: "Preferences saved" });
    } catch (e) {
      fail(e);
    }
  }
  async function logout() {
    try {
      await api("auth/sign-out", {});
      await api("logout", {});
      localStorage.removeItem("twig-thread");
      history.replaceState(null, "", "/");
      location.reload();
    } catch (e) {
      fail(e);
    }
  }
  return (
    <div className="stack">
      <div className="between">
        <h3>{user.name}</h3>
        <Button variant="outline" onClick={() => show("Account")}>
          {user.name === "Guest" ? "Sign in or register" : "Switch account"}
        </Button>
      </div>
      <form className="stack" onSubmit={handleSubmit(save)}>
        <label>
          Delivery city
          <select
            {...register("city", {
              onChange: () => {
                setValue("lat", undefined);
                setValue("lng", undefined);
                setValue("address", "City centre");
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
          <input {...register("address", { required: true })} />
        </label>
        <button
          className="link"
          type="button"
          onClick={() =>
            navigator.geolocation?.getCurrentPosition(
              (pos) => {
                setValue("lat", pos.coords.latitude);
                setValue("lng", pos.coords.longitude);
              },
              () => fail("Location access unavailable. Using city centre."),
            )
          }
        >
          <MapPin /> Use my coordinates
        </button>
        <small>
          {lat
            ? "Using " + lat?.toFixed(3) + ", " + lng?.toFixed(3)
            : "ETA uses the city centre unless you share coordinates."}
        </small>
        <div className="pair">
          <label>
            Diet
            <select {...register("diet")}>
              {diets.map((x) => (
                <option key={x}>{x}</option>
              ))}
            </select>
          </label>
          <label>
            Budget (₹)
            <input
              type="number"
              min="1"
              max="100000"
              {...register("budget", { valueAsNumber: true, required: true })}
            />
          </label>
        </div>
        <fieldset>
          <legend>Allergens to exclude</legend>
          <div className="pair">
            {risks.map((x) => (
              <label key={x}>
                <input type="checkbox" value={x} {...register("allergens")} />{" "}
                {x.replace("_", " ")}
              </label>
            ))}
          </div>
        </fieldset>
        <div className="pair">
          <label>
            Favourite cuisine
            <input placeholder="Any" {...register("cuisine")} />
          </label>
          <label>
            Preferred spice
            <select
              {...register("spice", {
                setValueAs: (v) => (v === "" ? undefined : Number(v)),
              })}
            >
              <option value="">Any</option>
              {[0, 1, 2, 3, 4, 5].map((x) => (
                <option key={x}>{x}</option>
              ))}
            </select>
          </label>
        </div>
        <Button disabled={isSubmitting}>Save preferences</Button>
      </form>
      <Button
        variant="outline"
        onClick={() => {
          document.documentElement.dataset.theme = dark ? "light" : "dark";
          localStorage.setItem("twig-theme", dark ? "light" : "dark");
          D(!dark);
        }}
      >
        {dark ? <Sun /> : <Moon />}
        {dark ? "Light" : "Dark"} appearance
      </Button>
      <Button variant="outline" onClick={() => show("MCP Playground")}>
        <TerminalWindow /> MCP Playground
      </Button>
      <Button variant="ghost" onClick={logout}>
        Sign out
      </Button>
    </div>
  );
}
export function Account() {
  const [signup, S] = useState(false);
  const {
    register,
    handleSubmit,
    formState: { isSubmitting },
  } = useForm<{ name: string; email: string; password: string }>();
  return (
    <form
      className="stack"
      onSubmit={handleSubmit(async (data) => {
        try {
          await api(signup ? "auth/sign-up/email" : "auth/sign-in/email", data);
          await api("logout", {});
          localStorage.removeItem("twig-thread");
          history.replaceState(null, "", "/?profile=1");
          location.reload();
        } catch (e) {
          fail(e);
        }
      })}
    >
      <h2>{signup ? "Create your account" : "Welcome back"}</h2>
      <p>
        Each account has its own preferences, conversations and cart. Demo data
        stays separate.
      </p>
      {signup && (
        <label>
          Name
          <input required autoComplete="name" {...register("name")} />
        </label>
      )}
      <label>
        Email
        <input
          type="email"
          required
          autoComplete="email"
          {...register("email")}
        />
      </label>
      <label>
        Password
        <input
          type="password"
          autoComplete={signup ? "new-password" : "current-password"}
          required
          minLength={8}
          {...register("password")}
        />
      </label>
      <Button disabled={isSubmitting}>
        {signup ? "Create account" : "Sign in"} <ArrowRight />
      </Button>
      <Button type="button" variant="outline" onClick={() => S(!signup)}>
        {signup ? "Already registered? Sign in" : "Create account"}
      </Button>
      <Button type="button" variant="ghost" onClick={() => show("")}>
        Continue in demo
      </Button>
    </form>
  );
}
