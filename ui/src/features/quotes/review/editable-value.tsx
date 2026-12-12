import { type KeyboardEvent, useState } from "react";

import { Input } from "@/components/ui/input";
import { useReportDraft } from "@/features/quotes/review/review-drafts";
import { cn } from "@/lib/utils";

interface EditableValueProps {
  id?: string;
  label: string;
  value: string | null;
  placeholder: string;
  inputMode?: "numeric" | "decimal";
  disabled?: boolean;
  invalid?: boolean;
  className?: string;
  validate?: (value: string) => string | undefined;
  onSave: (value: string | null) => void;
}

export function EditableValue({
  id,
  label,
  value,
  placeholder,
  inputMode,
  disabled,
  invalid,
  className,
  validate,
  onSave,
}: EditableValueProps) {
  const [draft, setDraft] = useState(value ?? "");
  const [problem, setProblem] = useState<string>();
  useReportDraft(draft.trim() !== (value ?? ""));

  function commit() {
    const next = draft.trim();
    if (next === (value ?? "")) {
      setProblem(undefined);
      return;
    }
    if (!next) {
      setDraft(value ?? "");
      setProblem(undefined);
      onSave(null);
      return;
    }
    const error = validate?.(next);
    setProblem(error);
    if (!error) {
      onSave(next);
    }
  }

  function handleKeyDown(event: KeyboardEvent<HTMLInputElement>) {
    if (event.key === "Enter") {
      event.currentTarget.blur();
    }
    if (event.key === "Escape") {
      setDraft(value ?? "");
      setProblem(undefined);
    }
  }

  return (
    <span className="flex flex-col gap-1">
      <Input
        id={id}
        aria-label={label}
        value={draft}
        placeholder={placeholder}
        inputMode={inputMode}
        disabled={disabled}
        aria-invalid={invalid || Boolean(problem)}
        onChange={(event) => setDraft(event.target.value)}
        onBlur={commit}
        onKeyDown={handleKeyDown}
        className={cn("h-8", className)}
      />
      {problem ? (
        <span role="alert" className="text-xs text-destructive">
          {problem}
        </span>
      ) : null}
    </span>
  );
}
