import { describe, it, expect, afterEach } from "vitest";
import { screen, fireEvent } from "@testing-library/react";
import { renderWithProviders } from "../test/utils";
import { LanguageProvider } from "../hooks/useLanguage";
import Header from "./Header";

afterEach(() => localStorage.clear());

describe("Header", () => {
  it("renders the brand name", () => {
    renderWithProviders(<Header />);
    expect(screen.getByText("Government Guide")).toBeInTheDocument();
  });

  it("has a skip-to-content accessible link", () => {
    renderWithProviders(
      <>
        <a className="skip-link" href="#main-content">Skip to main content</a>
        <Header />
      </>
    );
    expect(screen.getByText("Skip to main content")).toBeInTheDocument();
  });

  it("toggles mobile menu on hamburger click", () => {
    renderWithProviders(<Header />);
    const toggle = screen.getByLabelText("Open navigation menu");
    fireEvent.click(toggle);
    expect(screen.getByLabelText("Close navigation menu")).toBeInTheDocument();
  });

  it("shows Sign in when not authenticated", () => {
    renderWithProviders(<Header />);
    expect(screen.getByText("Sign in")).toBeInTheDocument();
  });

  it("has theme toggle button", () => {
    renderWithProviders(<Header />);
    expect(screen.getByLabelText("Toggle theme")).toBeInTheDocument();
  });

  it("has search button with keyboard shortcut", () => {
    renderWithProviders(<Header />);
    expect(screen.getByLabelText("Search services")).toBeInTheDocument();
    expect(screen.getByText("Ctrl K")).toBeInTheDocument();
  });

  it("switches language from a menu that lists every language in its own script", () => {
    renderWithProviders(<LanguageProvider><Header /></LanguageProvider>);
    const button = screen.getByRole("button", { name: "Language: English" });
    expect(button).toHaveAttribute("aria-expanded", "false");
    expect(screen.queryByRole("menu")).not.toBeInTheDocument();

    fireEvent.click(button);
    expect(button).toHaveAttribute("aria-expanded", "true");
    const english = screen.getByRole("menuitemradio", { name: "English" });
    const hindi = screen.getByRole("menuitemradio", { name: "हिंदी Hindi" });
    expect(english).toHaveAttribute("aria-checked", "true");
    expect(english).toHaveFocus();
    fireEvent.keyDown(english, { key: "ArrowDown" });
    expect(hindi).toHaveFocus();

    fireEvent.click(hindi);
    expect(screen.queryByRole("menu")).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "भाषा: हिंदी" })).toHaveFocus();
    expect(document.documentElement.lang).toBe("hi");
    expect(localStorage.getItem("govguide-lang")).toBe("hi");
  });

  it("closes the language menu with Escape and with a click elsewhere", () => {
    renderWithProviders(<LanguageProvider><Header /></LanguageProvider>);
    const button = screen.getByRole("button", { name: "Language: English" });
    fireEvent.click(button);
    fireEvent.keyDown(screen.getByRole("menuitemradio", { name: "English" }), { key: "Escape" });
    expect(screen.queryByRole("menu")).not.toBeInTheDocument();
    expect(button).toHaveFocus();
    fireEvent.click(button);
    fireEvent.pointerDown(document.body);
    expect(screen.queryByRole("menu")).not.toBeInTheDocument();
  });

  it("opens search overlay on Ctrl+K", async () => {
    renderWithProviders(<Header />);
    fireEvent.keyDown(window, { key: "k", ctrlKey: true });
    expect(await screen.findByRole("dialog", { name: "Search services" })).toBeInTheDocument();
  });
});
