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

export function setAuthTokenGetter(getter) {
  getAuthToken = getter;
}

export async function sessionToken() {
  return getAuthToken?.();
}

axiosInstance.interceptors.request.use(async (config) => {
  const token = await sessionToken();
  if (token) {
    config.headers = config.headers ?? {};
    config.headers.Authorization = `Bearer ${token}`;
  }
  return config;
});
