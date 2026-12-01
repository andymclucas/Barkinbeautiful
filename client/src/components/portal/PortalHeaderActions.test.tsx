import { describe, it, expect, vi } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import { PortalHeaderActions } from "./PortalHeaderActions";

function renderActions(overrides: Partial<Parameters<typeof PortalHeaderActions>[0]> = {}) {
  const props = {
    previewClientId: null,
    hasToken: false,
    signingOut: false,
    onOpenMessages: vi.fn(),
    onSignOut: vi.fn(),
    onBackToClient: vi.fn(),
    ...overrides,
  };
  render(<PortalHeaderActions {...props} />);
  return props;
}

describe("PortalHeaderActions", () => {
  it("gives a staff preview a way back to the client record", () => {
    const props = renderActions({ previewClientId: 42 });
    fireEvent.click(screen.getByRole("button", { name: /back to client/i }));
    expect(props.onBackToClient).toHaveBeenCalledWith(42);
  });

  it("does not offer Sign out or Messages on a staff preview", () => {
    renderActions({ previewClientId: 42 });
    expect(screen.queryByRole("button", { name: /sign out/i })).toBeNull();
    expect(screen.queryByRole("button", { name: /messages/i })).toBeNull();
  });

  it("shows a signed-in client Messages and Sign out, and no back button", () => {
    const props = renderActions();
    fireEvent.click(screen.getByRole("button", { name: /sign out/i }));
    fireEvent.click(screen.getByRole("button", { name: /messages/i }));
    expect(props.onSignOut).toHaveBeenCalled();
    expect(props.onOpenMessages).toHaveBeenCalled();
    expect(screen.queryByRole("button", { name: /back to client/i })).toBeNull();
  });

  it("has no Sign out on an access-token link", () => {
    renderActions({ hasToken: true });
    expect(screen.queryByRole("button", { name: /sign out/i })).toBeNull();
    expect(screen.getByRole("button", { name: /messages/i })).toBeTruthy();
  });
});
