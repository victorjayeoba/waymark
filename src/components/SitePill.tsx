import { Globe, ShieldOff } from "lucide-react";
import { useActiveTab } from "@/hooks/useActiveTab";
import { useStoredFlag } from "@/hooks/useStoredFlag";
import { fullAccessItem } from "@/lib/ai/settings";
import { domainOf } from "@/lib/memory/routes";

type SitePillProps = {
  onClick: () => void;
};

export function SitePill({ onClick }: SitePillProps) {
  const tab = useActiveTab();
  const fullAccess = useStoredFlag(fullAccessItem);
  const site = domainOf(tab?.url ?? "") || tab?.title || "No page";
  const title = fullAccess ? `${site} · Full access is on` : `Saved routes for ${site}`;

  return (
    <button type="button" className="site-pill" title={title} onClick={onClick}>
      {tab?.favIconUrl ? (
        <img className="favicon" src={tab.favIconUrl} alt="" />
      ) : (
        <Globe size={14} strokeWidth={1.5} />
      )}
      <span className="site-name">{site}</span>
      {fullAccess ? (
        <ShieldOff
          className="site-access"
          size={14}
          strokeWidth={1.5}
          aria-label="Full access is on"
        />
      ) : null}
    </button>
  );
}
