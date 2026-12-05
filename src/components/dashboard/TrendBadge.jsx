import { TrendingDown, TrendingUp } from "lucide-react";

export function TrendBadge({ direction, children, balance = false }) {
  const Icon = direction < 0 ? TrendingDown : TrendingUp;
  const tone = direction < 0 ? "down" : "up";
  return <span className={"trend-badge trend-" + tone + (balance ? " balance-trend" : "")}>
    <Icon size={15} aria-hidden="true" /><span>{children}</span>
  </span>;
}
