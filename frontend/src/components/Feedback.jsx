import { useState } from "react";
import { Link } from "react-router-dom";

export function LoadingState({ label = "Loading FixIt data…" }) {
  return (
    <div className="state-panel" role="status">
      <span className="loading-spinner" />
      {label}
    </div>
  );
}

export function SkeletonGrid({ count = 6 }) {
  return (
    <div className="market-grid" aria-label="Loading services" aria-busy="true">
      {Array.from({ length: count }, (_, index) => (
        <div className="market-skeleton" key={index}>
          <span />
          <div>
            <i />
            <i />
            <i />
          </div>
        </div>
      ))}
    </div>
  );
}

export function ErrorState({ message, retry }) {
  return (
    <div className="state-panel state-error" role="alert">
      <i className="bi bi-exclamation-circle" aria-hidden="true" />
      <span>{message}</span>
      {retry && (
        <button
          className="btn btn-outline-dark-blue btn-sm"
          type="button"
          onClick={retry}
        >
          Try again
        </button>
      )}
    </div>
  );
}

export function EmptyState({ title, body, action, to }) {
  return (
    <div className="state-panel state-empty">
      <span className="empty-icon">
        <i className="bi bi-inbox" aria-hidden="true" />
      </span>
      <strong>{title}</strong>
      <span>{body}</span>
      {action && to && (
        <Link className="btn btn-primary-blue btn-sm" to={to}>
          {action}
        </Link>
      )}
    </div>
  );
}

export function PageIntro({ eyebrow, title, description, actions }) {
  return (
    <div className="page-intro">
      <div>
        {eyebrow && <span className="eyebrow">{eyebrow}</span>}
        <h1>{title}</h1>
        {description && <p>{description}</p>}
      </div>
      {actions && <div className="page-intro-actions">{actions}</div>}
    </div>
  );
}

export function StatusBadge({ status }) {
  const normalized = String(status || "unknown")
    .toLowerCase()
    .replaceAll("_", " ");
  return (
    <span className={`status-badge status-${normalized.replaceAll(" ", "-")}`}>
      {normalized}
    </span>
  );
}

export function Pager({ page = 1, pages = 1, onChange }) {
  if (pages <= 1) return null;
  return (
    <nav className="pager" aria-label="Pagination">
      <button
        type="button"
        disabled={page <= 1}
        onClick={() => onChange(page - 1)}
      >
        Previous
      </button>
      <span>
        Page {page} of {pages}
      </span>
      <button
        type="button"
        disabled={page >= pages}
        onClick={() => onChange(page + 1)}
      >
        Next
      </button>
    </nav>
  );
}

export function Field({ label, id, as = "input", error, type, onChange, ...props }) {
  const Element = as;
  const [visible, setVisible] = useState(false);
  const isPassword = type === "password";
  const phone = type === "tel"
    ? { inputMode: "tel", maxLength: 13, pattern: "(\\+92|0)3[0-9]{9}", title: "Use 03XXXXXXXXX or +923XXXXXXXXX", placeholder: "03001234567" }
    : {};
  function change(event) {
    if (type === "tel") event.target.value = event.target.value.replace(/[^0-9+]/g, "");
    onChange?.(event);
  }
  return (
    <label className="form-field" htmlFor={id}>
      <span>
        {label}
        {props.required && <span className="text-danger" aria-hidden="true"> *</span>}
      </span>
      <span className={isPassword ? "input-group" : undefined} style={isPassword ? { flexWrap: "nowrap" } : { display: "contents" }}>
        <Element
          className="form-control"
          id={id}
          name={id}
          type={isPassword && visible ? "text" : type}
          aria-invalid={Boolean(error)}
          onChange={change}
          {...phone}
          {...props}
        />
        {isPassword && (
          <button type="button" className="btn btn-outline-secondary" aria-label={visible ? "Hide password" : "Show password"}
            aria-pressed={visible} onClick={() => setVisible(!visible)}>
            <i className={`bi ${visible ? "bi-eye-slash" : "bi-eye"}`} aria-hidden="true" />
          </button>
        )}
      </span>
      {error && <small className="field-error">{error}</small>}
    </label>
  );
}
