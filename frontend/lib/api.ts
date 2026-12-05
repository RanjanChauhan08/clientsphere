"use client";

const API_BASE = process.env.NEXT_PUBLIC_API_BASE_URL || "http://localhost:4000/api/v1";

export function getToken(): string | null {
  if (typeof window === "undefined") return null;
  return window.localStorage.getItem("cs_access_token");
}

export function setToken(token: string | null) {
  if (typeof window === "undefined") return;
  if (token) window.localStorage.setItem("cs_access_token", token);
  else window.localStorage.removeItem("cs_access_token");
}

export class ApiError extends Error {
  status: number;
  code?: string;
  constructor(status: number, message: string, code?: string) {
    super(message);
    this.status = status;
    this.code = code;
  }
}

export async function apiFetch<T>(path: string, options: RequestInit = {}): Promise<T> {
  const token = getToken();
  const headers: Record<string, string> = { ...(options.headers as Record<string, string>) };
  if (!(options.body instanceof FormData)) headers["Content-Type"] = "application/json";
  if (token) headers["Authorization"] = `Bearer ${token}`;

  const res = await fetch(`${API_BASE}${path}`, { ...options, headers });
  if (res.status === 204) return undefined as T;
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new ApiError(res.status, data?.error?.message || res.statusText, data?.error?.code);
  }
  return data as T;
}

export const api = {
  login: (email: string, password: string) =>
    apiFetch<{ user: any; accessToken: string; refreshToken: string }>("/auth/login", {
      method: "POST",
      body: JSON.stringify({ email, password }),
    }),
  leads: {
    list: (params = "") => apiFetch<any>(`/leads${params}`),
    create: (body: any) => apiFetch<any>("/leads", { method: "POST", body: JSON.stringify(body) }),
    convert: (id: string) => apiFetch<any>(`/leads/${id}/convert`, { method: "POST" }),
    score: (id: string) => apiFetch<any>(`/leads/${id}/score`, { method: "POST" }),
  },
  contacts: {
    list: (params = "") => apiFetch<any>(`/contacts${params}`),
    create: (body: any) => apiFetch<any>("/contacts", { method: "POST", body: JSON.stringify(body) }),
  },
  companies: {
    list: (params = "") => apiFetch<any>(`/companies${params}`),
    create: (body: any) => apiFetch<any>("/companies", { method: "POST", body: JSON.stringify(body) }),
    get: (id: string) => apiFetch<any>(`/companies/${id}`),
  },
  pipelines: {
    list: () => apiFetch<any>("/pipelines"),
  },
  opportunities: {
    list: (params = "") => apiFetch<any>(`/opportunities${params}`),
    create: (body: any) => apiFetch<any>("/opportunities", { method: "POST", body: JSON.stringify(body) }),
    transition: (id: string, stageId: string) =>
      apiFetch<any>(`/opportunities/${id}/transition`, { method: "POST", body: JSON.stringify({ stageId }) }),
  },
  activities: {
    list: (params = "") => apiFetch<any>(`/activities${params}`),
    create: (body: any) => apiFetch<any>("/activities", { method: "POST", body: JSON.stringify(body) }),
    complete: (id: string) => apiFetch<any>(`/activities/${id}/complete`, { method: "POST" }),
  },
  imports: {
    uploadLeads: (file: File) => {
      const form = new FormData();
      form.append("file", file);
      return apiFetch<any>("/imports/leads", { method: "POST", body: form });
    },
    list: () => apiFetch<any>("/imports"),
  },
};

export function useRequireAuthRedirect(router: { push: (href: string) => void }) {
  if (typeof window !== "undefined" && !getToken()) {
    router.push("/login");
  }
}
