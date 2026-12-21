import { Link, Navigate, Route, Routes } from "react-router-dom";
import { AuthProvider } from "./context/AuthContext.jsx";
import { ProtectedRoute } from "./components/ProtectedRoute.jsx";
import DashboardLayout from "./components/DashboardLayout.jsx";
import PublicLayout from "./components/PublicLayout.jsx";
import HomePage from "./pages/HomePage.jsx";
import AIAssistantPage from "./pages/AIAssistantPage.jsx";
import { LoginPage, RegisterPage } from "./pages/AuthPages.jsx";
import {
  BookingCreatePage,
  CategoriesPage,
  CategoryDetailsPage,
  ServiceDetailsPage,
  ServicesPage,
} from "./pages/PublicPages.jsx";
import {
  AdminRecordDetailPage,
  BookingDetailPage,
  CustomerReviewsPage,
  DashboardOverview,
  NotificationsPage,
  ProfilePage,
  ProviderReviewsPage,
  ProviderServiceFormPage,
  RecordsPage,
  SettingsPage,
} from "./pages/DashboardPages.jsx";
import "./App.css";

function dashboardRoutes(role) {
  const prefix = `/${role}`;
  const profile = role === "provider" ? <ProfilePage provider /> : <ProfilePage />;
  return (
    <Route element={<ProtectedRoute roles={[role]} />}>
      <Route path={prefix} element={<DashboardLayout />}>
        <Route index element={<Navigate to="dashboard" replace />} />
        <Route path="dashboard" element={<DashboardOverview />} />
        <Route path="profile" element={profile} />
        <Route path="settings" element={<SettingsPage />} />
        <Route path="notifications" element={<NotificationsPage />} />
        {role === "customer" && <Route path="services" element={<ServicesPage embedded />} />}
        {role === "customer" && <Route path="assistant" element={<AIAssistantPage />} />}
        <Route path="bookings" element={<RecordsPage path={`${prefix}/bookings`} />} />
        <Route path="bookings/:id" element={<BookingDetailPage />} />
        <Route
          path="reviews"
          element={
            role === "customer" ? <CustomerReviewsPage /> :
              role === "provider" ? <ProviderReviewsPage /> :
                <RecordsPage path={`${prefix}/reviews`} />
          }
        />
        {role === "provider" && (
          <>
            <Route path="services" element={<RecordsPage path="/provider/services" />} />
            <Route path="services/new" element={<ProviderServiceFormPage />} />
            <Route path="services/:id/edit" element={<ProviderServiceFormPage />} />
          </>
        )}
        {role === "admin" && (
          <>
            <Route path="categories" element={<RecordsPage path="/admin/categories" />} />
            <Route path="categories/new" element={<RecordsPage path="/admin/categories" createOpen />} />
            <Route path="categories/:id" element={<AdminRecordDetailPage />} />
            <Route path="providers" element={<RecordsPage path="/admin/providers" />} />
            <Route path="providers/:id" element={<AdminRecordDetailPage />} />
            <Route path="services" element={<RecordsPage path="/admin/services" />} />
            <Route path="services/:id" element={<AdminRecordDetailPage />} />
          </>
        )}
      </Route>
    </Route>
  );
}

export default function App() {
  return (
    <AuthProvider>
      <Routes>
        <Route path="/" element={<HomePage />} />
        <Route element={<PublicLayout />}>
          <Route path="/categories" element={<CategoriesPage />} />
          <Route path="/categories/:id" element={<CategoryDetailsPage />} />
          <Route path="/services" element={<ServicesPage />} />
          <Route path="/services/:id" element={<ServiceDetailsPage />} />
          <Route element={<ProtectedRoute roles={["customer"]} />}>
            <Route path="/bookings/new" element={<BookingCreatePage />} />
          </Route>
          <Route path="/login" element={<LoginPage />} />
          <Route path="/register" element={<RegisterPage />} />
        </Route>
        {dashboardRoutes("customer")}
        {dashboardRoutes("provider")}
        {dashboardRoutes("admin")}
        <Route
          path="*"
          element={
            <main className="page-wrap container-xl">
              <h1>Page not found</h1>
              <p>This FixIt page does not exist.</p>
              <Link className="btn btn-primary-blue" to="/">
                Return home
              </Link>
            </main>
          }
        />
      </Routes>
    </AuthProvider>
  );
}
