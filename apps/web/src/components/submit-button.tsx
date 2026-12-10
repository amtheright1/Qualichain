"use client";

import type { ReactNode } from "react";
import { useFormStatus } from "react-dom";

export function SubmitButton({
  label,
  pendingLabel,
  className = "btn btn-primary",
  children,
}: {
  label: string;
  pendingLabel?: string;
  className?: string;
  children?: ReactNode;
}) {
  const { pending } = useFormStatus();
  return (
    <button type="submit" className={className} disabled={pending} aria-busy={pending}>
      {children}
      {pending ? (pendingLabel ?? "…") : label}
    </button>
  );
}
