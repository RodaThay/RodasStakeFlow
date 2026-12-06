"use client";

import { CustomSelect } from "@/components/ui/CustomSelect";
import { STATUSES } from "@/utils/bets";

const options = Object.entries(STATUSES).map(([value, label]) => ({ value, label, tone: "status-" + value }));

export function BetStatusBadge({ status, disabled, onChoose }) {
  return <CustomSelect aria-label={"Alterar status: " + STATUSES[status]} value={status} options={options}
    disabled={disabled} onValueChange={onChoose} allowReselect />;
}
