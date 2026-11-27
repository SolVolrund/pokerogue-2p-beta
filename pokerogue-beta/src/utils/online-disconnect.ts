export interface RelayDisconnectDetails {
  seat: "p1" | "p2" | "p3" | "ep";
  reason: string;
  code?: number;
  at?: string;
  messageType?: string;
  lastPongAgoMs?: number;
  lastMessageAgoMs?: number;
  pendingPingMs?: number;
  framesInWindow?: number;
  bytesInWindow?: number;
  windowAgeMs?: number;
  bufferedBytes?: number;
}

export interface OnlineDisconnectReport {
  reason: string;
  code?: number;
  wasClean?: boolean;
  relay?: RelayDisconnectDetails;
}

/** Retain only bounded diagnostic fields, never an arbitrary server payload. */
export function readRelayDisconnect(value: unknown): RelayDisconnectDetails | undefined {
  if (!value || typeof value !== "object") return;
  const data = value as Record<string, unknown>;
  if (!["p1", "p2", "p3", "ep"].includes(data.seat as string) || typeof data.reason !== "string") return;
  const result: RelayDisconnectDetails = { seat: data.seat as RelayDisconnectDetails["seat"], reason: data.reason.slice(0, 200) };
  for (const key of ["code", "lastPongAgoMs", "lastMessageAgoMs", "pendingPingMs", "framesInWindow", "bytesInWindow", "windowAgeMs", "bufferedBytes"] as const) {
    const number = data[key];
    if (typeof number === "number" && Number.isSafeInteger(number) && number >= 0) result[key] = number;
  }
  if (typeof data.at === "string") result.at = data.at.slice(0, 40);
  if (typeof data.messageType === "string" && /^[a-z-]{1,64}$/.test(data.messageType)) result.messageType = data.messageType;
  return result;
}
