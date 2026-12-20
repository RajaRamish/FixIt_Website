import useSWR from "swr";
import { api, normalizeResource } from "../services/api.js";

export function useApi(path, params = undefined, options = {}) {
  return useSWR(
    path ? [path, params] : null,
    async ([url, query]) => {
      const response = await api.get(url, { params: query });
      return normalizeResource(response.data);
    },
    { revalidateOnFocus: false, ...options },
  );
}
