import { Link } from "react-router-dom";
import { useApi } from "../hooks/useApi.js";
import { getApiError } from "../services/api.js";
import { asList, getId, humanize, money } from "../utils/data.js";
import servicePhoto from "../assets/fixit-service.webp";
import { EmptyState, ErrorState, LoadingState } from "./Feedback.jsx";

function safeImageUrl(value) {
  if (typeof value !== "string" || !value.trim()) return null;
  try {
    const url = new URL(value, window.location.origin);
    return ["http:", "https:"].includes(url.protocol) ? url.toString() : null;
  } catch {
    return null;
  }
}

export function StarRating({ rating = 0 }) {
  const score = Math.max(0, Math.min(5, Number(rating) || 0));
  return (
    <span aria-label={`${score} out of 5 stars`}>
      {Array.from({ length: 5 }, (_, index) => (
        <i
          className={`bi ${index < Math.round(score) ? "bi-star-fill" : "bi-star"}`}
          aria-hidden="true"
          key={index}
        />
      ))}
    </span>
  );
}

export function Categories() {
  const { data, error, isLoading, mutate } = useApi("/categories");
  const categories = asList(data?.data, [
    "categories",
    "items",
    "results",
  ]).filter((item) => item.isActive !== false && item.active !== false);

  return (
    <section className="section-pad categories-section" id="categories">
      <div className="container-xl">
        <div className="section-heading">
          <div>
            <span className="eyebrow">HELP FOR EVERY HOME</span>
            <h2>
              What can we help <span>fix?</span>
            </h2>
          </div>
          <Link className="text-link" to="/categories">
            Explore categories{" "}
            <i className="bi bi-arrow-right" aria-hidden="true" />
          </Link>
        </div>
        {isLoading ? (
          <LoadingState label="Loading available categories…" />
        ) : error ? (
          <ErrorState message={getApiError(error)} retry={mutate} />
        ) : categories.length ? (
          <div className="row g-3 g-lg-4">
            {categories.slice(0, 6).map((item, index) => (
              <div
                className="col-6 col-md-4 col-lg-2"
                key={getId(item) || item.name || index}
              >
                <Link
                  className="category-tile"
                  to={`/categories/${encodeURIComponent(getId(item))}`}
                >
                  <span className="category-icon">
                    <i className="bi bi-grid" aria-hidden="true" />
                  </span>
                  <strong>{item.name || "Service category"}</strong>
                  <small>
                    {item.description || "Browse services in this category"}
                  </small>
                </Link>
              </div>
            ))}
          </div>
        ) : (
          <EmptyState
            title="Categories are not available yet"
            body="Active service categories will appear here when returned by FixIt."
          />
        )}
      </div>
    </section>
  );
}

export function FeaturedPros() {
  const { data, error, isLoading, mutate } = useApi("/services", {
    limit: 3,
    sort: "-averageRating",
  });
  const services = asList(data?.data, ["services", "items", "results"])
    .filter(
      (service) =>
        service && typeof service === "object" && !Array.isArray(service),
    )
    .slice(0, 3);

  return (
    <section className="section-pad featured-section" id="featured">
      <div className="container-xl">
        <div className="section-heading">
          <div>
            <span className="eyebrow">LOCAL SERVICES</span>
            <h2>
              Find a pro for the <span>job.</span>
            </h2>
          </div>
          <Link className="text-link" to="/services">
            Browse all services{" "}
            <i className="bi bi-arrow-right" aria-hidden="true" />
          </Link>
        </div>
        {isLoading ? (
          <LoadingState label="Loading available services…" />
        ) : error ? (
          <ErrorState message={getApiError(error)} retry={mutate} />
        ) : services.length ? (
          <div className="row g-4">
            {services.map((service, index) => {
              const id = getId(service);
              const image = service.image || (Array.isArray(service.images)
                ? service.images[0]
                : null);
              const imageUrl = safeImageUrl(
                typeof image === "string" ? image : image?.url,
              );
              return (
                <article className="col-md-6 col-lg-4" key={id || index}>
                  <div className="pro-card">
                    <div
                      className={`pro-photo service-photo${imageUrl ? " has-image" : ""}`}
                    >
                      {imageUrl ? (
                        <img
                          src={imageUrl}
                          alt={`${service.title || service.name || "Home service"} provided by FixIt`}
                        />
                      ) : (
                        <i
                          className="bi bi-tools service-placeholder-icon"
                          aria-hidden="true"
                        />
                      )}
                      <span className="pro-tag">
                        {service.category?.name || "Home service"}
                      </span>
                    </div>
                    <div className="pro-info">
                      <div className="d-flex justify-content-between align-items-start">
                        <div>
                          <h3>
                            {service.title || service.name || "Home service"}
                          </h3>
                          <p>
                            {service.provider?.businessName ||
                              service.provider?.name ||
                              "Local professional"}
                          </p>
                        </div>
                        {service.averageRating != null && (
                          <span className="rating">
                            <i className="bi bi-star-fill" aria-hidden="true" />{" "}
                            {service.averageRating}
                          </span>
                        )}
                      </div>
                      <div className="pro-meta">
                        <span>
                          {money(
                            service.basePrice,
                            service.currency,
                          )}
                          {service.priceType
                            ? ` · ${humanize(service.priceType)}`
                            : ""}
                        </span>
                        <span>
                          {service.provider?.isAvailable === false
                            ? "Provider unavailable"
                            : service.provider?.isAvailable === true
                              ? "Available"
                              : "Availability not provided"}
                        </span>
                      </div>
                      <Link
                        className="btn btn-outline-dark-blue w-100"
                        to={`/services/${encodeURIComponent(id)}`}
                      >
                        View service{" "}
                        <i
                          className="bi bi-arrow-right ms-1"
                          aria-hidden="true"
                        />
                      </Link>
                    </div>
                  </div>
                </article>
              );
            })}
          </div>
        ) : (
          <EmptyState
            title="No featured services yet"
            body="Current public service listings will appear here when available."
          />
        )}
      </div>
    </section>
  );
}

export function HowItWorks() {
  const steps = [
    {
      icon: "bi-search",
      title: "Find a service",
      body: "Browse active listings and compare the details that matter for your job.",
    },
    {
      icon: "bi-calendar2-check",
      title: "Request a time",
      body: "Share your address and preferred schedule with the service provider.",
    },
    {
      icon: "bi-house-check",
      title: "Track the booking",
      body: "Follow the status from your customer dashboard as the request progresses.",
    },
  ];

  return (
    <section className="section-pad process-section" id="how-it-works">
      <div className="container-xl">
        <div className="center-heading">
          <span className="eyebrow">A CLEARER WAY TO BOOK</span>
          <h2>
            Getting it fixed feels <span>good.</span>
          </h2>
          <p>Browse, book, and follow progress from one place.</p>
        </div>
        <div className="row g-4 process-grid">
          {steps.map((step, index) => (
            <div className="col-md-4" key={step.title}>
              <div className="process-step">
                <span className="step-icon">
                  <i className={`bi ${step.icon}`} aria-hidden="true" />
                </span>
                <span className="step-number">0{index + 1}</span>
                <h3>{step.title}</h3>
                <p>{step.body}</p>
              </div>
            </div>
          ))}
        </div>
      </div>
    </section>
  );
}

export function WhyChoose() {
  const benefits = [
    [
      "bi-card-checklist",
      "Details before you request",
      "Review the service description, price type, provider information, and service area first.",
    ],
    [
      "bi-calendar-check",
      "A clear booking timeline",
      "Send a preferred date and time, then follow the booking status from your dashboard.",
    ],
    [
      "bi-person-lock",
      "Your own account view",
      "Customer, provider, and admin actions are separated and protected by role-aware routes.",
    ],
  ];
  return (
    <section className="section-pad why-section">
      <div className="container-xl">
        <div className="center-heading">
          <span className="eyebrow">DESIGNED AROUND THE JOB</span>
          <h2>
            Useful details. <span>Clear next steps.</span>
          </h2>
          <p>
            What you see is grounded in the service information and booking data
            returned by FixIt.
          </p>
        </div>
        <div className="why-grid">
          {benefits.map(([icon, title, body]) => (
            <article className="why-card" key={title}>
              <span className="category-icon">
                <i className={`bi ${icon}`} aria-hidden="true" />
              </span>
              <h3>{title}</h3>
              <p>{body}</p>
            </article>
          ))}
        </div>
      </div>
    </section>
  );
}

export function Roadside() {
  return (
    <section className="roadside-section" id="roadside">
      <div className="container-xl">
        <div className="roadside-panel">
          <div className="roadside-copy">
            <span className="eyebrow">ONE PLACE FOR YOUR HOME</span>
            <h2>
              Make the next repair <span>easier.</span>
            </h2>
            <p>
              Explore services currently listed by FixIt professionals and send
              a booking request when you find the right fit.
            </p>
            <Link className="btn btn-light" to="/services">
              Browse services{" "}
              <i className="bi bi-arrow-up-right ms-2" aria-hidden="true" />
            </Link>
            <div className="roadside-note">
              <i className="bi bi-info-circle" aria-hidden="true" />{" "}
              Availability and details come from each listing.
            </div>
          </div>
          <div className="roadside-image">
            <img
              src={servicePhoto}
              alt="Home-service professional inspecting a kitchen sink"
            />
          </div>
        </div>
      </div>
    </section>
  );
}

export function Reviews() {
  return (
    <section className="section-pad review-section">
      <div className="container-xl">
        <div className="section-heading">
          <div>
            <span className="eyebrow">CUSTOMER FEEDBACK</span>
            <h2>
              Reviews from real <span>bookings.</span>
            </h2>
          </div>
          <p className="review-note">
            Reviews are shown with the service details they belong to. Ratings
            and comments are supplied by the FixIt API.
          </p>
        </div>
        <div className="review-source">
          <span className="review-source-icon">
            <i className="bi bi-chat-square-text" aria-hidden="true" />
          </span>
          <div>
            <strong>See feedback before you book</strong>
            <p>
              Open any service to view customer reviews returned for that
              listing.
            </p>
          </div>
          <Link className="text-link" to="/services">
            Browse services{" "}
            <i className="bi bi-arrow-right" aria-hidden="true" />
          </Link>
        </div>
      </div>
    </section>
  );
}

export function CallToAction() {
  return (
    <section className="section-pad cta-section" id="join">
      <div className="container-xl">
        <div className="cta-panel">
          <div>
            <span className="eyebrow">YOUR NEXT FIX STARTS HERE</span>
            <h2>
              Life’s busy. Let’s make home <span>easier.</span>
            </h2>
            <p>Find a service that fits your needs.</p>
          </div>
          <Link className="btn btn-light btn-lg" to="/services">
            Find a pro{" "}
            <i className="bi bi-arrow-right ms-2" aria-hidden="true" />
          </Link>
        </div>
      </div>
    </section>
  );
}
