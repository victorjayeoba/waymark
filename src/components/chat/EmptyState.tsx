import { KeyRound, type LucideIcon, Route, ScanText, Search } from "lucide-react";
import markUrl from "~~/brand/svg/waymark-mark.svg";

export type EmptyStateProps = {
  needsSetup: boolean;
  onPick: (text: string) => void;
  onOpenRoutes: () => void;
  onReadPage: () => void;
  onOpenSettings: () => void;
};

type Starter = {
  label: string;
  icon: LucideIcon;
  onSelect: () => void;
  accent?: boolean;
};

const accountSettings = "Find the account settings";

export function EmptyState({
  needsSetup,
  onPick,
  onOpenRoutes,
  onReadPage,
  onOpenSettings,
}: EmptyStateProps) {
  const setup: Starter[] = needsSetup
    ? [{ label: "Set up AI", icon: KeyRound, onSelect: onOpenSettings, accent: true }]
    : [];
  const starters: Starter[] = [
    ...setup,
    { label: "Run a saved route", icon: Route, onSelect: onOpenRoutes },
    { label: "Read this page", icon: ScanText, onSelect: onReadPage },
    { label: accountSettings, icon: Search, onSelect: () => onPick(accountSettings) },
  ];

  return (
    <div className="empty">
      <img className="empty-mark" src={markUrl} alt="Waymark" />
      <div className="starters">
        {starters.map((starter) => (
          <button
            key={starter.label}
            type="button"
            className={starter.accent ? "starter accent" : "starter"}
            onClick={starter.onSelect}
          >
            <starter.icon size={20} strokeWidth={1.5} />
            {starter.label}
          </button>
        ))}
      </div>
    </div>
  );
}
