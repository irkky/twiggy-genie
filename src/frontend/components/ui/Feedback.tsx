"use client";
import { useState, useEffect } from "react";
import { CheckCircle } from "@phosphor-icons/react/dist/csr/CheckCircle";
import { WarningCircle } from "@phosphor-icons/react/dist/csr/WarningCircle";
import { X } from "@phosphor-icons/react/dist/csr/X";
import { set, type UI } from "@/frontend/store/ui-store";

export function Notice({ notice }: { notice: UI["notice"] }) {
  const error = typeof notice !== "string";
  const [hovered, hover] = useState(false);
  const [focused, focus] = useState(false);
  useEffect(() => {
    if (hovered || focused) return;
    const timer = setTimeout(() => set({ notice: "" }), error ? 9000 : 4500);
    return () => clearTimeout(timer);
  }, [notice, error, hovered, focused]);
  const Icon = error ? WarningCircle : CheckCircle;
  return (
    <div
      className="notice"
      data-error={error}
      onMouseEnter={() => hover(true)}
      onMouseLeave={() => hover(false)}
      onFocus={() => focus(true)}
      onBlur={() => focus(false)}
    >
      <Icon aria-hidden weight="fill" size={23} />
      <span role={error ? "alert" : "status"}>
        {error ? notice.error : notice}
      </span>
      <button
        className="icon"
        aria-label="Dismiss notification"
        onClick={() => set({ notice: "" })}
      >
        <X />
      </button>
    </div>
  );
}

export function Placeholder({ label }: { label: string }) {
  return (
    <div role="status" aria-label={label} className="placeholderLines">
      <span className="sr-only">{label}</span>
      <i />
      <i />
      <i />
    </div>
  );
}

export function EmptyState({
  icon,
  title,
  children,
  action,
}: {
  icon: React.ReactNode;
  title: string;
  children: React.ReactNode;
  action?: React.ReactNode;
}) {
  return (
    <div className="emptyState">
      <div className="stateIcon" aria-hidden>
        {icon}
      </div>
      <h2>{title}</h2>
      <p>{children}</p>
      {action}
    </div>
  );
}
