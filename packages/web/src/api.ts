export type User = {
  id: number;
  name: string;
  email: string;
  role: "user" | "admin";
};

export type EventItem = {
  id: number;
  code: string;
  name: string;
  venue: string;
  category: string;
  startsAt: string;
  price: number;
  seatsAvailable: number;
};

export type Booking = {
  id: number;
  eventId: number;
  tickets: number;
  totalPrice: number;
  bookedAt: string;
  status: "confirmed" | "cancelled";
  eventName: string;
  eventCode: string;
  venue: string;
  category: string;
  startsAt: string;
};

export type EventInput = Omit<EventItem, "id">;

const API_BASE = import.meta.env.VITE_API_BASE_URL ?? "";

export async function apiRequest<T>(
  path: string,
  token?: string,
  options: RequestInit = {},
): Promise<T> {
  const headers = new Headers(options.headers);
  if (options.body) headers.set("Content-Type", "application/json");
  if (token) headers.set("Authorization", `Bearer ${token}`);

  const response = await fetch(`${API_BASE}${path}`, { ...options, headers });
  if (response.status === 204) return undefined as T;
  const body = await response.json().catch(() => ({}));
  if (!response.ok) {
    throw new Error(typeof body.error === "string" ? body.error : "The request could not be completed.");
  }
  return body as T;
}
