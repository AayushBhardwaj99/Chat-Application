import axios from "axios";

// Render API origin. Vercel can override this with VITE_API_URL for another
// backend URL without changing the source.
export const API_URL =
  import.meta.env.MODE === "development"
    ? (import.meta.env.VITE_API_URL || "http://localhost:3002").replace(/\/$/, "")
    : (import.meta.env.VITE_API_URL || "https://chat-application-a2vl.onrender.com").replace(/\/$/, "");

export const axiosInstance = axios.create({
  baseURL: `${API_URL}/api`,
  withCredentials: true,
  timeout: 15000,
});

let getAuthToken = null;
let session = new AbortController();
let recover;
const retryAt = new Map();

export function setAuthTokenGetter(getter, onUnauthorized) {
  session.abort();
  retryAt.clear();
  session = new AbortController();
  getAuthToken = getter;
  recover = onUnauthorized;
}

export async function sessionToken() {
  return getAuthToken?.();
}

axiosInstance.interceptors.request.use(async (config) => {
  config.signal = session.signal;
  const remaining = retryAt.get(config.method + config.url) - Date.now();
  if (remaining > 0) {
    throw new axios.AxiosError("Rate limited", "ERR_BAD_REQUEST", config, null, {
      status: 429, headers: { "retry-after": String(Math.ceil(remaining / 1000)) },
    });
  }
  const token = await sessionToken();
  if (token) {
    config.headers = config.headers ?? {};
    config.headers.Authorization = `Bearer ${token}`;
  }
  return config;
});

axiosInstance.interceptors.response.use(undefined, error => {
  if (error.response?.status === 429 && !error.config.signal?.aborted) {
    const retry = error.response.headers?.["retry-after"];
    const until = /^\d+$/.test(retry) ? Date.now() + Number(retry) * 1000 : Date.parse(retry);
    if (until > Date.now()) retryAt.set(error.config.method + error.config.url, until);
  }
  if (error.response?.status === 401 && !error.config.signal?.aborted && error.config.url !== "/auth/check") {
    recover?.();
  }
  return Promise.reject(error);
});
