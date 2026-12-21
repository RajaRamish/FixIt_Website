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

export function Field({ label, id, as = "input", error, ...props }) {
  const Element = as;
  const { type, ...elementProps } = props;
  const isPassword = as === "input" && type === "password";
  const [passwordVisible, setPasswordVisible] = useState(false);
  const inputType = isPassword && passwordVisible ? "text" : type;

  return (
    <div className="form-field">
      <label htmlFor={id}>{label}</label>
      <div className={isPassword ? "field-control-wrap password-field" : "field-control-wrap"}>
        <Element
          className="form-control"
          id={id}
          name={id}
          type={inputType}
          aria-invalid={Boolean(error)}
          {...elementProps}
        />
        {isPassword && (
          <button
            className="password-toggle"
            type="button"
            aria-label={`${passwordVisible ? "Hide" : "Show"} ${label.toLowerCase()}`}
            aria-pressed={passwordVisible}
            onClick={() => setPasswordVisible((visible) => !visible)}
          >
            <i
              className={`bi ${passwordVisible ? "bi-eye-slash" : "bi-eye"}`}
              aria-hidden="true"
            />
          </button>
        )}
      </div>
      {error && <small className="field-error">{error}</small>}
    </div>
  );
}
