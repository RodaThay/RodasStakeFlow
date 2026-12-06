"use client";

import { useId, useRef } from "react";
import { Check, ChevronDown } from "lucide-react";
import { STATUSES } from "@/utils/bets";

export function BetStatusBadge({ status, disabled, onChoose }) {
  const id = useId();
  const menu = useRef(null);

  return <div className="bet-status-control">
    <button type="button" className={"badge bet-status-button status-" + status}
      disabled={disabled} popoverTarget={id} aria-label={"Alterar status: " + STATUSES[status]}>
      {STATUSES[status]} <ChevronDown size={14} className="chevron-motion" aria-hidden="true" />
    </button>
    <div ref={menu} id={id} popover="auto" className="bet-status-popover" role="group" aria-label="Status do bilhete">
      {Object.entries(STATUSES).map(([key, label]) => <button key={key} type="button" aria-pressed={status === key} onClick={() => {
        menu.current.hidePopover();
        onChoose(key);
      }}>
        <span className={"badge status-" + key}>{label}</span>
        {status === key && <Check size={15} aria-hidden="true" />}
      </button>)}
    </div>
  </div>;
}
