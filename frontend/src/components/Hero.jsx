import { useState } from "react";
import heroImage from "../assets/fixit-hero.webp";

const suggestions = ["Plumber", "Electrician", "Handyman"];

export default function Hero({ onSearch }) {
  const [service, setService] = useState("");
  const [notice, setNotice] = useState("");

  function handleSearch(event) {
    event.preventDefault();
    const query = service.trim();
    if (!query) {
      setNotice("Enter a service to start your search.");
      return;
    }
    onSearch(query);
    setNotice(`Searching current FixIt listings for ${query.toLowerCase()}.`);
  }

  return (
    <section className="hero-section" id="top">
      <div className="container-xl hero-layout">
        <div className="hero-copy">
          <div className="trust-pill">
            <i className="bi bi-patch-check-fill" aria-hidden="true" /> LOCAL
            SERVICES. CLEAR NEXT STEPS.
          </div>
          <h1>
            Home’s better
            <br />
            when it’s <span>handled.</span>
          </h1>
          <p className="hero-lead">
            From the leaky faucet to the big to-do list, find a trusted local
            pro who gets it done right.
          </p>
          <form className="service-search" onSubmit={handleSearch}>
            <label className="visually-hidden" htmlFor="service-query">
              What service do you need?
            </label>
            <i className="bi bi-search search-icon" aria-hidden="true" />
            <input
              id="service-query"
              value={service}
              onChange={(event) => {
                setService(event.target.value);
                setNotice("");
              }}
              placeholder="What do you need help with?"
            />
            <button className="btn btn-primary-blue" type="submit">
              Find a pro{" "}
              <i className="bi bi-arrow-right ms-2" aria-hidden="true" />
            </button>
          </form>
          <div aria-live="polite" className="search-notice">
            {notice}
          </div>
          <div className="quick-search">
            <span>Popular:</span>
            {suggestions.map((item) => (
              <button
                type="button"
                key={item}
                onClick={() => {
                  setService(item);
                  setNotice("");
                }}
              >
                {item}
              </button>
            ))}
          </div>
          <div className="hero-proof">
            <span className="hero-proof-icon">
              <i className="bi bi-shield-check" aria-hidden="true" />
            </span>
            <div>
              <strong>Browse current FixIt listings</strong>
              <small>
                Details and availability are provided by each professional.
              </small>
            </div>
          </div>
        </div>
        <div className="hero-visual">
          <img
            src={heroImage}
            alt="Home-service professional preparing tools for a repair"
          />
          <div className="hero-photo-label">
            <span className="label-check">
              <i className="bi bi-check-lg" aria-hidden="true" />
            </span>
            <span>
              <strong>Find a pro for the next fix.</strong>
              <small>Details come from current FixIt listings.</small>
            </span>
          </div>
          <div className="hero-spark" aria-hidden="true">
            <i className="bi bi-stars" />
          </div>
        </div>
      </div>
    </section>
  );
}
