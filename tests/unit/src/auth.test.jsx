// @vitest-environment jsdom
import { describe, it, expect, vi, afterEach } from "vitest";
import { renderHook, waitFor, render, screen, fireEvent, cleanup } from "@testing-library/react";
import { useAuth } from "../../../src/hooks/useAuth";
import AuthGate from "../../../src/components/AuthGate";

afterEach(() => { vi.unstubAllGlobals(); cleanup(); });

const respond = (status, body) => vi.fn(() => Promise.resolve({ ok: status < 300, status, json: async () => body }));

describe("useAuth", () => {
  it("is loading, then signed in with the /api/me user", async () => {
    vi.stubGlobal("fetch", respond(200, { email: "bob@x.test", displayName: null, role: "admin" }));
    const { result } = renderHook(() => useAuth());
    expect(result.current.status).toBe("loading");
    await waitFor(() => expect(result.current.status).toBe("signed-in"));
    expect(result.current.user).toEqual({ email: "bob@x.test", displayName: null, role: "admin" });
    expect(fetch).toHaveBeenCalledWith("/api/me", expect.anything());
  });

  it("is inactive with the reason on 403", async () => {
    vi.stubGlobal("fetch", respond(403, { error: "disabled" }));
    const { result } = renderHook(() => useAuth());
    await waitFor(() => expect(result.current.status).toBe("inactive"));
    expect(result.current.reason).toBe("disabled");
    expect(result.current.user).toBeNull();
  });

  it("defaults the 403 reason to not-invited when the body isn't JSON", async () => {
    vi.stubGlobal("fetch", vi.fn(() => Promise.resolve({ ok: false, status: 403, json: async () => { throw new Error("html"); } })));
    const { result } = renderHook(() => useAuth());
    await waitFor(() => expect(result.current.reason).toBe("not-invited"));
  });

  it("is signed out on 401", async () => {
    vi.stubGlobal("fetch", respond(401, {}));
    const { result } = renderHook(() => useAuth());
    await waitFor(() => expect(result.current.status).toBe("signed-out"));
  });

  it("is an error on a server failure or network error", async () => {
    vi.stubGlobal("fetch", respond(500, {}));
    let { result } = renderHook(() => useAuth());
    await waitFor(() => expect(result.current.status).toBe("error"));

    vi.stubGlobal("fetch", vi.fn(() => Promise.reject(new Error("offline"))));
    ({ result } = renderHook(() => useAuth()));
    await waitFor(() => expect(result.current.status).toBe("error"));
  });

  it("logs out through Cloudflare Access", async () => {
    vi.stubGlobal("fetch", respond(200, { email: "a@x.test" }));
    const assign = vi.fn();
    vi.stubGlobal("location", { ...window.location, assign });
    const { result } = renderHook(() => useAuth());
    result.current.logout();
    expect(assign).toHaveBeenCalledWith("/cdn-cgi/access/logout");
    result.current.login();
    expect(assign).toHaveBeenCalledWith("/");
  });
});

describe("AuthGate", () => {
  const noop = () => {};

  it("shows a spinner while loading", () => {
    render(<AuthGate status="loading" login={noop} logout={noop} />);
    expect(screen.getByRole("status", { name: "Loading" })).toBeTruthy();
  });

  it("tells a not-invited user to ask Bob, and offers another email", () => {
    const logout = vi.fn();
    render(<AuthGate status="inactive" reason="not-invited" login={noop} logout={logout} />);
    expect(screen.getByText("Your account isn’t active. Ask Bob for an invite.")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Sign in with a different email" }));
    expect(logout).toHaveBeenCalled();
  });

  it("explains a disabled account", () => {
    render(<AuthGate status="inactive" reason="disabled" login={noop} logout={noop} />);
    expect(screen.getByText("Access turned off")).toBeTruthy();
  });

  it("offers sign in when the session ended", () => {
    const login = vi.fn();
    render(<AuthGate status="signed-out" login={login} logout={noop} />);
    fireEvent.click(screen.getByRole("button", { name: "Sign in" }));
    expect(login).toHaveBeenCalled();
  });

  it("offers a retry when the server can't be reached", () => {
    render(<AuthGate status="error" login={noop} logout={noop} />);
    expect(screen.getByText("Can’t reach TLDR Reader")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Try again" })).toBeTruthy();
  });

  it("no longer offers Microsoft sign-in", () => {
    render(<AuthGate status="signed-out" login={noop} logout={noop} />);
    expect(screen.queryByText(/Microsoft/)).toBeNull();
  });
});
