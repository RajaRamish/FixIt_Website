import { useState } from "react";
import { Link, useLocation } from "react-router-dom";
import { useAuth } from "../hooks/useAuth.js";
import NotificationBell from "./NotificationBell.jsx";
import { useTheme } from "../context/useTheme.js";

export default function Header() {
  const [menuOpen, setMenuOpen] = useState(false);
  const { user, logout } = useAuth();
  const { theme, setTheme } = useTheme();
  const location = useLocation();
  const home = location.pathname === "/";

  return (
    <header className="site-header">
      <nav
        className="navbar navbar-expand-lg container-xl"
        aria-label="Main navigation"
      >
        <Link
          className="navbar-brand brand-mark"
          to="/"
          aria-label="FixIt home"
          onClick={() => setMenuOpen(false)}
        >
          <span className="brand-icon">
            <i className="bi bi-tools" aria-hidden="true" />
          </span>
          Fix<span>It</span>
        </Link>
        <button
          className="navbar-toggler"
          type="button"
          aria-label="Toggle navigation"
          aria-expanded={menuOpen}
          onClick={() => setMenuOpen(!menuOpen)}
        >
          <i
            className={`bi ${menuOpen ? "bi-x-lg" : "bi-list"}`}
            aria-hidden="true"
          />
        </button>
        <div className={`collapse navbar-collapse ${menuOpen ? "show" : ""}`}>
          <ul className="navbar-nav mx-auto gap-lg-4">
            <li className="nav-item">
              <Link
                className="nav-link"
                to="/services"
                onClick={() => setMenuOpen(false)}
              >
                Services
              </Link>
            </li>
            <li className="nav-item">
              <Link
                className="nav-link"
                to={home ? "#how-it-works" : "/#how-it-works"}
                onClick={() => setMenuOpen(false)}
              >
                How it works
              </Link>
            </li>
            <li className="nav-item">
              <Link
                className="nav-link"
                to={home ? "#roadside" : "/#roadside"}
                onClick={() => setMenuOpen(false)}
              >
                Roadside help
              </Link>
            </li>
          </ul>
          <div className="nav-actions d-flex align-items-center gap-3">
            <label className="theme-picker">
              <span className="sr-only">Color theme</span>
              <i className="bi bi-circle-half" aria-hidden="true" />
              <select
                aria-label="Color theme"
                value={theme}
                onChange={(event) => setTheme(event.target.value)}
              >
                <option value="system">System</option>
                <option value="light">Light</option>
                <option value="dark">Dark</option>
              </select>
            </label>
            {user ? (
              <>
                <NotificationBell role={user.role} />
                <Link className="nav-login" to={`/${user.role}/dashboard`}>
                  Dashboard
                </Link>
                <button
                  className="nav-login nav-logout"
                  type="button"
                  onClick={logout}
                >
                  Sign out
                </button>
              </>
            ) : (
              <>
                <Link className="nav-login" to="/login">
                  Log in
                </Link>
                <Link className="btn btn-dark-blue btn-sm" to="/register">
                  Join FixIt{" "}
                  <i className="bi bi-arrow-up-right ms-1" aria-hidden="true" />
                </Link>
              </>
            )}
          </div>
        </div>
      </nav>
    </header>
  );
}
