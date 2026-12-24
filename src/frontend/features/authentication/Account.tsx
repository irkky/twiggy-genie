"use client";
import { useState } from "react";
import { useForm } from "react-hook-form";
import { ArrowRight } from "@phosphor-icons/react/dist/csr/ArrowRight";
import { api } from "@/frontend/services/api-client";
import { show, fail } from "@/frontend/store/ui-store";
import { Button } from "@/frontend/components/ui/Button";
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
        Back to Twiggy Genie
      </Button>
    </form>
  );
}
