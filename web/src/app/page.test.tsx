import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import Home from "./page";

const { replace, refresh, signInWithPassword, resetPasswordForEmail, from } = vi.hoisted(() => ({
  replace: vi.fn(),
  refresh: vi.fn(),
  signInWithPassword: vi.fn(),
  resetPasswordForEmail: vi.fn(),
  from: vi.fn(),
}));

vi.mock("next/navigation", () => ({ useRouter: () => ({ replace, refresh }) }));
vi.mock("@/lib/supabase/browser", () => ({
  createClient: () => ({ auth: { signInWithPassword, resetPasswordForEmail, signOut: vi.fn() }, from }),
}));

afterEach(() => {
  cleanup();
  replace.mockReset();
  refresh.mockReset();
  signInWithPassword.mockReset();
  resetPasswordForEmail.mockReset();
  from.mockReset();
});

describe("hospital account access page", () => {
  it("switches between night and normal color modes", () => {
    render(<Home />);
    const app = screen.getByRole("main");
    expect(app.getAttribute("data-theme")).toBe("night");
    fireEvent.click(screen.getByRole("button", { name: "Normal mode" }));
    expect(app.getAttribute("data-theme")).toBe("normal");
    fireEvent.click(screen.getByRole("button", { name: "Night mode" }));
    expect(app.getAttribute("data-theme")).toBe("night");
  });

  it("offers username or email login without a public invitation or registration flow", () => {
    render(<Home />);
    expect(screen.getByRole("heading", { level: 2, name: "Welcome back." })).toBeDefined();
    expect(screen.getByLabelText("Username or email")).toBeDefined();
    expect(screen.getByLabelText("Password")).toBeDefined();
    expect(screen.queryByRole("button", { name: "Account invite" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Create owner account" })).toBeNull();
  });

  it("lets staff reveal and hide their password", () => {
    render(<Home />);
    const password = screen.getByLabelText("Password") as HTMLInputElement;
    expect(password.type).toBe("password");
    fireEvent.click(screen.getByRole("button", { name: "Show password" }));
    expect(password.type).toBe("text");
    fireEvent.click(screen.getByRole("button", { name: "Hide password" }));
    expect(password.type).toBe("password");
  });

  it("converts a username to the internal Supabase identity for sign-in", async () => {
    signInWithPassword.mockResolvedValue({ error: { message: "Invalid login credentials" } });
    render(<Home />);
    fireEvent.change(screen.getByLabelText("Username or email"), { target: { value: "Reception01" } });
    fireEvent.change(screen.getByLabelText("Password"), { target: { value: "example-password" } });
    fireEvent.submit(screen.getByRole("button", { name: "Sign in to your workspace" }).closest("form")!);
    await waitFor(() => expect(signInWithPassword).toHaveBeenCalledWith({
      email: "reception01@staff.achadmin.invalid",
      password: "example-password",
    }));
    expect((await screen.findByRole("status")).textContent).toContain("Invalid login credentials");
  });

  it("preserves owner email sign-in and opens the overview", async () => {
    signInWithPassword.mockResolvedValue({ data: { user: { id: "owner-id" } }, error: null });
    from.mockReturnValue({ select: () => ({ eq: () => ({ maybeSingle: async () => ({ data: { role: "owner", is_active: true, web_access_enabled: true }, error: null }) }) }) });
    render(<Home />);
    fireEvent.change(screen.getByLabelText("Username or email"), { target: { value: "owner@hospital.test" } });
    fireEvent.change(screen.getByLabelText("Password"), { target: { value: "correct-password" } });
    fireEvent.submit(screen.getByRole("button", { name: "Sign in to your workspace" }).closest("form")!);
    await waitFor(() => expect(replace).toHaveBeenCalledWith("/overview"));
    expect(refresh).toHaveBeenCalled();
    expect(signInWithPassword).toHaveBeenCalledWith({ email: "owner@hospital.test", password: "correct-password" });
  });

  it("directs staff password-reset requests to the hospital owner", async () => {
    render(<Home />);
    fireEvent.change(screen.getByLabelText("Username or email"), { target: { value: "reception01" } });
    fireEvent.click(screen.getByRole("button", { name: /Forgot password/ }));
    expect((await screen.findByRole("status")).textContent).toContain("reset by the hospital owner");
    expect(resetPasswordForEmail).not.toHaveBeenCalled();
  });

  it("keeps owner email recovery available with the secure callback URL", async () => {
    resetPasswordForEmail.mockResolvedValue({ error: null });
    render(<Home />);
    fireEvent.change(screen.getByLabelText("Username or email"), { target: { value: "owner@hospital.test" } });
    fireEvent.click(screen.getByRole("button", { name: /Forgot password/ }));
    expect((await screen.findByRole("status")).textContent).toContain("password reset instructions have been sent");
    expect(resetPasswordForEmail).toHaveBeenCalledWith("owner@hospital.test", expect.objectContaining({
      redirectTo: expect.stringContaining("/auth/callback?type=recovery"),
    }));
  });
});
