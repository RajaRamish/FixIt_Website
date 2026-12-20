import { useState } from "react";
import {
  Link,
  useNavigate,
  useParams,
  useSearchParams,
} from "react-router-dom";
import { useSWRConfig } from "swr";
import { useApi } from "../hooks/useApi.js";
import { getApiError } from "../services/api.js";
import { requestResource } from "../services/resourceService.js";
import { updateCurrentUser } from "../services/authService.js";
import { useAuth } from "../hooks/useAuth.js";
import {
  asList,
  asRecord,
  displayDate,
  getId,
  humanize,
  money,
} from "../utils/data.js";
import {
  EmptyState,
  ErrorState,
  Field,
  LoadingState,
  PageIntro,
  Pager,
  StatusBadge,
} from "../components/Feedback.jsx";
import ResourceTable from "../components/ResourceTable.jsx";

const REVIEW_EDIT_WINDOW_MS = 30 * 24 * 60 * 60 * 1000;
const REVIEW_POLICY_CHECKED_AT = Date.now();

function getItems(result, keys) {
  return asList(result?.data, keys);
}

function numberFields(value, prefix = "", depth = 0) {
  if (!value || typeof value !== "object" || depth > 2) return [];
  return Object.entries(value).flatMap(([key, item]) => {
    if (/(id|token|secret)/i.test(key)) return [];
    const label = prefix ? `${prefix} ${humanize(key)}` : humanize(key);
    if (typeof item === "number" && Number.isFinite(item)) return [[label, item]];
    if (item && typeof item === "object" && !Array.isArray(item))
      return numberFields(item, label, depth + 1);
    return [];
  }).slice(0, 8);
}

function StatusChart({ title, entries }) {
  const max = Math.max(...entries.map(([, count]) => Number(count) || 0), 1);
  if (!entries.length)
    return (
      <section className="dashboard-panel">
        <h2>{title}</h2>
        <p className="muted-copy">
          No chart data has been returned by the API yet.
        </p>
      </section>
    );
  return (
    <section className="dashboard-panel">
      <h2>{title}</h2>
      <div className="bar-chart">
        {entries.map(([label, amount]) => (
          <div className="bar-row" key={label}>
            <span>{humanize(label)}</span>
            <div className="bar-track">
              <span
                style={{
                  width: `${Math.max(2, (Number(amount) / max) * 100)}%`,
                }}
              />
            </div>
            <strong>{amount}</strong>
          </div>
        ))}
      </div>
    </section>
  );
}

function countStatuses(items) {
  return items.reduce((counts, item) => {
    const status = String(item.status || "unknown").toLowerCase();
    counts[status] = (counts[status] || 0) + 1;
    return counts;
  }, {});
}

export function DashboardOverview() {
  const { user } = useAuth();
  const role = user?.role;
  const customerBookings = useApi(role === "customer" ? "/bookings/my" : null, {
    limit: 50,
  });
  const providerBookings = useApi(
    role === "provider" ? "/providers/bookings" : null,
    { limit: 50 },
  );
  const providerServices = useApi(
    role === "provider" ? "/providers/services" : null,
    { limit: 50 },
  );
  const providerReviews = useApi(
    role === "provider" ? "/providers/reviews" : null,
  );
  const notificationCount = useApi(
    role && role !== "admin" ? "/notifications/unread-count" : null,
  );
  const adminOverview = useApi(
    role === "admin" ? "/admin/dashboard/overview" : null,
  );
  const adminBookings = useApi(
    role === "admin" ? "/admin/dashboard/bookings" : null,
  );
  const adminProviders = useApi(
    role === "admin" ? "/admin/dashboard/providers" : null,
  );
  const adminServices = useApi(
    role === "admin" ? "/admin/dashboard/services" : null,
  );
  const adminReviews = useApi(
    role === "admin" ? "/admin/dashboard/reviews" : null,
  );
  const activity = useApi(
    role === "admin" ? "/admin/dashboard/recent-activity" : null,
  );

  if (role === "customer") {
    const bookings = getItems(customerBookings.data, [
      "bookings",
      "items",
      "results",
    ]);
    const counts = countStatuses(bookings);
    const unreadRaw = notificationCount.data?.data;
    const unread = Number(
      typeof unreadRaw === "object"
        ? (unreadRaw?.count ?? unreadRaw?.unreadCount ?? 0)
        : unreadRaw || 0,
    );
    const metrics = [
      ["Bookings loaded", bookings.length],
      ["Pending shown", counts.pending || 0],
      ["Accepted shown", counts.accepted || 0],
      ["Completed shown", counts.completed || 0],
    ];
    return (
      <>
        <PageIntro
          eyebrow="CUSTOMER HOME"
          title={`Welcome${user?.name ? `, ${user.name.split(" ")[0]}` : ""}`}
          description="Keep track of your service requests and next steps."
          actions={
            <Link className="btn btn-primary-blue" to="/services">
              Find a service
            </Link>
          }
        />
        {customerBookings.error && (
          <ErrorState
            message={getApiError(customerBookings.error)}
            retry={customerBookings.mutate}
          />
        )}
        {notificationCount.error && (
          <ErrorState
            message={getApiError(notificationCount.error)}
            retry={notificationCount.mutate}
          />
        )}
        <div className="metric-grid">
          {metrics.map(([label, value]) => (
            <article className="metric-card" key={label}>
              <span>{label}</span>
              <strong>{value}</strong>
            </article>
          ))}
          <Link
            className="metric-card metric-link"
            to="/customer/notifications"
          >
            <span>Unread notifications</span>
            <strong>{unread}</strong>
            <i className="bi bi-arrow-up-right" aria-hidden="true" />
          </Link>
        </div>
        <section className="dashboard-panel">
          <div className="panel-heading">
            <div>
              <span className="eyebrow">RECENT ACTIVITY</span>
              <h2>Your latest bookings</h2>
            </div>
            <Link className="text-link" to="/customer/bookings">
              View all <i className="bi bi-arrow-right" aria-hidden="true" />
            </Link>
          </div>
          {customerBookings.isLoading ? (
            <LoadingState />
          ) : (
            <ResourceTable
              items={bookings.slice(0, 5)}
              fields={[
                { path: "serviceSnapshot.title", label: "Service" },
                { path: "bookingDate", label: "Date", type: "date" },
                { path: "status", label: "Status", type: "status" },
              ]}
              detailTo={(item) =>
                `/customer/bookings/${encodeURIComponent(getId(item))}`
              }
              emptyTitle="No bookings yet"
              emptyBody="When you request a service, it will appear here."
            />
          )}
        </section>
      </>
    );
  }

  if (role === "provider") {
    const bookings = getItems(providerBookings.data, [
      "bookings",
      "items",
      "results",
    ]);
    const services = getItems(providerServices.data, [
      "services",
      "items",
      "results",
    ]);
    const reviewsPayload = asRecord(providerReviews.data?.data, [
      "reviews",
      "summary",
      "stats",
    ]);
    const metrics = [
      ["Services loaded", services.length],
      [
        "Pending shown",
        bookings.filter((item) => item.status === "pending").length,
      ],
      [
        "Accepted shown",
        bookings.filter((item) => item.status === "accepted").length,
      ],
      [
        "Average rating",
        reviewsPayload.averageRating ?? reviewsPayload.avgRating ?? "—",
      ],
    ];
    const verified =
      user?.verificationStatus || user?.provider?.verificationStatus;
    return (
      <>
        <PageIntro
          eyebrow="PROVIDER HOME"
          title={`Welcome${user?.name ? `, ${user.name.split(" ")[0]}` : ""}`}
          description="Manage your services and respond to customer requests."
          actions={
            <Link className="btn btn-primary-blue" to="/provider/services/new">
              Add a service
            </Link>
          }
        />
        {verified && verified !== "verified" && (
          <div className="notice-banner">
            <i className="bi bi-info-circle" aria-hidden="true" />
            <span>
              Your provider profile is <strong>{humanize(verified)}</strong>.
              Some services may not appear publicly until verification is
              complete.
            </span>
            <Link to="/provider/profile">Review profile</Link>
          </div>
        )}
        <div className="metric-grid">
          {metrics.map(([label, value]) => (
            <article className="metric-card" key={label}>
              <span>{label}</span>
              <strong>{value}</strong>
            </article>
          ))}
        </div>
        <section className="dashboard-panel">
          <div className="panel-heading">
            <div>
              <span className="eyebrow">BOOKING QUEUE</span>
              <h2>Recent requests</h2>
            </div>
            <Link className="text-link" to="/provider/bookings">
              View bookings{" "}
              <i className="bi bi-arrow-right" aria-hidden="true" />
            </Link>
          </div>
          {providerBookings.isLoading ? (
            <LoadingState />
          ) : (
            <ResourceTable
              items={bookings.slice(0, 5)}
              fields={[
                { path: "serviceSnapshot.title", label: "Service" },
                { path: "bookingDate", label: "Date", type: "date" },
                { path: "customer.name", label: "Customer" },
                { path: "status", label: "Status", type: "status" },
              ]}
              emptyTitle="No booking requests"
              emptyBody="New customer requests will appear here."
            />
          )}
        </section>
      </>
    );
  }

  const overview = adminOverview.data?.data?.overview;
  const metrics = numberFields(overview);
  const bookingAnalytics = adminBookings.data?.data?.analytics;
  const providerAnalytics = adminProviders.data?.data?.analytics;
  const serviceAnalytics = adminServices.data?.data?.analytics;
  const reviewAnalytics = adminReviews.data?.data?.analytics;
  const bookingStats = Object.entries(bookingAnalytics?.totals?.byStatus || {});
  const providerStats = Object.entries(providerAnalytics?.byVerification || {});
  const serviceStats = (serviceAnalytics?.byCategory || []).map((item) => [
    item.name,
    item.total,
  ]);
  const reviewStats = Object.entries(reviewAnalytics?.distribution || {});
  const allErrors = [
    adminOverview,
    adminBookings,
    adminProviders,
    adminServices,
    adminReviews,
    activity,
  ].find((request) => request.error);
  const recentSections = activity.data?.data?.activity || {};
  const recent = Object.entries(recentSections)
    .flatMap(([recordType, section]) =>
      asList(section?.items).map((item) => ({
        ...item,
        recordType: humanize(recordType),
        activityDescription:
          item.name ||
          item.businessName ||
          item.title ||
          item.serviceSnapshot?.title ||
          item.serviceTitle ||
          humanize(item.status || "updated"),
      })),
    )
    .sort((left, right) => new Date(right.createdAt) - new Date(left.createdAt))
    .slice(0, 10);
  return (
    <>
      <PageIntro
        eyebrow="ADMINISTRATION"
        title="Platform overview"
        description="Review current platform activity and management data."
      />
      {allErrors && (
        <ErrorState
          message={getApiError(allErrors.error)}
          retry={() =>
            Promise.all([
              adminOverview.mutate(),
              adminBookings.mutate(),
              adminProviders.mutate(),
              adminServices.mutate(),
              adminReviews.mutate(),
              activity.mutate(),
            ])
          }
        />
      )}
      {adminOverview.isLoading ? (
        <LoadingState />
      ) : metrics.length ? (
        <div className="metric-grid">
          {metrics.map(([label, value]) => (
            <article className="metric-card" key={label}>
              <span>{humanize(label)}</span>
              <strong>{value}</strong>
            </article>
          ))}
        </div>
      ) : (
        <EmptyState
          title="No overview metrics available"
          body="The overview endpoint has not returned any numeric metrics."
        />
      )}
      <div className="admin-chart-grid">
        <StatusChart title="Bookings by status" entries={bookingStats} />
        <StatusChart title="Provider verification" entries={providerStats} />
        <StatusChart title="Services by category" entries={serviceStats} />
        <StatusChart title="Published reviews by rating" entries={reviewStats} />
      </div>
      <div className="admin-shortcuts">
        {[
          ["Categories", "/admin/categories"],
          ["Providers", "/admin/providers"],
          ["Services", "/admin/services"],
          ["Bookings", "/admin/bookings"],
          ["Reviews", "/admin/reviews"],
        ].map(([label, to]) => (
          <Link className="shortcut-card" to={to} key={label}>
            <span>{label}</span>
            <i className="bi bi-arrow-up-right" aria-hidden="true" />
          </Link>
        ))}
      </div>
      <section className="dashboard-panel">
        <div className="panel-heading">
          <div>
            <span className="eyebrow">LIVE FEED</span>
            <h2>Recent activity</h2>
          </div>
        </div>
        <ResourceTable
          items={recent}
          fields={[
            { path: "recordType", label: "Record type" },
            { path: "activityDescription", label: "Recent activity" },
            { path: "createdAt", label: "Date", type: "date" },
          ]}
          emptyTitle="No recent activity"
          emptyBody="Recent platform events will appear here when returned by the API."
        />
      </section>
    </>
  );
}

const recordSettings = {
  "/customer/bookings": {
    title: "My bookings",
    description: "Review your requests and upcoming service visits.",
    endpoint: "/bookings/my",
    keys: ["bookings", "items", "results"],
    fields: [
      { path: "serviceSnapshot.title", label: "Service" },
      { path: "bookingDate", label: "Date", type: "date" },
      { path: "preferredTime", label: "Time" },
      { path: "status", label: "Status", type: "status" },
    ],
    detail: (item) => `/customer/bookings/${encodeURIComponent(getId(item))}`,
    role: "customer",
  },
  "/provider/bookings": {
    title: "Customer bookings",
    description: "Only requests assigned to your provider account appear here.",
    endpoint: "/providers/bookings",
    keys: ["bookings", "items", "results"],
    fields: [
      { path: "serviceSnapshot.title", label: "Service" },
      { path: "bookingDate", label: "Date", type: "date" },
      { path: "customer.name", label: "Customer" },
      { path: "status", label: "Status", type: "status" },
    ],
    detail: (item) => `/provider/bookings/${encodeURIComponent(getId(item))}`,
    role: "provider",
  },
  "/provider/services": {
    title: "My services",
    description: "Keep your service listings accurate and available.",
    endpoint: "/providers/services",
    keys: ["services", "items", "results"],
    fields: [
      { path: "title", label: "Service" },
      { path: "category.name", label: "Category" },
      { path: "basePrice", label: "Base price", type: "money" },
      { path: "isActive", label: "Status", type: "boolean" },
    ],
    role: "provider",
  },
  "/provider/reviews": {
    title: "Customer reviews",
    description: "Feedback submitted for your completed work.",
    endpoint: "/providers/reviews",
    keys: ["reviews", "items", "results"],
    fields: [
      { path: "customer.name", label: "Customer" },
      { path: "rating", label: "Rating" },
      { path: "comment", label: "Comment" },
      { path: "createdAt", label: "Date", type: "date" },
    ],
    role: "provider",
  },
  "/admin/categories": {
    title: "Categories",
    description: "Manage public service categories.",
    endpoint: "/admin/categories",
    keys: ["categories", "items", "results"],
    fields: [
      { path: "name", label: "Category" },
      { path: "description", label: "Description" },
      { path: "isActive", label: "Status", type: "boolean" },
    ],
    detail: (item) => `/admin/categories/${encodeURIComponent(getId(item))}`,
    role: "admin",
  },
  "/admin/providers": {
    title: "Provider management",
    description: "Review provider verification and account status.",
    endpoint: "/admin/providers",
    keys: ["providers", "items", "results"],
    fields: [
      { path: "businessName", label: "Business" },
      { path: "user.name", label: "Contact" },
      { path: "verificationStatus", label: "Verification", type: "status" },
      { path: "isActive", label: "Account", type: "boolean" },
    ],
    detail: (item) => `/admin/providers/${encodeURIComponent(getId(item))}`,
    role: "admin",
  },
  "/admin/services": {
    title: "Service moderation",
    description: "Review current listings and apply status moderation.",
    endpoint: "/admin/services",
    keys: ["services", "items", "results"],
    fields: [
      { path: "title", label: "Service" },
      { path: "provider.businessName", label: "Provider" },
      { path: "category.name", label: "Category" },
      { path: "isActive", label: "Status", type: "boolean" },
    ],
    detail: (item) => `/admin/services/${encodeURIComponent(getId(item))}`,
    role: "admin",
  },
  "/admin/bookings": {
    title: "Booking management",
    description:
      "Review booking status without changing customer or service details.",
    endpoint: "/admin/bookings",
    keys: ["bookings", "items", "results"],
    fields: [
      { path: "serviceSnapshot.title", label: "Service" },
      { path: "customer.name", label: "Customer" },
      { path: "provider.businessName", label: "Provider" },
      { path: "status", label: "Status", type: "status" },
    ],
    detail: (item) => `/admin/bookings/${encodeURIComponent(getId(item))}`,
    role: "admin",
  },
  "/admin/reviews": {
    title: "Review moderation",
    description: "Hide, restore, or remove reviews through the moderation API.",
    endpoint: "/admin/reviews",
    keys: ["reviews", "items", "results"],
    fields: [
      { path: "customer.name", label: "Customer" },
      { path: "rating", label: "Rating" },
      { path: "comment", label: "Review" },
      { path: "status", label: "Visibility", type: "status" },
    ],
    role: "admin",
  },
};

function askNote(message, required = false) {
  const note = window.prompt(message);
  if (note === null || (required && !note.trim())) return null;
  return note.trim();
}

function RowActions({ config, item, onDone }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const id = getId(item);
  const status = String(item.status || "").toLowerCase();
  const isActive = item.isActive ?? item.active;

  async function act(method, endpoint, body) {
    setBusy(true);
    setError("");
    try {
      await requestResource(method, endpoint, body);
      await onDone();
    } catch (requestError) {
      setError(getApiError(requestError));
    } finally {
      setBusy(false);
    }
  }

  if (!id) return null;
  const actions = [];
  if (config.role === "customer" && ["pending", "accepted"].includes(status))
    actions.push([
      "Cancel",
      "PATCH",
      `/bookings/${encodeURIComponent(id)}/cancel`,
      () => {
        if (!window.confirm("Cancel this booking?")) return null;
        const reason = askNote("Optional cancellation reason");
        return reason === null ? null : reason ? { reason } : {};
      },
    ]);
  if (config.role === "provider") {
    if (status === "pending")
      actions.push(
        [
          "Accept",
          "PATCH",
          `/providers/bookings/${encodeURIComponent(id)}/status`,
          () => ({ status: "accepted" }),
        ],
        [
          "Reject",
          "PATCH",
          `/providers/bookings/${encodeURIComponent(id)}/status`,
          () => {
            const reason = askNote("Reason for rejecting this booking", true);
            return reason ? { status: "rejected", reason } : null;
          },
        ],
      );
    if (status === "accepted")
      actions.push(
        [
          "Start job",
          "PATCH",
          `/providers/bookings/${encodeURIComponent(id)}/status`,
          () => ({ status: "in_progress" }),
        ],
        [
          "Cancel",
          "PATCH",
          `/providers/bookings/${encodeURIComponent(id)}/status`,
          () => {
            const reason = askNote("Reason for cancelling this booking", true);
            return reason ? { status: "cancelled", reason } : null;
          },
        ],
      );
    if (status === "in_progress")
      actions.push([
        "Complete",
        "PATCH",
        `/providers/bookings/${encodeURIComponent(id)}/status`,
        () => ({ status: "completed" }),
      ]);
  }
  if (config.role === "provider" && config.title === "My services") {
    actions.push(
      [
        "Edit",
        "NAVIGATE",
        `/provider/services/${encodeURIComponent(id)}/edit`,
        () => ({}),
      ],
      [
        isActive === false ? "Activate" : "Deactivate",
        "PATCH",
        `/providers/services/${encodeURIComponent(id)}/status`,
        () => ({ isActive: isActive === false }),
      ],
      [
        "Delete",
        "DELETE",
        `/providers/services/${encodeURIComponent(id)}`,
        () => (window.confirm("Delete this service listing?") ? {} : null),
      ],
    );
  }
  if (config.role === "admin" && config.title === "Categories") {
    actions.push(
      [
        "Edit",
        "PUT",
        `/admin/categories/${encodeURIComponent(id)}`,
        () => {
          const name = window.prompt("Category name", item.name || "");
          if (name === null || !name.trim()) return null;
          const description = window.prompt(
            "Category description",
            item.description || "",
          );
          return description === null
            ? null
            : { name: name.trim(), description: description.trim() };
        },
      ],
      [
        isActive === false ? "Activate" : "Deactivate",
        "PATCH",
        `/admin/categories/${encodeURIComponent(id)}/status`,
        () => ({ isActive: isActive === false }),
      ],
      [
        "Delete",
        "DELETE",
        `/admin/categories/${encodeURIComponent(id)}`,
        () => (window.confirm("Delete this category?") ? {} : null),
      ],
    );
  }
  if (config.role === "admin" && config.title === "Provider management") {
    if (item.verificationStatus !== "verified")
      actions.push([
        "Verify",
        "PATCH",
        `/admin/providers/${encodeURIComponent(id)}/verification`,
        () => ({ verificationStatus: "verified" }),
      ]);
    if (item.verificationStatus !== "rejected")
      actions.push([
        "Reject",
        "PATCH",
        `/admin/providers/${encodeURIComponent(id)}/verification`,
        () => {
          const note = askNote("Reason for rejection", true);
            return note ? { verificationStatus: "rejected", note } : null;
        },
      ]);
    actions.push([
      isActive === false ? "Activate" : "Deactivate",
      "PATCH",
      `/admin/providers/${encodeURIComponent(id)}/status`,
      () => ({ isActive: isActive === false }),
    ]);
  }
  if (config.role === "admin" && config.title === "Service moderation")
    actions.push(
      [
        isActive === false ? "Activate" : "Deactivate",
        "PATCH",
        `/admin/services/${encodeURIComponent(id)}/status`,
        () => ({ isActive: isActive === false }),
      ],
      [
        "Delete",
        "DELETE",
        `/admin/services/${encodeURIComponent(id)}`,
        () => (window.confirm("Delete this service listing?") ? {} : null),
      ],
    );
  if (config.role === "admin" && config.title === "Booking management") {
    if (status === "pending" || status === "accepted")
      actions.push([
        "Cancel",
        "PATCH",
        `/admin/bookings/${encodeURIComponent(id)}/status`,
        () => {
          const note = askNote("Cancellation note (required)", true);
          return note ? { status: "cancelled", note } : null;
        },
      ]);
    if (status === "in_progress")
      actions.push([
        "Complete",
        "PATCH",
        `/admin/bookings/${encodeURIComponent(id)}/status`,
        () => {
          const note = askNote("Completion note (required)", true);
          return note ? { status: "completed", note } : null;
        },
      ]);
  }
  if (config.role === "admin" && config.title === "Review moderation") {
    const hidden = String(item.status || "").toLowerCase() === "hidden";
    actions.push(
      [
        hidden ? "Restore" : "Hide",
        "PATCH",
        `/admin/reviews/${encodeURIComponent(id)}/status`,
        () => {
          const note = hidden
            ? undefined
            : askNote("Moderation note (required)", true);
          return hidden || note
            ? {
                status: hidden ? "published" : "hidden",
                ...(note ? { note } : {}),
              }
            : null;
        },
      ],
      ...(hidden
        ? [[
            "Delete",
            "DELETE",
            `/admin/reviews/${encodeURIComponent(id)}`,
            () => (window.confirm("Delete this hidden review?") ? {} : null),
          ]]
        : []),
    );
  }

  return (
    <div className="row-action-wrap">
      {actions.map(([label, method, endpoint, getBody]) =>
        method === "NAVIGATE" ? (
          <Link key={label} className="table-action" to={endpoint}>
            {label}
          </Link>
        ) : (
          <button
            key={label}
            className="table-action"
            type="button"
            disabled={busy}
            onClick={async () => {
              const body = getBody();
              if (body !== null) await act(method, endpoint, body);
            }}
          >
            {busy ? "Saving…" : label}
          </button>
        ),
      )}
      {error && (
        <span className="row-action-error" role="alert">
          {error}
        </span>
      )}
    </div>
  );
}

export function RecordsPage({ path, createOpen = false }) {
  const config = recordSettings[path];
  const [searchParams, setSearchParams] = useSearchParams();
  const [search, setSearch] = useState(searchParams.get("q") || "");
  const page = Number(searchParams.get("page") || 1);
  const query = Object.fromEntries(
    [...searchParams.entries()].filter(
      ([key, value]) => key !== "q" && value !== "",
    ),
  );
  const { data, error, isLoading, mutate } = useApi(config?.endpoint, {
    ...query,
    ...(searchParams.get("q") ? { q: searchParams.get("q") } : {}),
  });
  const items = getItems(data, config?.keys);
  const pagination = data?.pagination || {};
  const pages = Math.max(
    1,
    Number(
      pagination.pages ??
        pagination.totalPages ??
        (Math.ceil((pagination.total || 0) / (pagination.limit || 20)) || 1),
    ),
  );

  if (!config)
    return (
      <EmptyState
        title="Page not found"
        body="This dashboard page is not available."
      />
    );
  function submit(event) {
    event.preventDefault();
    setSearchParams(search.trim() ? { q: search.trim(), page: "1" } : {});
  }
  function updatePage(next) {
    setSearchParams((previous) => {
      previous.set("page", String(next));
      return previous;
    });
  }
  const actions = (item) => (
    <RowActions config={config} item={item} onDone={mutate} />
  );
  const canCreateCategory = path === "/admin/categories";
  const canCreateService = path === "/provider/services";
  return (
    <>
      <PageIntro
        eyebrow={humanize(config.role)}
        title={config.title}
        description={config.description}
        actions={
          canCreateCategory ? (
            <Link className="btn btn-primary-blue" to="/admin/categories/new">
              Add category
            </Link>
          ) : canCreateService ? (
            <Link className="btn btn-primary-blue" to="/provider/services/new">
              Add service
            </Link>
          ) : null
        }
      />
      <form className="list-toolbar" onSubmit={submit}>
        <label className="search-control">
          <i className="bi bi-search" aria-hidden="true" />
          <input
            aria-label={`Search ${config.title.toLowerCase()}`}
            value={search}
            onChange={(event) => setSearch(event.target.value)}
            placeholder="Search records"
          />
        </label>
        {config.title.toLowerCase().includes("booking") && (
          <label className="status-filter">
            Status
            <select
              aria-label="Filter bookings by status"
              value={searchParams.get("status") || ""}
              onChange={(event) => {
                const next = Object.fromEntries(searchParams.entries());
                if (event.target.value) next.status = event.target.value;
                else delete next.status;
                next.page = "1";
                setSearchParams(next);
              }}
            >
              <option value="">All statuses</option>
              {[
                "pending",
                "accepted",
                "rejected",
                "in_progress",
                "completed",
                "cancelled",
              ].map((status) => (
                <option value={status} key={status}>
                  {humanize(status)}
                </option>
              ))}
            </select>
          </label>
        )}
        <button className="btn btn-outline-dark-blue" type="submit">
          Search
        </button>
      </form>
      {isLoading ? (
        <LoadingState />
      ) : error ? (
        <ErrorState message={getApiError(error)} retry={mutate} />
      ) : (
        <>
          <ResourceTable
            items={items}
            fields={config.fields}
            detailTo={config.detail}
            actions={actions}
            emptyTitle={`No ${config.title.toLowerCase()} found`}
            emptyBody="Try another search or check back later."
          />
          <Pager page={page} pages={pages} onChange={updatePage} />
        </>
      )}
      {canCreateCategory && (
        <CategoryCreateForm onSaved={mutate} initiallyOpen={createOpen} />
      )}
    </>
  );
}

function CategoryCreateForm({ onSaved, initiallyOpen }) {
  const [expanded, setExpanded] = useState(initiallyOpen);
  const [form, setForm] = useState({ name: "", description: "" });
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  async function submit(event) {
    event.preventDefault();
    setBusy(true);
    setError("");
    try {
      await requestResource("POST", "/admin/categories", form);
      setForm({ name: "", description: "" });
      setExpanded(false);
      await onSaved();
    } catch (requestError) {
      setError(getApiError(requestError));
    } finally {
      setBusy(false);
    }
  }
  return (
    <section className="dashboard-panel">
      <button
        className="text-link"
        type="button"
        onClick={() => setExpanded(!expanded)}
      >
        {expanded ? "Close category form" : "Create category"}{" "}
        <i
          className={`bi ${expanded ? "bi-dash" : "bi-plus"}`}
          aria-hidden="true"
        />
      </button>
      {expanded && (
        <form className="form-grid compact-form" onSubmit={submit}>
          <Field
            label="Name"
            id="category-name"
            required
            maxLength="100"
            value={form.name}
            onChange={(event) => setForm({ ...form, name: event.target.value })}
          />
          <Field
            label="Description"
            id="category-description"
            as="textarea"
            rows="3"
            value={form.description}
            onChange={(event) =>
              setForm({ ...form, description: event.target.value })
            }
          />
          {error && (
            <p className="form-error" role="alert">
              {error}
            </p>
          )}
          <button className="btn btn-primary-blue" disabled={busy}>
            {busy ? "Saving…" : "Create category"}
          </button>
        </form>
      )}
    </section>
  );
}

export function AdminRecordDetailPage() {
  const { id } = useParams();
  const path = window.location.pathname.split("/").slice(0, 3).join("/");
  const config = recordSettings[path];
  const { data, error, isLoading, mutate } = useApi(
    config ? `${config.endpoint}/${encodeURIComponent(id)}` : null,
  );
  const record = asRecord(data?.data, [
    "item",
    "provider",
    "service",
    "category",
  ]);
  if (!config)
    return (
      <EmptyState
        title="Page not found"
        body="This administrative detail page is not available."
      />
    );
  if (isLoading) return <LoadingState />;
  if (error) return <ErrorState message={getApiError(error)} retry={mutate} />;
  return (
    <>
      <PageIntro
        eyebrow="ADMIN DETAILS"
        title={
          record.businessName || record.title || record.name || config.title
        }
        description={
          record.description ||
          record.bio ||
          "Review this record using the management controls below."
        }
      />
      <ResourceTable
        items={[record]}
        fields={config.fields}
        actions={(item) => (
          <RowActions config={config} item={item} onDone={mutate} />
        )}
      />
    </>
  );
}

export function BookingDetailPage() {
  const { id } = useParams();
  const { user } = useAuth();
  const basePath =
    user?.role === "provider"
      ? "/providers/bookings"
      : user?.role === "admin"
        ? "/admin/bookings"
        : "/bookings";
  const { data, error, isLoading, mutate } = useApi(
    `${basePath}/${encodeURIComponent(id)}`,
  );
  const booking = asRecord(data?.data, ["booking", "item"]);
  if (isLoading) return <LoadingState />;
  if (error) return <ErrorState message={getApiError(error)} retry={mutate} />;
  const service = booking.service || booking.serviceSnapshot || {};
  return (
    <>
      <PageIntro
        eyebrow="BOOKING DETAILS"
        title={service.title || "Service booking"}
        description="Details and current status for this booking."
        actions={<StatusBadge status={booking.status} />}
      />
      <section className="detail-card">
        <dl className="detail-grid">
          <div>
            <dt>Status</dt>
            <dd>
              <StatusBadge status={booking.status} />
            </dd>
          </div>
          <div>
            <dt>Service date</dt>
            <dd>
              {displayDate(booking.bookingDate)}
              {booking.preferredTime ? ` · ${booking.preferredTime}` : ""}
            </dd>
          </div>
          <div>
            <dt>Address</dt>
            <dd>
              {[booking.serviceAddress?.address, booking.serviceAddress?.city]
                .filter(Boolean)
                .join(", ") || "—"}
            </dd>
          </div>
          <div>
            <dt>Contact</dt>
            <dd>
              {booking.contactName || "—"}
              {booking.contactPhone ? ` · ${booking.contactPhone}` : ""}
            </dd>
          </div>
          <div>
            <dt>Provider</dt>
            <dd>
              {booking.provider?.businessName || booking.provider?.name || "—"}
            </dd>
          </div>
          <div>
            <dt>Price</dt>
            <dd>
              {money(booking.agreedPrice)}
            </dd>
          </div>
          <div className="detail-wide">
            <dt>Notes</dt>
            <dd>{booking.customerNotes || "No additional notes."}</dd>
          </div>
        </dl>
        {user?.role === "customer" && booking.status === "completed" && (
          <Link
            className="btn btn-primary-blue"
            to={`/customer/reviews?bookingId=${encodeURIComponent(getId(booking) || id)}`}
          >
            Review this booking
          </Link>
        )}
      </section>
    </>
  );
}

export function ProfilePage({ provider = false }) {
  const { refreshUser, user: accountUser } = useAuth();
  const endpoint = provider ? "/providers/me" : "/auth/me";
  const { data, error, isLoading, mutate } = useApi(endpoint);
  const categoriesRequest = useApi(provider ? "/categories" : null);
  const record = asRecord(data?.data, [provider ? "provider" : "user", "profile"]);
  const needsProviderSetup = provider && error?.response?.status === 404;
  const [form, setForm] = useState(null);
  const [notice, setNotice] = useState("");
  const [saveError, setSaveError] = useState("");
  const [busy, setBusy] = useState(false);
  const categories = getItems(categoriesRequest.data, ["categories", "items", "results"])
    .filter((category) => category.isActive !== false);
  if (isLoading) return <LoadingState />;
  if (error && !needsProviderSetup)
    return <ErrorState message={getApiError(error)} retry={mutate} />;
  const values = form || {
    name: accountUser?.name || record.user?.name || record.name || "",
    email: accountUser?.email || record.user?.email || record.email || "",
    phone: record.phone || accountUser?.phone || record.user?.phone || "",
    city: accountUser?.city || record.user?.city || record.city || "",
    address: accountUser?.address || record.user?.address || record.address || "",
    businessName: record.businessName || "",
    bio: record.bio || "",
    serviceAreas: Array.isArray(record.serviceAreas) ? record.serviceAreas.join(", ") : record.serviceAreas || "",
    categories: Array.isArray(record.categories) ? record.categories.map(getId).filter(Boolean) : [],
    experienceYears: record.experienceYears ?? "",
    profileImage: record.profileImage || "",
    isAvailable: record.isAvailable ?? true,
  };

  async function submit(event) {
    event.preventDefault();
    setBusy(true);
    setSaveError("");
    setNotice("");
    const payload = { ...values };
    if (provider) {
      payload.serviceAreas = String(values.serviceAreas).split(",").map((value) => value.trim()).filter(Boolean);
      payload.categories = values.categories;
      if (payload.experienceYears !== "") payload.experienceYears = Number(payload.experienceYears);
      const availability = Boolean(payload.isAvailable);
      delete payload.isAvailable;
      delete payload.name;
      delete payload.email;
      delete payload.city;
      delete payload.address;
      if (payload.categories.length === 0) {
        setSaveError("Select at least one active service category for your provider profile.");
        setBusy(false);
        return;
      }
      try {
        if (needsProviderSetup) {
          payload.isAvailable = availability;
          await requestResource("POST", "/providers/profile", payload);
        } else {
          await requestResource("PUT", "/providers/me", payload);
          if (availability !== record.isAvailable)
            await requestResource("PATCH", "/providers/me/availability", { isAvailable: availability });
        }
      } catch (requestError) {
        setSaveError(getApiError(requestError));
        setBusy(false);
        return;
      }
    } else {
      try {
        await updateCurrentUser({ name: payload.name, phone: payload.phone, city: payload.city, address: payload.address });
      } catch (requestError) {
        setSaveError(getApiError(requestError));
        setBusy(false);
        return;
      }
    }
    try {
      await mutate();
      if (!provider) await refreshUser();
      setForm(null);
      setNotice("Your profile was updated.");
    } catch (requestError) {
      setSaveError(getApiError(requestError));
    } finally {
      setBusy(false);
    }
  }

  function toggleCategory(categoryId) {
    const selected = new Set(values.categories);
    if (selected.has(categoryId)) selected.delete(categoryId);
    else if (selected.size >= 10) {
      setSaveError("Choose no more than 10 service categories.");
      return;
    } else selected.add(categoryId);
    setSaveError("");
    setForm({ ...values, categories: [...selected] });
  }

  return (
    <>
      <PageIntro
        eyebrow={provider ? "PROVIDER ACCOUNT" : "CUSTOMER ACCOUNT"}
        title={provider ? "Provider profile" : "Your profile"}
        description={provider ? "Keep your business details and service coverage current." : "Update your contact information. Email changes are not supported by the current API."}
      />
      <form className="form-card" onSubmit={submit}>
        <div className="form-grid">
          <Field label="Name" id="profile-name" required value={values.name} readOnly={provider}
            onChange={(event) => setForm({ ...values, name: event.target.value })} />
          <Field label="Email" id="profile-email" type="email" autoComplete="email" value={values.email} readOnly />
          <Field label="Phone" id="profile-phone" type="tel" value={values.phone}
            onChange={(event) => setForm({ ...values, phone: event.target.value })} />
          <Field label="City" id="profile-city" maxLength="60" value={values.city}
            onChange={(event) => setForm({ ...values, city: event.target.value })} />
          <Field label="Address" id="profile-address" maxLength="200" value={values.address}
            onChange={(event) => setForm({ ...values, address: event.target.value })} />
          {provider && (
            <>
              <Field label="Business name" id="businessName" required maxLength="100" value={values.businessName}
                onChange={(event) => setForm({ ...values, businessName: event.target.value })} />
              <Field label="Profile image URL" id="profileImage" type="url" maxLength="500" value={values.profileImage}
                onChange={(event) => setForm({ ...values, profileImage: event.target.value })} />
              <Field label="Experience (years)" id="experienceYears" type="number" min="0" max="60" step="1" value={values.experienceYears}
                onChange={(event) => setForm({ ...values, experienceYears: event.target.value })} />
              <Field label="Service areas (comma separated)" id="serviceAreas" maxLength="600" value={values.serviceAreas}
                onChange={(event) => setForm({ ...values, serviceAreas: event.target.value })} />
              <Field label="Business bio" id="bio" as="textarea" rows="4" maxLength="1000" value={values.bio}
                onChange={(event) => setForm({ ...values, bio: event.target.value })} />
              <fieldset className="category-choices form-wide">
                <legend>Service categories</legend>
                {categoriesRequest.error ? (
                  <p className="form-error" role="alert">{getApiError(categoriesRequest.error)}</p>
                ) : categoriesRequest.isLoading ? (
                  <p className="muted-copy">Loading active categories…</p>
                ) : categories.length ? (
                  <div className="category-check-grid">
                    {categories.map((category) => {
                      const categoryId = getId(category);
                      return (
                        <label className="category-check" key={categoryId}>
                          <input type="checkbox" checked={values.categories.includes(categoryId)} onChange={() => toggleCategory(categoryId)} />
                          <span>{category.name}</span>
                        </label>
                      );
                    })}
                  </div>
                ) : <p className="muted-copy">No active service categories are available.</p>}
              </fieldset>
              <label className="availability-field">
                <input type="checkbox" checked={Boolean(values.isAvailable)} onChange={(event) => setForm({ ...values, isAvailable: event.target.checked })} />
                <span>Available for new service requests</span>
              </label>
              <div className="profile-verification">
                <span>Verification</span>
                <StatusBadge status={record.verificationStatus || "pending"} />
                <small>Verification status is managed by FixIt administrators.</small>
              </div>
            </>
          )}
        </div>
        {saveError && <p className="form-error" role="alert">{saveError}</p>}
        {notice && <p className="form-success" role="status">{notice}</p>}
        <button className="btn btn-primary-blue" disabled={busy || (provider && categoriesRequest.isLoading)}>
          {busy ? "Saving…" : needsProviderSetup ? "Create provider profile" : "Save profile"}
        </button>
      </form>
    </>
  );
}

export function SettingsPage() {
  const { changePassword } = useAuth();
  const [form, setForm] = useState({
    currentPassword: "",
    newPassword: "",
    confirmPassword: "",
  });
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");
  const [busy, setBusy] = useState(false);
  async function submit(event) {
    event.preventDefault();
    setError("");
    setSuccess("");
    if (form.newPassword.length < 8)
      return setError("Use a new password with at least 8 characters.");
    if (form.newPassword !== form.confirmPassword)
      return setError("The new passwords do not match.");
    setBusy(true);
    try {
      await changePassword({
        currentPassword: form.currentPassword,
        newPassword: form.newPassword,
      });
      setForm({ currentPassword: "", newPassword: "", confirmPassword: "" });
      setSuccess("Your password has been changed.");
    } catch (requestError) {
      setError(getApiError(requestError));
    } finally {
      setBusy(false);
    }
  }
  return (
    <>
      <PageIntro
        eyebrow="ACCOUNT SECURITY"
        title="Settings"
        description="Change your password. Passwords are never saved in this browser."
      />
      <form className="form-card narrow-form" onSubmit={submit}>
        <Field
          label="Current password"
          id="currentPassword"
          type="password"
          autoComplete="current-password"
          required
          value={form.currentPassword}
          onChange={(event) =>
            setForm({ ...form, currentPassword: event.target.value })
          }
        />
        <Field
          label="New password"
          id="newPassword"
          type="password"
          autoComplete="new-password"
          minLength="8"
          required
          value={form.newPassword}
          onChange={(event) =>
            setForm({ ...form, newPassword: event.target.value })
          }
        />
        <Field
          label="Confirm new password"
          id="confirmPassword"
          type="password"
          autoComplete="new-password"
          required
          value={form.confirmPassword}
          onChange={(event) =>
            setForm({ ...form, confirmPassword: event.target.value })
          }
        />
        {error && (
          <p className="form-error" role="alert">
            {error}
          </p>
        )}
        {success && (
          <p className="form-success" role="status">
            {success}
          </p>
        )}
        <button className="btn btn-primary-blue" disabled={busy}>
          {busy ? "Updating…" : "Change password"}
        </button>
      </form>
    </>
  );
}

export function ProviderServiceFormPage() {
  const { id } = useParams();
  const editing = Boolean(id);
  const { data, error, isLoading, mutate } = useApi(
    editing ? `/providers/services/${encodeURIComponent(id)}` : null,
  );
  const categoriesRequest = useApi("/categories");
  const providerProfileRequest = useApi("/providers/me");
  const record = asRecord(data?.data, ["service", "item"]);
  const providerProfile = asRecord(providerProfileRequest.data?.data, ["provider", "profile"]);
  const allowedCategoryIds = new Set(
    asList(providerProfile.categories).map((category) =>
      typeof category === "string" ? category : getId(category),
    ),
  );
  const [form, setForm] = useState(null);
  const [saveError, setSaveError] = useState("");
  const [busy, setBusy] = useState(false);
  const navigate = useNavigate();
  const initial = form || {
    title: record.title || "",
    description: record.description || "",
    categoryId: record.category?._id || record.category || "",
    price: record.basePrice ?? "",
    priceType: record.priceType || "fixed",
    estimatedDuration: record.estimatedDuration ?? "",
    image: record.image || "",
    images: Array.isArray(record.images)
      ? record.images
          .map((image) => (typeof image === "string" ? image : image.url))
          .join("\n")
      : "",
  };
  const categories = getItems(categoriesRequest.data, [
    "categories",
    "items",
    "results",
  ]).filter(
    (item) =>
      allowedCategoryIds.has(getId(item)) &&
      item.isActive !== false &&
      item.active !== false,
  );
  async function submit(event) {
    event.preventDefault();
    setBusy(true);
    setSaveError("");
    const payload = {
      title: initial.title.trim(),
      description: initial.description.trim(),
      category: initial.categoryId,
      basePrice: Number(initial.price),
      priceType: initial.priceType,
      estimatedDuration:
        initial.estimatedDuration === "" ? undefined : Number(initial.estimatedDuration),
      image: initial.image.trim(),
      images: initial.images
        .split("\n")
        .map((value) => value.trim())
        .filter(Boolean),
    };
    try {
      if (editing)
        await requestResource(
          "PUT",
          `/providers/services/${encodeURIComponent(id)}`,
          payload,
        );
      else await requestResource("POST", "/providers/services", payload);
      await mutate();
      navigate("/provider/services");
    } catch (requestError) {
      setSaveError(getApiError(requestError));
    } finally {
      setBusy(false);
    }
  }
  if (isLoading || providerProfileRequest.isLoading) return <LoadingState />;
  if (error) return <ErrorState message={getApiError(error)} retry={mutate} />;
  if (providerProfileRequest.error)
    return <ErrorState message={getApiError(providerProfileRequest.error)} retry={providerProfileRequest.mutate} />;
  if (categoriesRequest.error)
    return <ErrorState message={getApiError(categoriesRequest.error)} retry={categoriesRequest.mutate} />;
  return (
    <>
      <PageIntro
        eyebrow="YOUR LISTINGS"
        title={editing ? "Edit service" : "Add a service"}
        description="Add accurate details customers can use to choose the right professional."
      />
      <form className="form-card" onSubmit={submit}>
        <div className="form-grid">
          <Field
            label="Service title"
            id="title"
            required
            maxLength="100"
            value={initial.title}
            onChange={(event) =>
              setForm({ ...initial, title: event.target.value })
            }
          />
          <Field
            label="Category"
            id="categoryId"
            as="select"
            required
            value={initial.categoryId}
            onChange={(event) =>
              setForm({ ...initial, categoryId: event.target.value })
            }
          >
            <option value="">Select a category</option>
            {categories.map((category) => (
              <option value={getId(category)} key={getId(category)}>
                {category.name}
              </option>
            ))}
          </Field>
          {categories.length === 0 && (
            <p className="form-note form-wide">
              Add active categories to your provider profile before creating a service listing.
            </p>
          )}
          <Field
            label="Description"
            id="description"
            as="textarea"
            rows="5"
            minLength="10"
            maxLength="2000"
            required
            value={initial.description}
            onChange={(event) =>
              setForm({ ...initial, description: event.target.value })
            }
          />
          <Field
            label="Base price"
            id="price"
            type="number"
            min="0.01"
            max="10000000"
            step="0.01"
            required
            value={initial.price}
            onChange={(event) =>
              setForm({ ...initial, price: event.target.value })
            }
          />
          <Field
            label="Price type"
            id="priceType"
            as="select"
            value={initial.priceType}
            onChange={(event) =>
              setForm({ ...initial, priceType: event.target.value })
            }
          >
            <option value="fixed">Fixed</option>
            <option value="hourly">Hourly</option>
            <option value="starting_from">Starting from</option>
          </Field>
          <Field
            label="Estimated duration (minutes)"
            id="estimatedDuration"
            type="number"
            min="5"
            max="10080"
            step="1"
            placeholder="Minutes"
            value={initial.estimatedDuration}
            onChange={(event) =>
              setForm({ ...initial, estimatedDuration: event.target.value })
            }
          />
          <Field
            label="Main image URL (optional)"
            id="image"
            type="url"
            value={initial.image}
            onChange={(event) =>
              setForm({ ...initial, image: event.target.value })
            }
          />
          <Field
            label="Image URLs (one per line)"
            id="images"
            as="textarea"
            rows="3"
            maxLength="2500"
            value={initial.images}
            onChange={(event) =>
              setForm({ ...initial, images: event.target.value })
            }
          />
          <small className="form-note form-wide">
            The current backend accepts image URLs. File upload is not
            available.
          </small>
        </div>
        {saveError && (
          <p className="form-error" role="alert">
            {saveError}
          </p>
        )}
        <button
          className="btn btn-primary-blue"
          disabled={busy || categoriesRequest.isLoading || categories.length === 0}
        >
          {busy ? "Saving…" : editing ? "Save service" : "Create service"}
        </button>
      </form>
    </>
  );
}

export function CustomerReviewsPage() {
  const [params] = useSearchParams();
  const bookingId = params.get("bookingId") || "";
  const { data, error, isLoading, mutate } = useApi("/reviews/my");
  const [form, setForm] = useState({ rating: "5", comment: "" });
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  const items = getItems(data, ["reviews", "items", "results"]);
  const eligible = useApi(!bookingId ? "/bookings/my" : null, {
    status: "completed",
    limit: 50,
  });
  const completedBookings = getItems(eligible.data, [
    "bookings",
    "items",
    "results",
  ]).filter(
    (booking) =>
      !items.some(
        (review) =>
          String(review.booking?._id || review.bookingId || "") ===
          String(getId(booking)),
      ),
  );

  async function submit(event) {
    event.preventDefault();
    if (!bookingId)
      return setMessage("Open a completed booking to submit its review.");
    setBusy(true);
    setMessage("");
    try {
      await requestResource("POST", "/reviews", {
        bookingId,
        rating: Number(form.rating),
        comment: form.comment.trim(),
      });
      setForm({ rating: "5", comment: "" });
      setMessage("Your review was submitted.");
      await mutate();
    } catch (requestError) {
      setMessage(getApiError(requestError));
    } finally {
      setBusy(false);
    }
  }

  async function removeReview(id) {
    if (!window.confirm("Delete this review?")) return;
    try {
      await requestResource("DELETE", `/reviews/${encodeURIComponent(id)}`);
      await mutate();
    } catch (requestError) {
      setMessage(getApiError(requestError));
    }
  }

  async function editReview(review) {
    const ratingText = window.prompt(
      "Update your rating (1 to 5)",
      String(review.rating || 5),
    );
    if (ratingText === null) return;
    const rating = Number(ratingText);
    if (!Number.isInteger(rating) || rating < 1 || rating > 5) {
      setMessage("Choose a rating from 1 to 5.");
      return;
    }
    const comment = window.prompt(
      "Update your review comment",
      review.comment || "",
    );
    if (comment === null) return;
    try {
      await requestResource(
        "PUT",
        `/reviews/${encodeURIComponent(getId(review))}`,
        { rating, comment },
      );
      await mutate();
    } catch (requestError) {
      setMessage(getApiError(requestError));
    }
  }

  if (isLoading) return <LoadingState />;
  if (error) return <ErrorState message={getApiError(error)} retry={mutate} />;
  return (
    <>
      <PageIntro
        eyebrow="CUSTOMER FEEDBACK"
        title="My reviews"
        description="Review completed bookings and manage reviews that are still editable."
      />
      {bookingId && (
        <form className="form-card review-form" onSubmit={submit}>
          <h2>Share your experience</h2>
          <div className="form-grid">
            <Field
              label="Rating"
              id="rating"
              as="select"
              value={form.rating}
              onChange={(event) =>
                setForm({ ...form, rating: event.target.value })
              }
            >
              {[5, 4, 3, 2, 1].map((rating) => (
                <option value={rating} key={rating}>
                  {rating} star{rating === 1 ? "" : "s"}
                </option>
              ))}
            </Field>
            <Field
              label="Comment (optional)"
              id="comment"
              as="textarea"
              rows="4"
              maxLength="1000"
              value={form.comment}
              onChange={(event) =>
                setForm({ ...form, comment: event.target.value })
              }
            />
          </div>
          {message && (
            <p
              className={
                message.includes("submitted") ? "form-success" : "form-error"
              }
              role="status"
            >
              {message}
            </p>
          )}
          <button className="btn btn-primary-blue" disabled={busy}>
            {busy ? "Submitting…" : "Submit review"}
          </button>
        </form>
      )}
      <section className="dashboard-panel">
        <div className="panel-heading">
          <h2>Completed bookings ready for review</h2>
        </div>
        {eligible?.isLoading ? (
          <LoadingState />
        ) : completedBookings.length ? (
          <div className="eligible-list">
            {completedBookings.map((booking) => (
              <div className="eligible-row" key={getId(booking)}>
                <span>
                  {booking.service?.title || "Completed service"} ·{" "}
                  {displayDate(booking.bookingDate)}
                </span>
                <Link
                  className="table-action"
                  to={`/customer/reviews?bookingId=${encodeURIComponent(getId(booking))}`}
                >
                  Write review
                </Link>
              </div>
            ))}
          </div>
        ) : (
          <EmptyState
            title="No eligible bookings"
            body="Reviews can be submitted after a booking is completed."
          />
        )}
      </section>
      <section className="dashboard-panel">
        <div className="panel-heading">
          <h2>Submitted reviews</h2>
        </div>
        {message && !bookingId && (
          <p className="form-error" role="alert">
            {message}
          </p>
        )}
        <ResourceTable
          items={items}
          fields={[
            { path: "serviceTitle", label: "Service" },
            { path: "rating", label: "Rating" },
            { path: "comment", label: "Comment" },
            { path: "createdAt", label: "Date", type: "date" },
          ]}
          actions={(review) => {
            const hidden = review.isHidden || review.status === "hidden";
            const withinWindow =
              REVIEW_POLICY_CHECKED_AT - new Date(review.createdAt).getTime() <= REVIEW_EDIT_WINDOW_MS;
            return (
              <>
                {!hidden && withinWindow && (
                  <button className="table-action" type="button" onClick={() => editReview(review)}>
                    Edit
                  </button>
                )}
                {!hidden && (
                  <button className="table-action" type="button" onClick={() => removeReview(getId(review))}>
                    Delete
                  </button>
                )}
                {hidden ? (
                  <span className="muted-copy">Hidden by moderation</span>
                ) : !withinWindow ? (
                  <span className="muted-copy">Edit window closed</span>
                ) : null}
              </>
            );
          }}
          emptyTitle="No reviews yet"
          emptyBody="Your submitted reviews will appear here."
        />
      </section>
    </>
  );
}

export function ProviderReviewsPage() {
  const { data, error, isLoading, mutate } = useApi("/providers/reviews");
  const payload = asRecord(data?.data, ["summary", "stats"]);
  const reviews = getItems(data, ["reviews", "items", "results"]);
  const average =
    payload.averageRating ?? payload.avgRating ?? payload.average ?? null;
  const total =
    payload.totalReviews ??
    data?.pagination?.total ??
    (Array.isArray(data?.data) ? reviews.length : null);
  const distribution = payload.ratingDistribution ?? payload.distribution;
  const distributionEntries =
    distribution && typeof distribution === "object"
      ? Object.entries(distribution).filter(([, value]) =>
          Number.isFinite(Number(value)),
        )
      : [];
  return (
    <>
      <PageIntro
        eyebrow="PROVIDER FEEDBACK"
        title="Customer reviews"
        description="Feedback submitted for your completed work."
      />
      {isLoading ? (
        <LoadingState />
      ) : error ? (
        <ErrorState message={getApiError(error)} retry={mutate} />
      ) : (
        <>
          <div className="metric-grid">
            {average !== null && (
              <article className="metric-card">
                <span>Average rating</span>
                <strong>{average}</strong>
              </article>
            )}
            {total !== null && (
              <article className="metric-card">
                <span>Total reviews</span>
                <strong>{total}</strong>
              </article>
            )}
          </div>
          {distributionEntries.length > 0 && (
            <section className="dashboard-panel">
              <h2>Rating distribution</h2>
              <div className="bar-chart">
                {distributionEntries.map(([rating, count]) => (
                  <div className="bar-row" key={rating}>
                    <span>{rating} stars</span>
                    <div className="bar-track">
                      <span
                        style={{
                          width: `${Math.max(2, (Number(count) / Math.max(...distributionEntries.map(([, value]) => Number(value)), 1)) * 100)}%`,
                        }}
                      />
                    </div>
                    <strong>{count}</strong>
                  </div>
                ))}
              </div>
            </section>
          )}
          <section className="dashboard-panel">
            <ResourceTable
              items={reviews}
              fields={[
                { path: "customer.name", label: "Customer" },
                { path: "rating", label: "Rating" },
                { path: "comment", label: "Comment" },
                { path: "createdAt", label: "Date", type: "date" },
              ]}
              emptyTitle="No reviews yet"
              emptyBody="Customer reviews will appear here after completed bookings."
            />
          </section>
        </>
      )}
    </>
  );
}

export function NotificationsPage() {
  const { user } = useAuth();
  const { data, error, isLoading, mutate } = useApi("/notifications");
  const stats = useApi(
    user?.role === "admin" ? "/admin/notifications/stats" : null,
  );
  const [actionError, setActionError] = useState("");
  const notifications = getItems(data, ["notifications", "items", "results"]);
  const { mutate: mutateCache } = useSWRConfig();
  async function action(method, endpoint) {
    setActionError("");
    try {
      await requestResource(method, endpoint);
      await mutate();
      await mutateCache("/notifications/unread-count");
    } catch (requestError) {
      setActionError(getApiError(requestError));
    }
  }
  return (
    <>
      <PageIntro
        eyebrow="UPDATES"
        title="Notifications"
        description="In-app updates about your FixIt account and activity."
        actions={
          <button
            className="btn btn-outline-dark-blue"
            type="button"
            onClick={() => action("PATCH", "/notifications/read-all")}
          >
            Mark all as read
          </button>
        }
      />
      {user?.role === "admin" && stats.data?.data && (
        <div className="metric-grid">
          {numberFields(stats.data.data).map(([label, value]) => (
            <article className="metric-card" key={label}>
              <span>{humanize(label)}</span>
              <strong>{value}</strong>
            </article>
          ))}
        </div>
      )}
      {actionError && <ErrorState message={actionError} />}
      {isLoading ? (
        <LoadingState />
      ) : error ? (
        <ErrorState message={getApiError(error)} retry={mutate} />
      ) : notifications.length ? (
        <div className="notification-list">
          {notifications.map((item, index) => {
            const id = getId(item);
            const unread = item.isRead === false || item.read === false;
            return (
              <article
                className={`notification-item${unread ? " unread" : ""}`}
                key={id || index}
              >
                <span className="notification-dot" aria-hidden="true" />
                <div className="notification-copy">
                  <strong>{item.title || item.type || "FixIt update"}</strong>
                  <p>
                    {item.message ||
                      item.body ||
                      "You have a new account update."}
                  </p>
                  <small>
                    {displayDate(item.createdAt, {
                      dateStyle: "medium",
                      timeStyle: "short",
                    })}
                  </small>
                </div>
                <div className="notification-actions">
                  {unread && (
                    <button
                      className="table-action"
                      type="button"
                      onClick={() =>
                        action(
                          "PATCH",
                          `/notifications/${encodeURIComponent(id)}/read`,
                        )
                      }
                    >
                      Mark read
                    </button>
                  )}
                  <button
                    className="table-action"
                    type="button"
                    onClick={() =>
                      window.confirm("Delete this notification?") &&
                      action(
                        "DELETE",
                        `/notifications/${encodeURIComponent(id)}`,
                      )
                    }
                  >
                    Delete
                  </button>
                </div>
              </article>
            );
          })}
        </div>
      ) : (
        <EmptyState
          title="You’re all caught up"
          body="New in-app notifications will show up here."
        />
      )}
    </>
  );
}
