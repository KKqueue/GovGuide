import { describe, it, expect, vi, beforeEach } from "vitest";
import { fetchServices, fetchService, registerUser, passwordHeader, createSession, endSession, fetchMyTasks } from "./services";

const mockFetch = vi.fn();
global.fetch = mockFetch;

beforeEach(() => {
  mockFetch.mockReset();
});

describe("fetchServices", () => {
  it("returns service data on success", async () => {
    const data = [{ serviceCode: "PAN" }];
    mockFetch.mockResolvedValue({
      ok: true,
      json: () => Promise.resolve({ data }),
    });
    const result = await fetchServices();
    expect(result).toEqual(data);
    expect(mockFetch).toHaveBeenCalledWith("/api/v1/services");
  });

  it("throws on non-ok response", async () => {
    mockFetch.mockResolvedValue({ ok: false, status: 500 });
    await expect(fetchServices()).rejects.toThrow("Failed to load services: 500");
  });
});

describe("fetchService", () => {
  it("fetches a single service", async () => {
    const data = { serviceCode: "PAN", name: "PAN Card" };
    mockFetch.mockResolvedValue({
      ok: true,
      json: () => Promise.resolve({ data }),
    });
    const result = await fetchService("PAN");
    expect(result).toEqual(data);
    expect(mockFetch).toHaveBeenCalledWith("/api/v1/services/PAN");
  });
});

describe("registerUser", () => {
  it("sends registration request", async () => {
    mockFetch.mockResolvedValue({
      ok: true,
      json: () => Promise.resolve({ registered: true }),
    });
    const result = await registerUser("testuser", "pass1234");
    expect(result).toEqual({ registered: true });
    expect(mockFetch).toHaveBeenCalledWith(
      "/api/v1/auth/register",
      expect.objectContaining({
        method: "POST",
        headers: { "Content-Type": "application/json" },
      })
    );
  });

  it("throws with server message on failure", async () => {
    mockFetch.mockResolvedValue({
      ok: false,
      status: 409,
      text: () => Promise.resolve(JSON.stringify({ message: "Username already taken" })),
    });
    await expect(registerUser("taken", "pass1234")).rejects.toThrow("Username already taken");
  });
});

describe("fetchMyTasks", () => {
  it("asks the server for this person's checklists for one service", async () => {
    const data = [{ taskId: "t1", serviceCode: "PAN" }];
    mockFetch.mockResolvedValue({ ok: true, json: () => Promise.resolve({ data }) });
    const result = await fetchMyTasks("Basic abc", "PAN");
    expect(result).toEqual(data);
    expect(mockFetch).toHaveBeenCalledWith("/api/v1/tasks?serviceCode=PAN", { headers: { Authorization: "Basic abc" } });
  });

  it("throws when the server cannot answer, so a failed read is never taken for 'no checklist'", async () => {
    mockFetch.mockResolvedValue({ ok: false, status: 503 });
    await expect(fetchMyTasks("Basic abc", "PAN")).rejects.toThrow("Failed to load checklists: 503");
  });
});

describe("passwordHeader", () => {
  it("builds a Basic header with the username in lower case", () => {
    expect(passwordHeader("User", "pass")).toBe("Basic " + btoa("user:pass"));
  });

  it("accepts a Hindi password instead of throwing", () => {
    const header = passwordHeader("asha", "पासवर्ड12");
    const bytes = Uint8Array.from(atob(header.slice(6)), (c) => c.charCodeAt(0));
    expect(new TextDecoder().decode(bytes)).toBe("asha:पासवर्ड12");
  });
});

describe("createSession", () => {
  it("trades the password header for a Bearer token and admin flag", async () => {
    mockFetch.mockResolvedValue({ ok: true, status: 201, json: () => Promise.resolve({ token: "tok123", admin: true }) });
    const result = await createSession("Basic abc");
    expect(result).toEqual({ header: "Bearer tok123", admin: true });
    expect(mockFetch).toHaveBeenCalledWith("/api/v1/auth/session", { method: "POST", headers: { Authorization: "Basic abc" } });
  });

  it("treats a missing admin flag as not admin", async () => {
    mockFetch.mockResolvedValue({ ok: true, status: 201, json: () => Promise.resolve({ token: "tok123" }) });
    expect((await createSession("Basic abc")).admin).toBe(false);
  });

  it("returns null for a wrong password", async () => {
    mockFetch.mockResolvedValue({ ok: false, status: 401 });
    expect(await createSession("Basic abc")).toBeNull();
  });

  it("explains a temporary block instead of saying the password is wrong", async () => {
    mockFetch.mockResolvedValue({ ok: false, status: 429 });
    await expect(createSession("Basic abc")).rejects.toThrow("Too many attempts");
  });

  it("says the server failed rather than blaming the password", async () => {
    mockFetch.mockResolvedValue({ ok: false, status: 503 });
    await expect(createSession("Basic abc")).rejects.toThrow("Sign-in failed (503)");
  });
});

describe("endSession", () => {
  it("asks the server to end the session", async () => {
    mockFetch.mockResolvedValue({ ok: true, status: 204 });
    await endSession("Bearer tok123");
    expect(mockFetch).toHaveBeenCalledWith("/api/v1/auth/session", { method: "DELETE", headers: { Authorization: "Bearer tok123" } });
  });

  it("never throws, so signing out works offline", async () => {
    mockFetch.mockRejectedValue(new Error("offline"));
    await expect(endSession("Bearer tok123")).resolves.toBeUndefined();
  });
});
