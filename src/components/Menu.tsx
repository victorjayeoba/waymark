import { type ReactNode, useEffect, useRef, useState } from "react";
import { Check, type LucideIcon } from "lucide-react";

export type MenuItem = {
  label: string;
  icon: LucideIcon;
  onSelect: () => void;
  detail?: string;
  checked?: boolean;
  disabled?: boolean;
};

type MenuProps = {
  label: string;
  trigger: ReactNode;
  triggerClassName: string;
  items: MenuItem[];
  placement: "below" | "above";
};

export function Menu({ label, trigger, triggerClassName, items, placement }: MenuProps) {
  const [open, setOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) {
      return;
    }

    function closeOutside(event: MouseEvent) {
      if (!rootRef.current?.contains(event.target as Node)) {
        setOpen(false);
      }
    }

    function closeOnEscape(event: KeyboardEvent) {
      if (event.key === "Escape") {
        setOpen(false);
      }
    }

    document.addEventListener("mousedown", closeOutside);
    document.addEventListener("keydown", closeOnEscape);

    return () => {
      document.removeEventListener("mousedown", closeOutside);
      document.removeEventListener("keydown", closeOnEscape);
    };
  }, [open]);

  function select(item: MenuItem) {
    setOpen(false);
    item.onSelect();
  }

  return (
    <div className="menu-root" ref={rootRef}>
      <button
        type="button"
        className={triggerClassName}
        aria-label={label}
        title={label}
        aria-haspopup="menu"
        aria-expanded={open}
        onClick={() => setOpen((current) => !current)}
      >
        {trigger}
      </button>
      {open ? (
        <div className={`menu ${placement}`} role="menu" aria-label={label}>
          {items.map((item) => (
            <button
              key={item.label}
              type="button"
              className="menu-item"
              role={item.checked === undefined ? "menuitem" : "menuitemcheckbox"}
              aria-checked={item.checked}
              disabled={item.disabled}
              onClick={() => select(item)}
            >
              <item.icon size={18} strokeWidth={1.5} />
              <span className="menu-label">{item.label}</span>
              {item.detail ? <span className="menu-detail">{item.detail}</span> : null}
              {item.checked ? <Check className="menu-check" size={16} strokeWidth={1.5} /> : null}
            </button>
          ))}
        </div>
      ) : null}
    </div>
  );
}
