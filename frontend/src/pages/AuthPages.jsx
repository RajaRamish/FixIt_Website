import { useEffect, useState } from "react";
import { Link, useLocation, useNavigate } from "react-router-dom";
import { useAuth } from "../hooks/useAuth.js";
import { Field } from "../components/Feedback.jsx";

function getLoginDestination(from, role) {
  const pathname = from?.pathname;
  if (
    typeof pathname === "string" &&
    pathname.startsWith("/") &&
    !pathname.startsWith("//") &&
    !pathname.includes("\\")
  ) {
    return `${pathname}${from.search || ""}${from.hash || ""}`;
  }
  return `/${role}/dashboard`;
}

function AuthCard({ title, intro, children, footer }) {
  return (
    <main className="auth-page">
      <section className="auth-card">
        <span className="auth-mark">
          <i className="bi bi-tools" aria-hidden="true" />
        </span>
        <span className="eyebrow">FIXIT ACCOUNT</span>
        <h1>{title}</h1>
        <p className="auth-intro">{intro}</p>
        {children}
        <div className="auth-footer">{footer}</div>
      </section>
      <aside className="auth-aside">
        <span className="eyebrow">GOOD HELP, RIGHT AROUND THE CORNER</span>
        <h2>Get back to the things you love.</h2>
        <p>
          Find local professionals and keep every service request organized in
          one place.
        </p>
        <Link to="/services" className="text-link">
          Browse services <i className="bi bi-arrow-right" aria-hidden="true" />
        </Link>
      </aside>
    </main>
  );
}

export function LoginPage() {
  const { login, user } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const [form, setForm] = useState({ email: "", password: "" });
  const [error, setError] = useState("");
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    if (user)
      navigate(getLoginDestination(location.state?.from, user.role), {
        replace: true,
      });
  }, [user, navigate, location.state]);

  async function submit(event) {
    event.preventDefault();
    setError("");
    setSubmitting(true);
    try {
      const authenticatedUser = await login(form);
      if (authenticatedUser)
        navigate(
          getLoginDestination(location.state?.from, authenticatedUser.role),
          { replace: true },
        );
    } catch (requestError) {
      setError(requestError.message);
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <AuthCard
      title="Welcome back"
      intro="Sign in to continue to your FixIt account."
      footer={
        <>
          New to FixIt? <Link to="/register">Create an account</Link>
        </>
      }
    >
      <form className="auth-form" onSubmit={submit}>
        <Field
          label="Email address"
          id="email"
          type="email"
          autoComplete="email"
          required
          value={form.email}
          onChange={(event) => setForm({ ...form, email: event.target.value })}
        />
        <Field
          label="Password"
          id="password"
          type="password"
          autoComplete="current-password"
          required
          value={form.password}
          onChange={(event) =>
            setForm({ ...form, password: event.target.value })
          }
        />
        {error && (
          <p className="form-error" role="alert">
            {error}
          </p>
        )}
        <button
          type="submit"
          className="btn btn-primary-blue w-100"
          disabled={submitting}
        >
          {submitting ? "Signing in…" : "Sign in"}
        </button>
      </form>
    </AuthCard>
  );
}

export function RegisterPage() {
  const { register, user } = useAuth();
  const navigate = useNavigate();
  const [form, setForm] = useState({
    name: "",
    email: "",
    password: "",
    role: "customer",
    phone: "",
  });
  const [error, setError] = useState("");
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    if (user) navigate(`/${user.role}/dashboard`, { replace: true });
  }, [user, navigate]);

  async function submit(event) {
    event.preventDefault();
    setError("");
    if (form.password.length < 8) {
      setError("Use a password with at least 8 characters.");
      return;
    }
    setSubmitting(true);
    const details = {
      name: form.name.trim(),
      email: form.email.trim(),
      password: form.password,
      role: form.role,
    };
    if (form.role === "provider") details.phone = form.phone.trim();
    try {
      const newUser = await register(details);
      if (newUser) navigate(`/${newUser.role}/dashboard`, { replace: true });
    } catch (requestError) {
      setError(requestError.message);
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <AuthCard
      title="Create your account"
      intro="Join FixIt as a customer or a home-service professional."
      footer={
        <>
          Already have an account? <Link to="/login">Sign in</Link>
        </>
      }
    >
      <form className="auth-form" onSubmit={submit}>
        <Field
          label="Full name"
          id="name"
          autoComplete="name"
          required
          maxLength="100"
          value={form.name}
          onChange={(event) => setForm({ ...form, name: event.target.value })}
        />
        <Field
          label="Email address"
          id="email"
          type="email"
          autoComplete="email"
          required
          value={form.email}
          onChange={(event) => setForm({ ...form, email: event.target.value })}
        />
        <Field
          label="Account type"
          id="role"
          as="select"
          value={form.role}
          onChange={(event) => setForm({ ...form, role: event.target.value })}
        >
          <option value="customer">Customer</option>
          <option value="provider">Service professional</option>
        </Field>
        {form.role === "provider" && (
          <Field
            label="Phone number"
            id="phone"
            type="tel"
            autoComplete="tel"
            required
            value={form.phone}
            onChange={(event) =>
              setForm({ ...form, phone: event.target.value })
            }
          />
        )}
        <Field
          label="Password"
          id="password"
          type="password"
          autoComplete="new-password"
          minLength="8"
          required
          value={form.password}
          onChange={(event) =>
            setForm({ ...form, password: event.target.value })
          }
        />
        {error && (
          <p className="form-error" role="alert">
            {error}
          </p>
        )}
        <button
          type="submit"
          className="btn btn-primary-blue w-100"
          disabled={submitting}
        >
          {submitting ? "Creating account…" : "Create account"}
        </button>
        <small className="form-note">
          Admin access is managed separately and cannot be self-registered.
        </small>
      </form>
    </AuthCard>
  );
}
