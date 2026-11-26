import type * as React from "react";

import { cn } from "@/ui/lib/utils";

/**
 * Native select styled to match the other shadcn primitives.
 *
 * A native control is used deliberately: it is keyboard- and screen-reader-friendly
 * with no extra JavaScript, which satisfies the accessibility constraint in the
 * constitution's technology section. Swap for a Radix listbox only if searchable
 * selects become necessary.
 */
export function Select({
  className,
  children,
  ...props
}: React.SelectHTMLAttributes<HTMLSelectElement>) {
  return (
    <select
      className={cn(
        "flex h-9 w-full rounded-md border border-input bg-background px-3 py-2 text-sm shadow-sm focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none disabled:cursor-not-allowed disabled:opacity-50",
        className,
      )}
      {...props}
    >
      {children}
    </select>
  );
}
