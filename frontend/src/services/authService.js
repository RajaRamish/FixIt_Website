import { api, unwrapResponse } from "./api.js";

export async function getCurrentUser() {
  const response = await api.get("/auth/me");
  const payload = unwrapResponse(response);
  return payload?.user ?? payload;
}

export async function updateCurrentUser(values) {
  const response = await api.put("/auth/me", values);
  const payload = unwrapResponse(response);
  return payload?.user ?? payload;
}

export async function changePassword(values) {
  const response = await api.put("/auth/change-password", values);
  return unwrapResponse(response);
}
