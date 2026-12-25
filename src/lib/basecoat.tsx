import { useEffect, useId, useRef } from "react";
import { ChevronsUpDown } from "lucide-react";

declare global {
  interface Window {
    basecoat?: {
      init: (name: string, opts?: { force?: boolean }) => void;
      initAll: (opts?: { force?: boolean }) => void;
      refresh: (el: Element) => void;
    };
  }
}

interface BasecoatToasterElement extends HTMLOListElement {
  toast?: (config: {
    category?: "info" | "success" | "warning" | "error" | "loading";
    title?: string;
    description?: string;
    duration?: number;
  }) => void;
}

export function showToast(
  category: "info" | "success" | "warning" | "error",
  title: string,
  description?: string
): void {
  const host = document.getElementById("toaster") as BasecoatToasterElement | null;
  if (host && typeof host.toast !== "function") {
    window.basecoat?.init("toaster");
  }
  host?.toast?.({ category, title, description, duration: 3500 });
}

export interface SelectOption {
  value: string;
  label: string;
}

interface BasecoatSelectProps {
  value: string;
  options: SelectOption[];
  onChange: (value: string) => void;
  placeholder?: string;
  ariaLabel?: string;
  align?: "start" | "end";
  triggerClassName?: string;
  className?: string;
}

/**
 * Semantic Basecoat `.select` wrapper synced cleanly with React state.
 */
export function BasecoatSelect({
  value,
  options,
  onChange,
  placeholder = "Select…",
  ariaLabel,
  align = "start",
  triggerClassName = "",
  className = "",
}: BasecoatSelectProps) {
  const reactId = useId().replace(/:/g, "");
  const id = `bc-select-${reactId}`;
  const rootRef = useRef<HTMLDivElement | null>(null);
  const onChangeRef = useRef(onChange);
  onChangeRef.current = onChange;

  const selectedLabel = options.find((o) => o.value === value)?.label ?? placeholder;

  useEffect(() => {
    const el = rootRef.current;
    if (!el) return;
    window.basecoat?.init("select");

    const handler = (e: Event) => {
      const detail = (e as CustomEvent<{ value?: string }>).detail;
      if (typeof detail?.value === "string") {
        onChangeRef.current(detail.value);
      }
    };
    el.addEventListener("change", handler);
    return () => el.removeEventListener("change", handler);
  }, []);

  // Re-sync Basecoat's option list if options or value change from React
  useEffect(() => {
    const el = rootRef.current;
    if (!el) return;
    window.basecoat?.refresh(el);
  }, [options, value]);

  return (
    <div ref={rootRef} id={id} className={`select ${className}`}>
      <button
        type="button"
        id={`${id}-trigger`}
        className={`btn justify-between font-normal ${triggerClassName}`}
        data-variant="outline"
        data-size="sm"
        aria-haspopup="listbox"
        aria-expanded="false"
        aria-controls={`${id}-listbox`}
        aria-label={ariaLabel}
      >
        <span className="truncate">{selectedLabel}</span>
        <ChevronsUpDown className="size-3.5 shrink-0 text-muted-foreground" />
      </button>

      <div id={`${id}-popover`} data-popover="" data-align={align} aria-hidden="true">
        <div role="listbox" id={`${id}-listbox`} aria-labelledby={`${id}-trigger`}>
          {options.map((opt, idx) => (
            <div
              key={opt.value}
              id={`${id}-opt-${idx}`}
              role="option"
              data-value={opt.value}
              aria-selected={opt.value === value ? "true" : undefined}
            >
              {opt.label}
            </div>
          ))}
        </div>
      </div>

      <input type="hidden" name={`${id}-value`} value={value} readOnly />
    </div>
  );
}
