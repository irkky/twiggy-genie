"use client";
import { Slot } from "@radix-ui/react-slot";
import { cva, type VariantProps } from "class-variance-authority";
import { twMerge } from "tailwind-merge";
import { clsx } from "clsx";
const button = cva("btn", {
  variants: {
    variant: {
      default: "solid",
      outline: "outlineBtn",
      ghost: "ghost",
      accent: "accent",
    },
  },
  defaultVariants: { variant: "default" },
});
export function Button({
  className,
  asChild,
  variant,
  ...props
}: React.ComponentProps<"button"> &
  VariantProps<typeof button> & { asChild?: boolean }) {
  const Comp = asChild ? Slot : "button";
  return (
    <Comp
      className={twMerge(clsx(button({ variant }), className))}
      {...props}
    />
  );
}
