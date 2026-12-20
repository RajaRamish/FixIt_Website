import { Link } from "react-router-dom";

export default function Footer() {
  return (
    <footer className="site-footer" id="footer">
      <div className="container-xl">
        <div className="footer-main row g-5">
          <div className="col-lg-4">
            <Link
              className="navbar-brand brand-mark footer-brand"
              to="/"
              aria-label="FixIt home"
            >
              <span className="brand-icon">
                <i className="bi bi-tools" aria-hidden="true" />
              </span>
              Fix<span>It</span>
            </Link>
            <p className="footer-intro">
              Find trusted professionals, request home services, and keep track
              of each booking.
            </p>
          </div>
          <div className="col-6 col-lg-3 offset-lg-1">
            <h2>Explore</h2>
            <ul>
              <li>
                <Link to="/categories">Service categories</Link>
              </li>
              <li>
                <Link to="/services">Browse services</Link>
              </li>
              <li>
                <Link to="/#how-it-works">How it works</Link>
              </li>
            </ul>
          </div>
          <div className="col-6 col-lg-3">
            <h2>Your FixIt account</h2>
            <ul>
              <li>
                <Link to="/login">Sign in</Link>
              </li>
              <li>
                <Link to="/register">Create an account</Link>
              </li>
              <li>
                <Link to="/register">Join as a professional</Link>
              </li>
            </ul>
          </div>
        </div>
        <div className="footer-bottom">
          <span>© FixIt</span>
          <div>
            <span>
              Service availability and listing details are provided by the FixIt
              API.
            </span>
          </div>
        </div>
      </div>
    </footer>
  );
}
