import React, { forwardRef } from "react";
import { CircuitBoard, Info, X } from "lucide-react";
export const Button = forwardRef(({ variant = "primary", className = "", type = "button", ...props }, ref) => React.createElement("button", { ref: ref, type: type, className: `button button-${variant} ${className}`, ...props }));
Button.displayName = "Button";
export const Card = forwardRef(({ className = "", ...props }, ref) => React.createElement("div", { ref: ref, className: `card ${className}`, ...props }));
Card.displayName = "Card";
export function Logo() {
    return React.createElement("a", { className: "logo", href: "#", "aria-label": "AI AdLab home" },
        React.createElement("span", { className: "logo-mark" },
            React.createElement(CircuitBoard, { size: 23 })),
        React.createElement("span", null, "AI AdLab"));
}
export function Alert({ children, error = false }) {
    return React.createElement("div", { className: `alert ${error ? "alert-error" : ""}`, role: error ? "alert" : "status" },
        React.createElement(Info, { size: 18 }),
        React.createElement("div", null, children));
}
export function Modal({ title, children, onClose }) {
    const dialog = React.useRef(null);
    React.useEffect(() => {
        const node = dialog.current;
        node?.showModal();
        return () => { node?.close(); };
    }, []);
    return React.createElement("dialog", { className: "dialog", ref: dialog, onCancel: event => { event.preventDefault(); onClose(); }, onClick: event => {
            if (event.target === dialog.current) {
                const { left, right, top, bottom } = dialog.current.getBoundingClientRect();
                if (event.clientX < left || event.clientX > right || event.clientY < top || event.clientY > bottom)
                    onClose();
            }
        } },
        React.createElement("div", { className: "dialog-head" },
            React.createElement("h2", null, title),
            React.createElement(Button, { variant: "ghost", "aria-label": "Close", onClick: onClose },
                React.createElement(X, { size: 21 }))),
        children);
}
export function Empty({ children }) {
    return React.createElement("div", { className: "empty" },
        React.createElement("div", { className: "empty-symbol" },
            React.createElement(Info, { size: 22 })),
        React.createElement("p", null, children));
}
export function DataTable({ columns, rows }) {
    return rows.length ? React.createElement("div", { className: "table-scroll" },
        React.createElement("table", null,
            React.createElement("thead", null,
                React.createElement("tr", null, columns.map(c => React.createElement("th", { key: c, scope: "col" }, c)))),
            React.createElement("tbody", null, rows.map((row, i) => React.createElement("tr", { key: i }, row.map((value, index) => React.createElement("td", { key: index }, value ?? "—"))))))) : React.createElement(Empty, null, "No records available.");
}
