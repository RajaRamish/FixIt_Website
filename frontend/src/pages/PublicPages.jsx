import { useMemo, useState } from "react";
import {
  Link,
  useNavigate,
  useParams,
  useSearchParams,
} from "react-router-dom";
import { useApi } from "../hooks/useApi.js";
import { api, getApiError } from "../services/api.js";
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
  SkeletonGrid,
  StatusBadge,
} from "../components/Feedback.jsx";
import { StarRating } from "../components/HomeSections.jsx";

const categoriesEndpoint = "/categories";

function safeImageUrl(value) {
  if (typeof value !== "string" || !value.trim()) return null;
  try {
    const url = new URL(value, window.location.origin);
    return ["http:", "https:"].includes(url.protocol) ? url.toString() : null;
  } catch {
    return null;
  }
}

function CardGrid({ items, type }) {
  if (!items.length)
    return (
      <EmptyState
        title={`No ${type} available`}
        body="Check back later or adjust your search."
      />
    );
  return (
    <div className="market-grid">
      {items.map((item, index) => {
        const id = getId(item) || item.categoryId || item.serviceId || index;
        const isCategory = type === "categories";
        const title = item.name || item.title || item.businessName || "Service";
        const link = isCategory
          ? `/categories/${encodeURIComponent(id)}`
          : `/services/${encodeURIComponent(id)}`;
        return (
          <article className="market-card" key={id}>
            <div className="market-card-icon">
              <i
                className={`bi ${isCategory ? "bi-grid" : "bi-tools"}`}
                aria-hidden="true"
              />
            </div>
            <div className="market-card-body">
              <h2>
                <Link to={link}>{title}</Link>
              </h2>
              <p>
                {item.description ||
                  item.shortDescription ||
                  item.category?.name ||
                  "Explore trusted local help for this service."}
              </p>
              {!isCategory && (
                <div className="market-card-meta">
                  <span>
                    {money(item.basePrice, item.currency)}
                    {item.priceType ? ` · ${humanize(item.priceType)}` : ""}
                  </span>
                  {item.averageRating && (
                    <span>
                      <i className="bi bi-star-fill" aria-hidden="true" />{" "}
                      {item.averageRating}
                    </span>
                  )}
                </div>
              )}
              <Link className="text-link" to={link}>
                {isCategory ? "Explore category" : "View service"}{" "}
                <i className="bi bi-arrow-right" aria-hidden="true" />
              </Link>
            </div>
          </article>
        );
      })}
    </div>
  );
}

export function CategoriesPage() {
  const { data, error, isLoading, mutate } = useApi(categoriesEndpoint);
  const categories = asList(data?.data, [
    "categories",
    "items",
    "results",
  ]).filter((item) => item.isActive !== false && item.active !== false);
  return (
    <main className="page-wrap container-xl">
      <PageIntro
        eyebrow="FIND YOUR FIX"
        title="Service categories"
        description="Browse the home services currently available from FixIt professionals."
      />
      {isLoading ? (
        <LoadingState />
      ) : error ? (
        <ErrorState message={getApiError(error)} retry={mutate} />
      ) : (
        <CardGrid items={categories} type="categories" />
      )}
    </main>
  );
}

export function CategoryDetailsPage() {
  const { id } = useParams();
  const categoryRequest = useApi(`/categories/${encodeURIComponent(id)}`);
  const servicesRequest = useApi("/services", { category: id, limit: 50 });
  const category = asRecord(categoryRequest.data?.data, ["category", "item"]);
  const services = asList(servicesRequest.data?.data, ["services", "items", "results"]);
  return (
    <main className="page-wrap container-xl">
      <PageIntro
        eyebrow="CATEGORY"
        title={category.name || "Category details"}
        description={category.description || "See available services in this category."}
        actions={
          <Link className="btn btn-outline-dark-blue" to={`/services?category=${encodeURIComponent(id)}`}>
            Browse services
          </Link>
        }
      />
      {categoryRequest.isLoading ? (
        <LoadingState />
      ) : categoryRequest.error ? (
        <ErrorState message={getApiError(categoryRequest.error)} retry={categoryRequest.mutate} />
      ) : servicesRequest.isLoading ? (
        <LoadingState label="Loading services in this category…" />
      ) : servicesRequest.error ? (
        <ErrorState message={getApiError(servicesRequest.error)} retry={servicesRequest.mutate} />
      ) : (
        <CardGrid items={services} type="services" />
      )}
    </main>
  );
}

export function ServicesPage() {
  const [searchParams, setSearchParams] = useSearchParams();
  const [form, setForm] = useState(() =>
    Object.fromEntries(searchParams.entries()),
  );
  const page = Number(searchParams.get("page") || 1);
  const query = useMemo(
    () =>
      Object.fromEntries(
        [...searchParams.entries()].filter(([, value]) => value !== ""),
      ),
    [searchParams],
  );
  const { data, error, isLoading, mutate } = useApi("/services", query);
  const services = asList(data?.data, ["services", "items", "results"]);
  const pagination = data?.pagination || {};
  const pages = Math.max(
    1,
    Number(
      pagination.pages ??
        pagination.totalPages ??
        (Math.ceil((pagination.total || 0) / (pagination.limit || 12)) || 1),
    ),
  );
  const categories = useApi(categoriesEndpoint);

  function submit(event) {
    event.preventDefault();
    const next = Object.fromEntries(
      Object.entries(form).filter(([, value]) => String(value || "").trim()),
    );
    next.page = "1";
    setSearchParams(next);
  }

  function updatePage(nextPage) {
    setSearchParams((previous) => {
      previous.set("page", String(nextPage));
      return previous;
    });
  }

  return (
    <main className="page-wrap container-xl">
      <PageIntro
        eyebrow="LOCAL SERVICES"
        title="Find the right pro"
        description="Search current listings and narrow your results to fit the job."
      />
      <form className="filter-panel" onSubmit={submit}>
        <Field
          label="Search"
          id="q"
          placeholder="Try plumbing or light installation"
          value={form.q || ""}
          onChange={(event) => setForm({ ...form, q: event.target.value })}
        />
        <Field
          label="Category"
          id="category"
          as="select"
          value={form.category || ""}
          onChange={(event) =>
            setForm({ ...form, category: event.target.value })
          }
        >
          <option value="">All categories</option>
          {asList(categories.data?.data, ["categories", "items"]).map(
            (item) => (
              <option value={getId(item)} key={getId(item)}>
                {item.name}
              </option>
            ),
          )}
        </Field>
        <Field
          label="Min price"
          id="minPrice"
          type="number"
          min="0"
          value={form.minPrice || ""}
          onChange={(event) =>
            setForm({ ...form, minPrice: event.target.value })
          }
        />
        <Field
          label="Max price"
          id="maxPrice"
          type="number"
          min="0"
          value={form.maxPrice || ""}
          onChange={(event) =>
            setForm({ ...form, maxPrice: event.target.value })
          }
        />
        <Field
          label="Price type"
          id="priceType"
          as="select"
          value={form.priceType || ""}
          onChange={(event) =>
            setForm({ ...form, priceType: event.target.value })
          }
        >
          <option value="">Any</option>
          <option value="fixed">Fixed</option>
          <option value="hourly">Hourly</option>
          <option value="starting_from">Starting from</option>
        </Field>
        <Field
          label="Provider ID"
          id="provider"
          value={form.provider || ""}
          onChange={(event) =>
            setForm({ ...form, provider: event.target.value })
          }
        />
        <Field
          label="Service area"
          id="serviceArea"
          value={form.serviceArea || ""}
          onChange={(event) =>
            setForm({ ...form, serviceArea: event.target.value })
          }
        />
        <Field
          label="Availability"
          id="isAvailable"
          as="select"
          value={form.isAvailable || ""}
          onChange={(event) =>
            setForm({ ...form, isAvailable: event.target.value })
          }
        >
          <option value="">Any</option>
          <option value="true">Available</option>
          <option value="false">Unavailable</option>
        </Field>
        <Field
          label="Sort"
          id="sort"
          as="select"
          value={form.sort || ""}
          onChange={(event) => setForm({ ...form, sort: event.target.value })}
        >
          <option value="">Recommended</option>
          <option value="basePrice">Price: low to high</option>
          <option value="-basePrice">Price: high to low</option>
          <option value="-averageRating">Highest rated</option>
          <option value="-createdAt">Newest first</option>
        </Field>
        <button className="btn btn-primary-blue filter-submit" type="submit">
          Apply filters
        </button>
      </form>
      {isLoading ? (
        <SkeletonGrid />
      ) : error ? (
        <ErrorState message={getApiError(error)} retry={mutate} />
      ) : (
        <>
          <CardGrid items={services} type="services" />
          <div className="pager">
            <button
              type="button"
              disabled={page <= 1}
              onClick={() => updatePage(page - 1)}
            >
              Previous
            </button>
            <span>
              Page {page} of {Math.max(pages, 1)}
            </span>
            <button
              type="button"
              disabled={page >= pages}
              onClick={() => updatePage(page + 1)}
            >
              Next
            </button>
          </div>
        </>
      )}
    </main>
  );
}

export function ServiceDetailsPage() {
  const { id } = useParams();
  const { data, error, isLoading, mutate } = useApi(
    `/services/${encodeURIComponent(id)}`,
  );
  const { data: reviewsResult, error: reviewsError } = useApi(
    `/services/${encodeURIComponent(id)}/reviews`,
  );
  const service = asRecord(data?.data, ["service", "item"]);
  const reviews = asList(reviewsResult?.data, ["reviews", "items", "results"]);
  const serviceId = getId(service) || id;
  const serviceImages = [
    ...(service.image ? [service.image] : []),
    ...(Array.isArray(service.images) ? service.images : []),
  ];
  if (isLoading)
    return (
      <main className="page-wrap container-xl">
        <LoadingState />
      </main>
    );
  if (error)
    return (
      <main className="page-wrap container-xl">
        <ErrorState message={getApiError(error)} retry={mutate} />
      </main>
    );
  return (
    <main className="page-wrap container-xl">
      <Link to="/services" className="back-link">
        <i className="bi bi-arrow-left" aria-hidden="true" /> All services
      </Link>
      <article className="service-detail">
        <div className="service-detail-main">
          <span className="eyebrow">SERVICE DETAILS</span>
          <h1>{service.title || service.name || "Home service"}</h1>
          {service.averageRating != null && (
            <p className="service-rating">
              <StarRating rating={service.averageRating} />{" "}
              <strong>{service.averageRating}</strong>{" "}
              {service.totalReviews != null && (
                <span>· {service.totalReviews} reviews</span>
              )}
            </p>
          )}
          {serviceImages.length > 0 && (
            <div className="service-gallery">
              {serviceImages.map((image, index) => {
                const url = safeImageUrl(
                  typeof image === "string" ? image : image?.url,
                );
                return url ? (
                  <img
                    src={url}
                    alt={`${service.title || "Service"} photo ${index + 1}`}
                    key={url}
                  />
                ) : null;
              })}
            </div>
          )}
          <p className="service-description">
            {service.description ||
              "Contact the provider for more information about this service."}
          </p>
          <div className="service-facts">
            <div>
              <small>Price</small>
              <strong>
                {money(service.basePrice, service.currency)}{" "}
                {service.priceType && (
                  <span>/ {humanize(service.priceType)}</span>
                )}
              </strong>
            </div>
            <div>
              <small>Duration</small>
              <strong>{service.estimatedDuration ? `${service.estimatedDuration} minutes` : "Ask provider"}</strong>
            </div>
            <div>
              <small>Availability</small>
              <StatusBadge
                status={service.provider?.isAvailable === false ? "unavailable" : "available"}
              />
            </div>
          </div>
          <h2>Service areas</h2>
          <p>
            {Array.isArray(service.provider?.serviceAreas)
              ? service.provider.serviceAreas.join(", ")
              : "Ask provider for current coverage."}
          </p>
          <h2>About the provider</h2>
          <div className="provider-summary">
            {safeImageUrl(service.provider?.profileImage) ? (
              <img
                className="provider-avatar provider-photo"
                src={safeImageUrl(service.provider.profileImage)}
                alt={`${service.provider.businessName || service.provider.name || "Provider"} profile`}
              />
            ) : (
              <span className="provider-avatar">
                <i className="bi bi-person" aria-hidden="true" />
              </span>
            )}
            <div>
              <strong>
                {service.provider?.businessName ||
                  service.provider?.name ||
                  "Local provider"}
              </strong>
              {service.provider?.averageRating != null && (
                <small className="provider-rating">
                  <i className="bi bi-star-fill" aria-hidden="true" />{" "}
                  {service.provider.averageRating}
                </small>
              )}
              <p>{service.provider?.bio || ""}</p>
              {service.provider?.experienceYears != null && (
                <small>
                  {service.provider.experienceYears} years of experience
                </small>
              )}
            </div>
          </div>
        </div>
        <aside className="booking-aside">
          <span className="eyebrow">BOOK THIS SERVICE</span>
            <strong className="booking-price">
              {money(service.basePrice, service.currency)}
            </strong>
          <p>
            Choose a date and time that works for you. Your request is sent
            directly to the provider.
          </p>
          <Link
            className="btn btn-primary-blue w-100"
            to={`/bookings/new?serviceId=${encodeURIComponent(serviceId)}`}
          >
            Book now <i className="bi bi-arrow-right ms-2" aria-hidden="true" />
          </Link>
        </aside>
      </article>
      <section className="review-list-section">
        <h2>Customer reviews</h2>
        {reviewsError ? (
          <ErrorState message={getApiError(reviewsError)} />
        ) : reviews.length ? (
          <div className="review-list">
            {reviews.map((review, index) => (
              <article className="review-row" key={getId(review) || index}>
                <div className="review-row-top">
                  <strong>
                    {review.customer?.name || review.customerName || "Customer"}
                  </strong>
                  <span>
                    <StarRating rating={review.rating} />{" "}
                    <strong>{review.rating ?? "—"}</strong>
                  </span>
                </div>
                <p>{review.comment || "No written comment."}</p>
                <small>{displayDate(review.createdAt)}</small>
              </article>
            ))}
          </div>
        ) : (
          <EmptyState
            title="No reviews yet"
            body="Reviews will appear here when customers share their experience."
          />
        )}
      </section>
    </main>
  );
}

export function BookingCreatePage() {
  const [searchParams] = useSearchParams();
  const serviceId = searchParams.get("serviceId") || "";
  const { data: serviceResult, isLoading: serviceLoading } = useApi(
    serviceId ? `/services/${encodeURIComponent(serviceId)}` : null,
  );
  const service = asRecord(serviceResult?.data, ["service", "item"]);
  const navigate = useNavigate();
  const [error, setError] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [idempotencyKey, setIdempotencyKey] = useState(() =>
    crypto.randomUUID(),
  );
  const [form, setForm] = useState({
    bookingDate: "",
    preferredTime: "",
    address: "",
    city: "",
    contactName: "",
    contactPhone: "",
    notes: "",
  });

  function handleChange(event) {
    setForm((current) => ({
      ...current,
      [event.target.name]: event.target.value,
    }));
    setError("");
  }

  async function submit(event) {
    event.preventDefault();
    const requested = new Date(`${form.bookingDate}T${form.preferredTime}`);
    const min = new Date(Date.now() + 30 * 60 * 1000);
    const max = new Date(Date.now() + 180 * 24 * 60 * 60 * 1000);
    if (
      Number.isNaN(requested.getTime()) ||
      requested < min ||
      requested > max
    ) {
      setError(
        "Choose a real date and time at least 30 minutes from now and within the next 180 days.",
      );
      return;
    }
    setSubmitting(true);
    try {
      const response = await api.post(
        "/bookings",
        { ...form, serviceId },
        { headers: { "Idempotency-Key": idempotencyKey } },
      );
      const result = response.data?.data ?? response.data;
      const booking = result?.booking ?? result;
      const bookingId = getId(booking);
      setIdempotencyKey(crypto.randomUUID());
      navigate(
        bookingId
          ? `/customer/bookings/${encodeURIComponent(bookingId)}`
          : "/customer/bookings",
      );
    } catch (requestError) {
      setError(getApiError(requestError));
    } finally {
      setSubmitting(false);
    }
  }

  if (!serviceId)
    return (
      <main className="page-wrap container-xl">
        <EmptyState
          title="Choose a service first"
          body="Browse available services, then select Book now."
          action="Browse services"
          to="/services"
        />
      </main>
    );
  return (
    <main className="page-wrap container-xl">
      <PageIntro
        eyebrow="BOOKING REQUEST"
        title="Schedule a service"
        description={
          serviceLoading
            ? "Loading service details…"
            : service.title ||
              service.name ||
              "Tell us when and where you need help."
        }
      />
      <form className="form-card booking-form" onSubmit={submit}>
        <div className="form-grid">
          <Field
            label="Booking date"
            id="bookingDate"
            type="date"
            required
            value={form.bookingDate}
            onChange={handleChange}
          />
          <Field
            label="Preferred time"
            id="preferredTime"
            type="time"
            required
            value={form.preferredTime}
            onChange={handleChange}
          />
          <Field
            label="Contact name"
            id="contactName"
            autoComplete="name"
            required
            value={form.contactName}
            onChange={handleChange}
          />
          <Field
            label="Contact phone"
            id="contactPhone"
            type="tel"
            autoComplete="tel"
            required
            value={form.contactPhone}
            onChange={handleChange}
          />
          <Field
            label="Address"
            id="address"
            required
            value={form.address}
            onChange={handleChange}
          />
          <Field
            label="City"
            id="city"
            required
            value={form.city}
            onChange={handleChange}
          />
          <Field
            label="Notes (optional)"
            id="notes"
            as="textarea"
            rows="4"
            value={form.notes}
            onChange={handleChange}
          />
        </div>
        {error && (
          <p className="form-error" role="alert">
            {error}
          </p>
        )}
        <button
          className="btn btn-primary-blue"
          type="submit"
          disabled={submitting || serviceLoading}
        >
          {submitting ? "Sending request…" : "Send booking request"}
        </button>
        <p className="form-note">
          No payment is collected through FixIt. The provider will confirm your
          request.
        </p>
      </form>
    </main>
  );
}
