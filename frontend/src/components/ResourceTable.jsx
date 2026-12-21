import { StarRating } from "./HomeSections.jsx";
import { Link } from "react-router-dom";
import { displayDate, getId, money } from "../utils/data.js";
import { EmptyState, StatusBadge } from "./Feedback.jsx";

function valueFor(item, field) {
  const value = field.path
    .split(".")
    .reduce((current, part) => current?.[part], item);
  if (field.path === "rating" && value != null) return <StarRating rating={value} />;
  if (field.type === "status") return <StatusBadge status={value} />;
  if (field.type === "date") return displayDate(value);
  if (field.type === "money") return money(value, item.currency);
  if (field.type === "boolean")
    return value === true ? "Active" : value === false ? "Inactive" : "—";
  if (Array.isArray(value))
    return (
      value
        .map((entry) =>
          typeof entry === "object" ? entry.name || entry.title || "" : entry,
        )
        .filter(Boolean)
        .join(", ") || "—"
    );
  if (value && typeof value === "object")
    return (
      value.name || value.businessName || value.title || value.email || "—"
    );
  return value === undefined || value === null || value === ""
    ? "—"
    : String(value);
}

export default function ResourceTable({
  items,
  fields,
  emptyTitle = "Nothing here yet",
  emptyBody = "There are no records to display.",
  detailTo,
  actions,
}) {
  if (!items?.length) return <EmptyState title={emptyTitle} body={emptyBody} />;
  return (
    <div className="table-wrap">
      <table className="resource-table">
        <thead>
          <tr>
            {fields.map((field) => (
              <th scope="col" key={field.path}>
                {field.label}
              </th>
            ))}
            {(detailTo || actions) && <th scope="col">Actions</th>}
          </tr>
        </thead>
        <tbody>
          {items.map((item, index) => {
            const id = getId(item) || index;
            return (
              <tr key={id}>
                {fields.map((field) => (
                  <td key={field.path} data-label={field.label}>
                    {field.path === "title" && detailTo ? (
                      <Link to={detailTo(item)}>{valueFor(item, field)}</Link>
                    ) : (
                      valueFor(item, field)
                    )}
                  </td>
                ))}
                {(detailTo || actions) && (
                  <td data-label="Actions">
                    <div className="table-actions">
                      {detailTo && (
                        <Link className="table-action" to={detailTo(item)}>
                          View
                        </Link>
                      )}
                      {actions?.(item)}
                    </div>
                  </td>
                )}
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}
