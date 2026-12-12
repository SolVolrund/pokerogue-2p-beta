import { showOnlineConnectionStatus } from "#utils/online-lobby-client";
import { afterEach, describe, expect, it, vi } from "vitest";

describe("Online connection status banner", () => {
  afterEach(() => { document.getElementById("online-connection-status")?.remove(); });

  it("leaves positioning to responsive CSS and retains accessible status text", () => {
    showOnlineConnectionStatus("Waiting for players");
    const bar = document.getElementById("online-connection-status")!;
    expect(bar.style.position).toBe("");
    expect(bar.style.bottom).toBe("");
    expect(bar.dataset.severity).toBe("info");
    expect(bar.querySelector('[role="status"]')?.textContent).toBe("Waiting for players");
    expect(bar.querySelector("button")?.textContent).toBe("Leave lobby");
  });

  it("updates the existing banner without recreating its leave control", () => {
    showOnlineConnectionStatus("Waiting");
    const button = document.querySelector("#online-connection-status button");
    showOnlineConnectionStatus("Connected");
    expect(document.querySelectorAll("#online-connection-status")).toHaveLength(1);
    expect(document.querySelector("#online-connection-status button")).toBe(button);
    expect(document.querySelector('#online-connection-status [role="status"]')?.textContent).toBe("Connected");
  });

  it("does not propagate leave-button key presses to game controls", () => {
    showOnlineConnectionStatus("Connected");
    const button = document.querySelector("#online-connection-status button")!;
    const listener = vi.fn();
    document.body.addEventListener("keydown", listener);
    document.body.addEventListener("keyup", listener);
    try {
      button.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true }));
      button.dispatchEvent(new KeyboardEvent("keyup", { key: "Enter", bubbles: true }));
      expect(listener).not.toHaveBeenCalled();
    } finally {
      document.body.removeEventListener("keydown", listener);
      document.body.removeEventListener("keyup", listener);
    }
  });

  it("marks errors explicitly and clears the error state on a normal update", () => {
    showOnlineConnectionStatus("Turn sync interrupted. Leave the lobby and resume together.", "error");
    const bar = document.getElementById("online-connection-status")!;
    const button = bar.querySelector("button");
    expect(bar.dataset.severity).toBe("error");
    expect(bar.querySelector('[role="status"]')?.textContent).toContain("Turn sync interrupted");
    showOnlineConnectionStatus("Connecting to lobby...");
    expect(bar.dataset.severity).toBe("info");
    expect(bar.querySelector("button")).toBe(button);
  });
});
