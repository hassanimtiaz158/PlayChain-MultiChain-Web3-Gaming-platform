import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import StatusBanner from "./StatusBanner";

afterEach(() => cleanup());

describe("StatusBanner", () => {
  it("renders loading, success and failure states with retry guidance", () => {
    const { rerender } = render(
      <StatusBanner loading message="Fetching data" />,
    );
    expect(screen.getByRole("status").textContent).toContain("Loading…");
    expect(screen.getByText("Fetching data")).toBeInTheDocument();

    rerender(<StatusBanner tone="success" message="Purchase submitted" />);
    expect(screen.getByText("Purchase submitted")).toBeInTheDocument();

    const retry = vi.fn();
    rerender(
      <StatusBanner
        tone="error"
        error={{
          code: "INSUFFICIENT_GAS",
          message: "Insufficient funds for gas",
        }}
        onRetry={retry}
      />,
    );
    expect(screen.getByRole("alert").textContent).toContain("native gas");
    fireEvent.click(screen.getByRole("button", { name: "Retry" }));
    expect(retry).toHaveBeenCalledTimes(1);
  });

  it("hides retry for non-retryable duplicate failures", () => {
    render(
      <StatusBanner
        tone="error"
        error={{ code: "DUPLICATE_PAYMENT", message: "Already recorded" }}
        onRetry={vi.fn()}
      />,
    );
    expect(screen.queryByRole("button", { name: "Retry" })).toBeNull();
  });
});
