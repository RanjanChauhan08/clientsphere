// Assessment 01 evidence: the API client surfaces backend validation errors
// safely to the UI rather than swallowing them or leaking internals.
import { describe, test, expect, beforeEach, vi } from "vitest";
import { apiFetch, ApiError, setToken } from "@/lib/api";

beforeEach(() => {
  setToken(null);
  // @ts-expect-error - test override
  global.fetch = vi.fn();
});

describe("apiFetch", () => {
  test("throws an ApiError with the backend's safe message on a 4xx response", async () => {
    (global.fetch as any).mockResolvedValue({
      ok: false,
      status: 409,
      json: async () => ({ error: { code: "duplicate_lead", message: "A lead with this email already exists" } }),
    });
    await expect(apiFetch("/leads", { method: "POST", body: "{}" })).rejects.toMatchObject({
      status: 409,
      code: "duplicate_lead",
      message: "A lead with this email already exists",
    });
  });

  test("attaches the bearer token from storage when present", async () => {
    setToken("test-token-123");
    (global.fetch as any).mockResolvedValue({ ok: true, status: 200, json: async () => ({ data: [] }) });
    await apiFetch("/leads");
    const [, options] = (global.fetch as any).mock.calls[0];
    expect(options.headers.Authorization).toBe("Bearer test-token-123");
  });

  test("does not attach Content-Type for FormData uploads (lets the browser set the multipart boundary)", async () => {
    (global.fetch as any).mockResolvedValue({ ok: true, status: 201, json: async () => ({}) });
    const form = new FormData();
    await apiFetch("/imports/leads", { method: "POST", body: form });
    const [, options] = (global.fetch as any).mock.calls[0];
    expect(options.headers["Content-Type"]).toBeUndefined();
  });
});
