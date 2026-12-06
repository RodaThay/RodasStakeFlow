"use client";

import { useEffect, useRef } from "react";
import { ChevronDown, X } from "lucide-react";

export function Select({ children, icon: Icon, className = "", ...props }) {
  return <span className={"select-wrap " + className}>
    {Icon && <Icon className="select-icon" size={16} aria-hidden />}
    <select {...props}>{children}</select>
    <ChevronDown className="select-chevron chevron-motion" size={16} aria-hidden />
  </span>;
}

export function Modal({ title, subtitle, onClose, children, wide = false, compact = false }) {
  const ref = useRef(null);
  useEffect(() => {
    const dialog = ref.current;
    dialog.showModal();
    dialog.querySelector("[data-initial-focus]")?.focus();
    return () => dialog.close();
  }, []);

  return <dialog ref={ref} className={wide ? "modal wide" : compact ? "modal compact" : "modal"} aria-label={title}
    onCancel={(event) => { event.preventDefault(); event.stopPropagation(); onClose(); }}>
    <div className="modal-head">
      <div><h2>{title}</h2>{subtitle && <p>{subtitle}</p>}</div>
      <button className="button icon-button" type="button" aria-label="Fechar" onClick={onClose}><X size={19} /></button>
    </div>
    <div className="modal-content">{children}</div>
  </dialog>;
}

export function Empty({ icon: Icon, title, children }) {
  return <div className="empty">
    {Icon && <span className="empty-icon"><Icon size={21} /></span>}
    <strong>{title}</strong>
    {children && <div>{children}</div>}
  </div>;
}

export function PageTitle({ title, description, children }) {
  return <div className="page-title">
    <div><h1>{title}</h1>{description && <p>{description}</p>}</div>
    {children && <div className="page-actions">{children}</div>}
  </div>;
}
