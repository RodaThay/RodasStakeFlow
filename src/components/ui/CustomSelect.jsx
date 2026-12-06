"use client";

import { useCallback, useEffect, useId, useLayoutEffect, useRef, useState } from "react";
import { Check, ChevronDown } from "lucide-react";
import { normalize } from "@/utils/format";

let closeOpenSelect = null;

function positionMenu(anchor, menu) {
  const rect = anchor.getBoundingClientRect();
  const verticalAnchor = anchor.closest("[data-select-group]")?.getBoundingClientRect() ?? rect;
  const viewport = window.visualViewport;
  const leftEdge = viewport?.offsetLeft ?? 0;
  const topEdge = viewport?.offsetTop ?? 0;
  const rightEdge = leftEdge + (viewport?.width ?? window.innerWidth);
  const bottomEdge = topEdge + (viewport?.height ?? window.innerHeight);
  const margin = 8;
  const gap = 6;
  const maxWidth = Math.max(0, rightEdge - leftEdge - margin * 2);

  menu.style.minWidth = Math.min(rect.width, maxWidth) + "px";
  menu.style.maxWidth = Math.min(Math.max(rect.width, 352), maxWidth) + "px";
  menu.style.removeProperty("max-height");
  const height = menu.getBoundingClientRect().height;
  const below = Math.max(0, bottomEdge - verticalAnchor.bottom - gap - margin);
  const above = Math.max(0, verticalAnchor.top - topEdge - gap - margin);
  const placeAbove = below < height && above > below;
  const available = placeAbove ? above : below;

  if (available < height) menu.style.maxHeight = available + "px";
  menu.style.top = Math.max(topEdge + margin, placeAbove ? verticalAnchor.top - gap - menu.offsetHeight : verticalAnchor.bottom + gap) + "px";
  menu.style.left = Math.max(leftEdge + margin, Math.min(rect.left, rightEdge - menu.offsetWidth - margin)) + "px";
}

export function CustomSelect({
  options, value, defaultValue, onValueChange, name, label, "aria-label": ariaLabel,
  icon: Icon, disabled = false, required = false, editable = false, maxLength,
  allowReselect = false, placeholder = "Selecione…",
}) {
  const id = useId();
  const menuId = id + "-options";
  const field = useRef(null);
  const anchor = useRef(null);
  const trigger = useRef(null);
  const menu = useRef(null);
  const typeahead = useRef({ text: "", time: 0 });
  const [internalValue, setInternalValue] = useState(() => options.find((option) => option.value === defaultValue)?.value ?? options.find((option) => !option.disabled)?.value ?? "");
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(-1);
  const [filtering, setFiltering] = useState(false);
  const [invalid, setInvalid] = useState(false);
  const current = value ?? internalValue;
  const selected = options.find((option) => option.value === current);
  const items = editable && filtering
    ? options.filter((option) => normalize(option.label).includes(normalize(current)))
    : options;
  const enabled = items.flatMap((option, index) => option.disabled ? [] : [index]);
  const optionId = (index) => menuId + "-" + index;
  const labelText = ariaLabel ?? label ?? placeholder;

  function update(next) {
    if (value === undefined) setInternalValue(next);
    setInvalid(false);
    if (allowReselect || next !== current) onValueChange?.(next);
  }

  function show(index = -1) {
    if (disabled) return;
    if (!menu.current.matches(":popover-open")) {
      closeOpenSelect?.();
      trigger.current?.focus({ preventScroll: true });
      menu.current.showPopover();
      closeOpenSelect = close;
    }
    setOpen(true);
    setActive(index);
  }

  const close = useCallback(function closeSelect() {
    if (closeOpenSelect === closeSelect) closeOpenSelect = null;
    if (menu.current?.matches(":popover-open")) menu.current.hidePopover();
    setOpen(false);
    setFiltering(false);
    setActive(-1);
    typeahead.current = { text: "", time: 0 };
  }, []);

  function toggle(event) {
    event.stopPropagation();
    if (menu.current.matches(":popover-open")) close();
    else show(editable ? -1 : items.findIndex((option) => option.value === current && !option.disabled));
  }

  function choose(option) {
    if (!option || option.disabled) return;
    close();
    trigger.current?.focus({ preventScroll: true });
    update(option.value);
  }

  useLayoutEffect(() => {
    if (!open) return;
    positionMenu(anchor.current, menu.current);
    if (active < 0) return;
    const activeOption = document.getElementById(menuId + "-" + active);
    if (!activeOption) return;
    const list = menu.current;
    if (activeOption.offsetTop < list.scrollTop) list.scrollTop = activeOption.offsetTop;
    const bottom = activeOption.offsetTop + activeOption.offsetHeight;
    if (bottom > list.scrollTop + list.clientHeight) list.scrollTop = bottom - list.clientHeight;
  }, [open, active, items.length, menuId]);

  useEffect(() => {
    if (!open) return;
    const viewport = window.visualViewport;
    function reposition() {
      if (anchor.current && menu.current?.matches(":popover-open")) positionMenu(anchor.current, menu.current);
    }
    function outside({ target }) {
      if (field.current?.contains(target) || menu.current?.contains(target)) return;
      close();
    }
    function onScroll(event) {
      if (event.target !== menu.current) reposition();
    }
    document.addEventListener("pointerdown", outside, true);
    document.addEventListener("scroll", onScroll, true);
    window.addEventListener("resize", reposition);
    viewport?.addEventListener("resize", reposition);
    viewport?.addEventListener("scroll", reposition);
    return () => {
      document.removeEventListener("pointerdown", outside, true);
      document.removeEventListener("scroll", onScroll, true);
      window.removeEventListener("resize", reposition);
      viewport?.removeEventListener("resize", reposition);
      viewport?.removeEventListener("scroll", reposition);
    };
  }, [open, close]);

  useEffect(() => () => {
    if (closeOpenSelect === close) closeOpenSelect = null;
  }, [close]);

  function onKeyDown(event) {
    const { key } = event;
    if (event.nativeEvent.isComposing) return;
    if (key === "Escape" && open) {
      event.preventDefault();
      event.stopPropagation();
      close();
    } else if (key === "Tab" && open) {
      close();
    } else if (key === "ArrowDown" || key === "ArrowUp") {
      event.preventDefault();
      const direction = key === "ArrowDown" ? 1 : -1;
      const position = enabled.indexOf(active);
      const next = position < 0
        ? direction === 1 ? enabled[0] : enabled.at(-1)
        : enabled[(position + direction + enabled.length) % enabled.length];
      show(next ?? -1);
    } else if (open && (key === "Enter" || (!editable && key === " "))) {
      if (!editable || active >= 0) {
        event.preventDefault();
        if (active >= 0) choose(items[active]);
        else close();
      } else close();
    } else if (!editable && (key === "Home" || key === "End")) {
      event.preventDefault();
      show((key === "Home" ? enabled[0] : enabled.at(-1)) ?? -1);
    } else if (!editable && key.length === 1 && key !== " " && !event.ctrlKey && !event.metaKey && !event.altKey) {
      const now = Date.now();
      const character = normalize(key);
      if (!character) return;
      const previous = now - typeahead.current.time < 550 ? typeahead.current.text : "";
      const text = previous === character ? character : previous + character;
      typeahead.current = { text, time: now };
      const start = enabled.indexOf(active);
      const ordered = text.length === 1 ? [...enabled.slice(start + 1), ...enabled.slice(0, start + 1)] : enabled;
      const match = ordered.find((index) => normalize(items[index].label).startsWith(text));
      if (match !== undefined) show(match);
      event.preventDefault();
    }
  }

  const a11y = {
    id, role: "combobox", "aria-label": ariaLabel ?? (label ? undefined : placeholder),
    "aria-expanded": open, "aria-controls": menuId, "aria-required": required || undefined,
    "aria-invalid": invalid || undefined, "aria-activedescendant": open && active >= 0 ? optionId(active) : undefined,
    disabled,
  };
  const arrow = <ChevronDown size={16} className="custom-select-chevron chevron-motion" aria-hidden="true" />;
  const leading = Icon && <Icon size={16} className="custom-select-icon" aria-hidden="true" />;

  return <div ref={field} className="custom-select" onKeyDown={onKeyDown}>
    {label && <label htmlFor={id}>{label}</label>}
    {editable ? <div ref={anchor} className="custom-select-trigger custom-select-editable">
      {leading}
      <input {...a11y} ref={trigger} name={name} value={current} maxLength={maxLength} required={required}
        autoComplete="off" aria-autocomplete="list"
        onClick={() => { if (!open) show(); }}
        onChange={(event) => {
          update(event.target.value);
          setFiltering(true);
          show();
        }} />
      <button type="button" tabIndex={-1} disabled={disabled} aria-label={"Mostrar opções de " + labelText}
        onClick={toggle}>{arrow}</button>
    </div> : <button {...a11y} ref={(node) => { anchor.current = node; trigger.current = node; }}
      type="button" className="custom-select-trigger" onClick={toggle}>
      {leading}
      {selected?.tone && <span className={"custom-select-dot " + selected.tone} aria-hidden="true" />}
      <span className="custom-select-label" title={selected?.label}>{selected?.label ?? placeholder}</span>
      {arrow}
    </button>}
    {name && !editable && <input type="hidden" name={name} value={selected ? current : ""} disabled={disabled} />}
    {required && !editable && !disabled && <input className="sr-only" tabIndex={-1} aria-hidden="true" required
      value={selected?.value ?? ""} onChange={() => {}}
      onInvalid={(event) => {
        event.preventDefault();
        setInvalid(true);
        trigger.current.focus();
        show(enabled[0]);
      }} />}
    {invalid && <small className="negative" role="alert">Selecione uma opção.</small>}
    <div ref={menu} id={menuId} popover="manual" role="listbox" aria-label={labelText} className="custom-select-menu">
      {items.length === 0 && <div className="custom-select-empty" role="presentation">Nenhuma opção encontrada.</div>}
      {items.map((option, index) => <button key={option.value} id={optionId(index)} type="button" role="option" tabIndex={-1}
        disabled={option.disabled} aria-selected={option.value === current} data-active={index === active || undefined}
        onMouseDown={(event) => event.preventDefault()} onClick={() => choose(option)}>
        {option.tone && <span className={"custom-select-dot " + option.tone} aria-hidden="true" />}
        <span className="custom-select-option-label">{option.label}</span>
        {option.value === current && <Check size={16} aria-hidden="true" />}
      </button>)}
    </div>
  </div>;
}
