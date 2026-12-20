import { api, normalizeResource } from "./api.js";

export async function requestResource(method, path, data, config = {}) {
  const response = await api.request({ method, url: path, data, ...config });
  return normalizeResource(response.data);
}

export function resourcePath(path, id) {
  return `${path.replace(/\/$/, "")}/${encodeURIComponent(id)}`;
}
