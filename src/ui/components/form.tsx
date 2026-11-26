import type * as React from "react";

import { Label } from "@/ui/components/label";
import { cn } from "@/ui/lib/utils";

export interface FormFieldProps {
  /** `id` of the control this label describes. */
  htmlFor: string;
  label: string;
  /** Validation message shown under the control; also wired to aria-describedby. */
  error?: string | undefined;
  required?: boolean;
  hint?: string;
  className?: string;
  children: React.ReactNode;
}

/**
 * Accessible label + control + error wrapper.
 *
 * Deliberately dependency-free so that Phase 1 has no form-library coupling; the
 * react-hook-form resolver is introduced with the first data-entry screen.
 */
export function FormField({
  htmlFor,
  label,
  error,
  required = false,
  hint,
  className,
  children,
}: FormFieldProps) {
  const errorId = `${htmlFor}-error`;
  const hintId = `${htmlFor}-hint`;

  return (
    <div className={cn("flex flex-col gap-2", className)}>
      <Label htmlFor={htmlFor}>
        {label}
        {required ? (
          <span className="text-destructive" aria-hidden="true">
            {" *"}
          </span>
        ) : null}
      </Label>
      {children}
      {hint ? (
        <p id={hintId} className="text-xs text-muted-foreground">
          {hint}
        </p>
      ) : null}
      {error ? (
        <p id={errorId} role="alert" className="text-xs text-destructive">
          {error}
        </p>
      ) : null}
    </div>
  );
}
