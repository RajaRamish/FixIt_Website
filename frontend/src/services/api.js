import axios from "axios";

const TOKEN_KEY = "fixit.access-token";
const API_CONFIGURATION_ERROR =
  "The FixIt API URL is not configured. Set VITE_API_BASE_URL for this deployment.";
const configuredBaseUrl = import.meta.env.VITE_API_BASE_URL?.trim();

export const api = axios.create({
  baseURL:
    configuredBaseUrl ||
    (import.meta.env.DEV ? "http://localhost:5000/api/v1" : undefined),
  headers: { Accept: "application/json" },
});

export function getAccessToken() {
  return window.sessionStorage.getItem(TOKEN_KEY);
}

export function setAccessToken(token) {
  if (token) window.sessionStorage.setItem(TOKEN_KEY, token);
  else window.sessionStorage.removeItem(TOKEN_KEY);
}

api.interceptors.request.use((config) => {
  if (!configuredBaseUrl && !import.meta.env.DEV)
    return Promise.reject(new Error(API_CONFIGURATION_ERROR));
  const token = getAccessToken();
  if (token) config.headers.Authorization = `Bearer ${token}`;
  return config;
});

api.interceptors.response.use(
  (response) => response,
  (error) => {
    const status = error.response?.status;
    const url = error.config?.url || "";
    if (status === 401 && !/^\/auth\/(login|register)/.test(url)) {
      setAccessToken(null);
      window.dispatchEvent(new Event("fixit:unauthorized"));
    }
    return Promise.reject(error);
  },
);

export function unwrapResponse(response) {
  const body = response?.data;
  return body?.data ?? body;
}

export function getApiError(error) {
  if (error?.message === API_CONFIGURATION_ERROR) return error.message;
  if (!error?.response)
    return "Unable to reach FixIt. Check your connection and try again.";
  const status = error.response.status;
  const body = error.response.data;
  const isSafeMessage = (message) =>
    typeof message === "string" &&
    message.length < 200 &&
    !/(?:\n\s*at\s|stack trace|traceback|\bError:\s)/i.test(message);
  const validation = Array.isArray(body?.errors)
    ? body.errors.map((item) => item.msg || item.message).filter(isSafeMessage)
    : [];
  if (validation.length) return validation.join(" ");
  if (isSafeMessage(body?.message)) return body.message;
  if (status === 401) return "Your session has expired. Please sign in again.";
  if (status === 403) return "You do not have permission to do that.";
  if (status === 404) return "That item could not be found.";
  if (status === 409)
    return "This conflicts with a recent change. Refresh and try again.";
  if (status >= 500)
    return "FixIt is having trouble right now. Please try again shortly.";
  return "Something went wrong. Please check your information and try again.";
}

export function normalizeResource(body) {
  return {
    data: body?.data ?? body,
    pagination: body?.pagination ?? null,
    message: body?.message ?? "",
  };
}
