import { useState } from "react";
import { Link } from "react-router-dom";
import { useApi } from "../hooks/useApi.js";
import { getApiError, api } from "../services/api.js";
import { asList, displayDate, getId } from "../utils/data.js";

export default function NotificationBell({ role }) {
  const [open, setOpen] = useState(false);
  const [actionError, setActionError] = useState("");
  const list = useApi(open ? "/notifications" : null, { limit: 5 });
  const countResult = useApi("/notifications/unread-count");
  const rawCount = countResult.data?.data;
  const count = Number(
    typeof rawCount === "object"
      ? (rawCount?.count ?? rawCount?.unreadCount ?? 0)
      : rawCount || 0,
  );
  const notifications = asList(list.data?.data, [
    "notifications",
    "items",
    "results",
  ]).slice(0, 5);

  async function markRead(id) {
    setActionError("");
    try {
      await api.patch(`/notifications/${encodeURIComponent(id)}/read`);
      await Promise.all([list.mutate(), countResult.mutate()]);
    } catch (error) {
      setActionError(getApiError(error));
    }
  }

  return (
    <div className="notification-bell-wrap">
      <button
        className="notification-bell"
        type="button"
        aria-label={`Notifications${count > 0 ? `, ${count} unread` : ""}`}
        aria-expanded={open}
        onClick={() => setOpen((value) => !value)}
      >
        <i className="bi bi-bell" aria-hidden="true" />
        {count > 0 && (
          <span className="notification-count">
            {count > 99 ? "99+" : count}
          </span>
        )}
      </button>
      {open && (
        <div className="notification-dropdown">
          <div className="notification-dropdown-head">
            <strong>Notifications</strong>
            <Link to={`/${role}/notifications`} onClick={() => setOpen(false)}>
              View all
            </Link>
          </div>
          {actionError && (
            <p className="form-error" role="alert">
              {actionError}
            </p>
          )}
          {list.isLoading ? (
            <p className="muted-copy">Loading notifications…</p>
          ) : list.error ? (
            <p className="form-error" role="alert">
              {getApiError(list.error)}
            </p>
          ) : notifications.length ? (
            notifications.map((item, index) => {
              const id = getId(item);
              const unread = item.isRead === false || item.read === false;
              return (
                <article
                  className={`notification-dropdown-item${unread ? " unread" : ""}`}
                  key={id || index}
                >
                  <div>
                    <strong>{item.title || item.type || "FixIt update"}</strong>
                    <p>
                      {item.message ||
                        item.body ||
                        "You have a new account update."}
                    </p>
                    <small>{displayDate(item.createdAt)}</small>
                  </div>
                  {unread && (
                    <button
                      type="button"
                      className="table-action"
                      onClick={() => markRead(id)}
                    >
                      Mark read
                    </button>
                  )}
                </article>
              );
            })
          ) : (
            <p className="muted-copy">No notifications yet.</p>
          )}
        </div>
      )}
    </div>
  );
}
