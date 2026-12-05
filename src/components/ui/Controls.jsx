"use client";

import { useEffect, useRef } from "react";
import { ChevronDown, X } from "lucide-react";

export function Select({ children, icon: Icon, className = "", ...props }) {
  return <span className={"select-wrap " + className}>
    {Icon && <Icon className="select-icon" size={16} aria-hidden />}
    <select {...props}>{children}</select>
    <ChevronDown className="select-chevron" size={16} aria-hidden />
  </span>;
}

export function Modal({ title, onClose, children, wide = false }) {
  const ref = useRef(null);
  useEffect(() => {
    const dialog = ref.current;
    dialog.showModal();
    return () => dialog.close();
  }, []);

  return <dialog ref={ref} className={wide ? "modal wide" : "modal"} aria-label={title}
    onCancel={(event) => { event.preventDefault(); onClose(); }}>
    <div className="modal-head">
      <h2>{title}</h2>
      <button className="button icon-button" type="button" aria-label="Fechar" onClick={onClose}><X size={19} /></button>
    </div>
    {children}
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
