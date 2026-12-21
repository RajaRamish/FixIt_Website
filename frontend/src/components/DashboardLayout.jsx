import { NavLink, Outlet } from "react-router-dom";
import { useAuth } from "../hooks/useAuth.js";
import Header from "./Header.jsx";
import Footer from "./Footer.jsx";

const navigation = {
  customer: [
    ["Overview", "dashboard", "bi-grid-1x2"],
    ["Services", "services", "bi-tools"],
    ["Bookings", "bookings", "bi-calendar2-check"],
    ["Profile", "profile", "bi-person"],
    ["Reviews", "reviews", "bi-star"],
    ["AI Assistant", "assistant", "bi-chat-square-text"],
    ["Notifications", "notifications", "bi-bell"],
    ["Settings", "settings", "bi-gear"],
  ],
  provider: [
    ["Overview", "dashboard", "bi-grid-1x2"],
    ["My services", "services", "bi-tools"],
    ["Bookings", "bookings", "bi-calendar2-check"],
    ["Reviews", "reviews", "bi-star"],
    ["Profile", "profile", "bi-person-badge"],
    ["Notifications", "notifications", "bi-bell"],
    ["Settings", "settings", "bi-gear"],
  ],
  admin: [
    ["Overview", "dashboard", "bi-grid-1x2"],
    ["Categories", "categories", "bi-collection"],
    ["Providers", "providers", "bi-person-workspace"],
    ["Services", "services", "bi-tools"],
    ["Bookings", "bookings", "bi-calendar2-check"],
    ["Reviews", "reviews", "bi-star"],
    ["Notifications", "notifications", "bi-bell"],
    ["Settings", "settings", "bi-gear"],
  ],
};

export default function DashboardLayout() {
  const { user } = useAuth();
  const role = user?.role || "customer";
  const links = navigation[role] || navigation.customer;
  const displayName =
    user?.name || user?.businessName || user?.email || "FixIt user";

  return (
    <>
      <Header />
      <div className="dashboard-shell container-xl">
        <aside className="dashboard-sidebar">
          <div className="sidebar-user">
            <span className="provider-avatar">
              {user?.profileImage
                ? <img src={user.profileImage} alt="" className="w-100 h-100 rounded-circle" style={{ objectFit: "cover" }} />
                : <i className="bi bi-person" aria-hidden="true" />}
            </span>
            <div>
              <strong>{displayName}</strong>
              <small>
                {role === "provider" ? "Service professional" : role}
              </small>
            </div>
          </div>
          <nav
            aria-label={`${role} dashboard navigation`}
            className="dashboard-nav"
          >
            {links.map(([label, path, icon]) => (
              <NavLink
                end={path === "dashboard"}
                className={({ isActive }) =>
                  `dashboard-nav-link${isActive ? " active" : ""}`
                }
                to={`/${role}/${path}`}
                key={path}
              >
                <i className={`bi ${icon}`} aria-hidden="true" />
                <span>{label}</span>
              </NavLink>
            ))}
          </nav>
          <div className="sidebar-help">
            <i className="bi bi-shield-check" aria-hidden="true" />
            <span>Account and booking actions are verified by FixIt.</span>
          </div>
        </aside>
        <main className="dashboard-content">
          <Outlet />
        </main>
      </div>
      <Footer />
    </>
  );
}
