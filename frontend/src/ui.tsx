import React, { forwardRef } from "react";
import { CircuitBoard, Info, X } from "lucide-react";

type ButtonProps = React.ButtonHTMLAttributes<HTMLButtonElement> & { variant?: "primary" | "outline" | "ghost" | "danger" };
export const Button = forwardRef<HTMLButtonElement, ButtonProps>(
  ({ variant = "primary", className = "", type = "button", ...props }, ref) =>
    <button ref={ref} type={type} className={`button button-${variant} ${className}`} {...props} />
);
Button.displayName = "Button";

export const Card = forwardRef<HTMLDivElement, React.HTMLAttributes<HTMLDivElement>>(
  ({ className = "", ...props }, ref) => <div ref={ref} className={`card ${className}`} {...props} />
);
Card.displayName = "Card";

export function Logo() {
  return <a className="logo" href="#" aria-label="AI AdLab home"><span className="logo-mark"><CircuitBoard size={23} /></span><span>AI AdLab</span></a>;
}

export function Alert({ children, error = false }: { children: React.ReactNode; error?: boolean }) {
  return <div className={`alert ${error ? "alert-error" : ""}`} role={error ? "alert" : "status"}><Info size={18} /><div>{children}</div></div>;
}

export function Modal({ title, children, onClose }: { title: string; children: React.ReactNode; onClose: () => void }) {
  const dialog = React.useRef<HTMLDialogElement>(null);
  React.useEffect(() => {
    const node = dialog.current;
    node?.showModal();
    return () => { node?.close(); };
  }, []);
  return <dialog className="dialog" ref={dialog} onCancel={event => { event.preventDefault(); onClose(); }} onClick={event => {
    if (event.target === dialog.current) {
      const { left, right, top, bottom } = dialog.current.getBoundingClientRect();
      if (event.clientX < left || event.clientX > right || event.clientY < top || event.clientY > bottom) onClose();
    }
  }}><div className="dialog-head"><h2>{title}</h2><Button variant="ghost" aria-label="Close" onClick={onClose}><X size={21} /></Button></div>{children}</dialog>;
}

export function Empty({ children }: { children: React.ReactNode }) {
  return <div className="empty"><div className="empty-symbol"><Info size={22} /></div><p>{children}</p></div>;
}

export function DataTable({ columns, rows }: { columns: string[]; rows: React.ReactNode[][] }) {
  return rows.length ? <div className="table-scroll"><table><thead><tr>{columns.map(c => <th key={c} scope="col">{c}</th>)}</tr></thead>
    <tbody>{rows.map((row, i) => <tr key={i}>{row.map((value, index) => <td key={index}>{value ?? "—"}</td>)}</tr>)}</tbody></table></div> : <Empty>No records available.</Empty>;
}
