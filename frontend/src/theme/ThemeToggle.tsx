import { useEffect, useId, useRef, useState } from "react";
import { Check, Monitor, Moon, Sun } from "lucide-react";
import { useTheme, type ThemePreference } from "./context";

const OPTIONS: Array<{
  value: ThemePreference;
  label: string;
  description: string;
  icon: typeof Sun;
}> = [
  {
    value: "light",
    label: "Light",
    description: "Warm cream and lime",
    icon: Sun,
  },
  {
    value: "dark",
    label: "Dark",
    description: "Charcoal and lime",
    icon: Moon,
  },
  {
    value: "system",
    label: "System",
    description: "Match device setting",
    icon: Monitor,
  },
];

export function ThemeToggle({
  onOpen,
  className = "",
}: {
  onOpen?: () => void;
  className?: string;
}) {
  const { preference, resolvedTheme, setPreference } = useTheme();
  const [open, setOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);
  const buttonRef = useRef<HTMLButtonElement>(null);
  const menuId = useId();

  useEffect(() => {
    if (!open) return;
    const onPointerDown = (event: PointerEvent) => {
      if (!rootRef.current?.contains(event.target as Node)) {
        setOpen(false);
      }
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        setOpen(false);
        buttonRef.current?.focus();
      }
    };
    document.addEventListener("pointerdown", onPointerDown);
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("pointerdown", onPointerDown);
      document.removeEventListener("keydown", onKeyDown);
    };
  }, [open]);

  const ActiveIcon = resolvedTheme === "dark" ? Sun : Moon;
  const label = `Appearance: ${preference} (${resolvedTheme} active)`;

  return (
    <div className={`theme-toggle ${className}`.trim()} ref={rootRef}>
      <button
        ref={buttonRef}
        type="button"
        className="icon-button theme-toggle-button"
        aria-label={label}
        aria-haspopup="menu"
        aria-expanded={open}
        aria-controls={open ? menuId : undefined}
        title={label}
        onClick={() => {
          setOpen((prev) => {
            const next = !prev;
            if (next) onOpen?.();
            return next;
          });
        }}
      >
        <ActiveIcon size={17} aria-hidden="true" />
      </button>
      {open && (
        <div
          id={menuId}
          className="theme-menu"
          role="menu"
          aria-label="Theme preference"
        >
          {OPTIONS.map(({ value, label: optionLabel, icon: Icon }) => {
            const selected = preference === value;
            return (
              <button
                key={value}
                type="button"
                role="menuitemradio"
                aria-checked={selected}
                className={`theme-menu-item${selected ? " active" : ""}`}
                onClick={() => {
                  setPreference(value);
                  setOpen(false);
                  buttonRef.current?.focus();
                }}
              >
                <Icon size={15} aria-hidden="true" />
                <span>{optionLabel}</span>
                {selected && (
                  <Check
                    size={14}
                    className="theme-menu-check"
                    aria-hidden="true"
                  />
                )}
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}

export function ThemeSettingsRow() {
  const { preference, resolvedTheme, setPreference } = useTheme();
  return (
    <div className="setting-row theme-settings-row">
      <div>
        <strong>Appearance</strong>
        <p>
          Choose Light, Dark, or follow your device setting. Currently using{" "}
          {resolvedTheme} mode
          {preference === "system" ? " (System)" : ""}.
        </p>
      </div>
      <div
        className="theme-segmented"
        role="radiogroup"
        aria-label="Appearance theme"
      >
        {OPTIONS.map(({ value, label, icon: Icon }) => {
          const selected = preference === value;
          return (
            <button
              key={value}
              type="button"
              role="radio"
              aria-checked={selected}
              className={`theme-segment${selected ? " active" : ""}`}
              onClick={() => setPreference(value)}
            >
              <Icon size={14} aria-hidden="true" />
              <span>{label}</span>
            </button>
          );
        })}
      </div>
    </div>
  );
}
