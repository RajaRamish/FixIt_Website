import { useEffect, useState } from "react";
import { AuthContext } from "./auth-context.js";
import useSWR, { mutate as mutateSWR } from "swr";
import {
  api,
  getAccessToken,
  getApiError,
  setAccessToken,
  unwrapResponse,
} from "../services/api.js";

async function fetchCurrentUser() {
  const response = await api.get("/auth/me");
  const payload = unwrapResponse(response);
  return payload?.user ?? payload;
}

function readToken(payload) {
  return (
    payload?.accessToken ??
    payload?.token ??
    payload?.user?.accessToken ??
    payload?.user?.token
  );
}

export function AuthProvider({ children }) {
  const [token, setToken] = useState(() => getAccessToken());
  const {
    data: user,
    error,
    isLoading,
    mutate,
  } = useSWR(token ? "/auth/me" : null, fetchCurrentUser, {
    shouldRetryOnError: false,
    revalidateOnFocus: false,
  });

  useEffect(() => {
    const clearExpiredSession = () => {
      setToken(null);
      mutateSWR("/auth/me", undefined, { revalidate: false });
    };
    window.addEventListener("fixit:unauthorized", clearExpiredSession);
    return () =>
      window.removeEventListener("fixit:unauthorized", clearExpiredSession);
  }, []);

  async function authenticate(endpoint, credentials) {
    try {
      const response = await api.post(endpoint, credentials);
      const payload = unwrapResponse(response);
      const nextToken = readToken(payload) ?? readToken(response.data);
      if (!nextToken)
        throw new Error("The server did not return an access token.");
      setAccessToken(nextToken);
      setToken(nextToken);
      const nextUser = payload?.user ?? (payload?.role ? payload : null);
      if (nextUser)
        await mutateSWR("/auth/me", nextUser, { revalidate: false });
      else await mutate();
      return nextUser;
    } catch (requestError) {
      throw new Error(
        requestError.message === "The server did not return an access token."
          ? requestError.message
          : getApiError(requestError),
      );
    }
  }

  async function login(credentials) {
    return authenticate("/auth/login", credentials);
  }

  async function register(details) {
    return authenticate("/auth/register", details);
  }

  async function changePassword(credentials) {
    try {
      const response = await api.put("/auth/change-password", credentials);
      const payload = unwrapResponse(response);
      const nextToken = readToken(payload) ?? readToken(response.data);
      if (!nextToken) throw new Error("The server did not return a renewed access token.");
      setAccessToken(nextToken);
      setToken(nextToken);
      await mutate();
      return payload;
    } catch (requestError) {
      throw new Error(
        requestError.message === "The server did not return a renewed access token."
          ? requestError.message
          : getApiError(requestError),
      );
    }
  }

  function logout() {
    setAccessToken(null);
    setToken(null);
    mutateSWR("/auth/me", undefined, { revalidate: false });
  }

  async function refreshUser() {
    return mutate();
  }

  const value = {
    user: user ?? null,
    token,
    loading: Boolean(token && isLoading),
    error: error ? getApiError(error) : "",
    login,
    register,
    changePassword,
    logout,
    refreshUser,
  };

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}
