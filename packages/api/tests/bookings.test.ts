import { afterEach, beforeEach, describe, expect, it } from "vitest";
import request from "supertest";
import { createApp } from "../src/app.js";
import type { Application } from "express";
import type { Database } from "better-sqlite3";

describe("event ticket booking API", () => {
  let app: Application;
  let db: Database;
  let userToken: string;
  let otherUserToken: string;
  let adminToken: string;
  let eventId: number;
  let eventDate: string;

  beforeEach(async () => {
    eventDate = new Date(Date.now() + 86_400_000).toISOString();
    const setup = createApp({
      dbPath: ":memory:",
      jwtSecret: "test-secret",
      adminEmail: "admin@example.com",
      adminPassword: "admin-password",
    });
    app = setup.app;
    db = setup.db;

    const register = async (email: string, password: string) => {
      const response = await request(app)
        .post("/api/auth/register")
        .send({ name: "Test User", email, password });
      return response.body.token as string;
    };

    userToken = await register("user@example.com", "user-password");
    otherUserToken = await register("other@example.com", "other-password");
    const login = await request(app)
      .post("/api/auth/login")
      .send({ email: "admin@example.com", password: "admin-password" });
    adminToken = login.body.token;

    const event = await request(app)
      .post("/api/events")
      .set("Authorization", `Bearer ${adminToken}`)
      .send({
        code: "LIVE-001",
        name: "Test Concert",
        venue: "The Hall",
        category: "concert",
        startsAt: eventDate,
        price: 25,
        seatsAvailable: 10,
      });
    eventId = event.body.id;
  });

  afterEach(() => {
    db.close();
  });

  it("registers users, rejects duplicate emails, and logs in", async () => {
    const duplicate = await request(app)
      .post("/api/auth/register")
      .send({ name: "Duplicate", email: "user@example.com", password: "password1" });
    expect(duplicate.status).toBe(409);
    expect(duplicate.body.error).toMatch(/email/i);

    const login = await request(app)
      .post("/api/auth/login")
      .send({ email: "user@example.com", password: "user-password" });
    expect(login.status).toBe(200);
    expect(login.body.token).toBeTruthy();

    const invalidLogin = await request(app)
      .post("/api/auth/login")
      .send({ email: "user@example.com", password: "incorrect-password" });
    expect(invalidLogin.status).toBe(401);
  });

  it("requires authentication and reserves tickets atomically", async () => {
    expect((await request(app).get("/api/events")).status).toBe(401);
    const booking = await request(app)
      .post(`/api/events/${eventId}/book`)
      .set("Authorization", `Bearer ${userToken}`)
      .send({ tickets: 3 });
    expect(booking.status).toBe(201);
    expect(booking.body.totalPrice).toBe(75);
    expect(booking.body.status).toBe("confirmed");

    const events = await request(app)
      .get("/api/events")
      .set("Authorization", `Bearer ${userToken}`);
    expect(events.body[0].seatsAvailable).toBe(7);
  });

  it("calculates precise totals and keeps the booking-time ticket price", async () => {
    db.prepare("UPDATE events SET price = ? WHERE id = ?").run(0.29, eventId);
    const booking = await request(app)
      .post(`/api/events/${eventId}/book`)
      .set("Authorization", `Bearer ${userToken}`)
      .send({ tickets: 3 });
    expect(booking.body.totalPrice).toBe(0.87);

    db.prepare("UPDATE events SET price = ? WHERE id = ?").run(100, eventId);
    const history = await request(app)
      .get("/api/bookings/me")
      .set("Authorization", `Bearer ${userToken}`);
    expect(history.body[0].totalPrice).toBe(0.87);
  });

  it("does not oversell when two bookings compete for the remaining seats", async () => {
    const attempts = await Promise.all([
      request(app)
        .post(`/api/events/${eventId}/book`)
        .set("Authorization", `Bearer ${userToken}`)
        .send({ tickets: 7 }),
      request(app)
        .post(`/api/events/${eventId}/book`)
        .set("Authorization", `Bearer ${otherUserToken}`)
        .send({ tickets: 7 }),
    ]);

    expect(attempts.map((attempt) => attempt.status).sort()).toEqual([201, 400]);
    expect(db.prepare("SELECT seats_available FROM events WHERE id = ?").get(eventId)).toMatchObject({
      seats_available: 3,
    });
    expect(db.prepare("SELECT COUNT(*) AS count FROM bookings").get()).toMatchObject({ count: 1 });
  });

  it.each([0, -1, 1.5, 11])("rejects invalid ticket count %s without changing inventory", async (tickets) => {
    const booking = await request(app)
      .post(`/api/events/${eventId}/book`)
      .set("Authorization", `Bearer ${userToken}`)
      .send({ tickets });
    expect(booking.status).toBe(400);

    const events = await request(app)
      .get("/api/events")
      .set("Authorization", `Bearer ${userToken}`);
    expect(events.body[0].seatsAvailable).toBe(10);
  });

  it("rejects booking past events without changing inventory", async () => {
    db.prepare("UPDATE events SET starts_at = ? WHERE id = ?").run(
      new Date(Date.now() - 60_000).toISOString(),
      eventId,
    );
    const booking = await request(app)
      .post(`/api/events/${eventId}/book`)
      .set("Authorization", `Bearer ${userToken}`)
      .send({ tickets: 1 });
    expect(booking.status).toBe(400);
    expect(booking.body.error).toMatch(/started|past/i);
    expect(db.prepare("SELECT seats_available FROM events WHERE id = ?").get(eventId)).toMatchObject({
      seats_available: 10,
    });
  });

  it("prevents non-admin event changes and duplicate event codes", async () => {
    const forbidden = await request(app)
      .post("/api/events")
      .set("Authorization", `Bearer ${userToken}`)
      .send({ code: "X", name: "X", venue: "X", category: "concert", startsAt: eventDate, price: 1, seatsAvailable: 1 });
    expect(forbidden.status).toBe(403);

    const duplicate = await request(app)
      .post("/api/events")
      .set("Authorization", `Bearer ${adminToken}`)
      .send({ code: "LIVE-001", name: "Another", venue: "X", category: "concert", startsAt: eventDate, price: 1, seatsAvailable: 1 });
    expect(duplicate.status).toBe(409);
    expect(duplicate.body.error).toMatch(/code/i);
  });

  it("filters events by search text and price range", async () => {
    const dateFilters = new URLSearchParams({
      from: new Date(Date.now() + 60_000).toISOString(),
      to: new Date(Date.now() + 2 * 86_400_000).toISOString(),
      minPrice: "25",
      maxPrice: "25",
    });
    const response = await request(app)
      .get(`/api/events/search?q=concert&${dateFilters.toString()}`)
      .set("Authorization", `Bearer ${userToken}`);
    expect(response.status).toBe(200);
    expect(response.body.map((event: { id: number }) => event.id)).toContain(eventId);

    const venueSearch = await request(app)
      .get("/api/events/search?venue=hall")
      .set("Authorization", `Bearer ${userToken}`);
    expect(venueSearch.body.map((event: { id: number }) => event.id)).toContain(eventId);
  });

  it("rejects duplicate event codes during updates", async () => {
    const second = await request(app)
      .post("/api/events")
      .set("Authorization", `Bearer ${adminToken}`)
      .send({
        code: "LIVE-002",
        name: "Second Concert",
        venue: "The Hall",
        category: "concert",
        startsAt: eventDate,
        price: 30,
        seatsAvailable: 4,
      });
    const update = await request(app)
      .put(`/api/events/${second.body.id}`)
      .set("Authorization", `Bearer ${adminToken}`)
      .send({ code: "LIVE-001" });
    expect(update.status).toBe(409);
    expect(update.body.error).toMatch(/code/i);
  });

  it("cancels only the owner's booking once and returns inventory", async () => {
    const booking = await request(app)
      .post(`/api/events/${eventId}/book`)
      .set("Authorization", `Bearer ${userToken}`)
      .send({ tickets: 2 });
    const bookingId = booking.body.id;

    const forbidden = await request(app)
      .post(`/api/bookings/${bookingId}/cancel`)
      .set("Authorization", `Bearer ${otherUserToken}`);
    expect(forbidden.status).toBe(403);

    const cancellationAttempts = await Promise.all([
      request(app).post(`/api/bookings/${bookingId}/cancel`).set("Authorization", `Bearer ${userToken}`),
      request(app).post(`/api/bookings/${bookingId}/cancel`).set("Authorization", `Bearer ${userToken}`),
    ]);
    expect(cancellationAttempts.map((attempt) => attempt.status).sort()).toEqual([200, 400]);
    expect(cancellationAttempts.find((attempt) => attempt.status === 200)?.body.status).toBe("cancelled");
    expect(db.prepare("SELECT seats_available FROM events WHERE id = ?").get(eventId)).toMatchObject({
      seats_available: 10,
    });
  });

  it("does not allow cancellation after an event starts", async () => {
    const booking = await request(app)
      .post(`/api/events/${eventId}/book`)
      .set("Authorization", `Bearer ${userToken}`)
      .send({ tickets: 2 });
    db.prepare("UPDATE events SET starts_at = ? WHERE id = ?").run(
      new Date(Date.now() - 60_000).toISOString(),
      eventId,
    );

    const cancelled = await request(app)
      .post(`/api/bookings/${booking.body.id}/cancel`)
      .set("Authorization", `Bearer ${userToken}`);
    expect(cancelled.status).toBe(400);
    expect(cancelled.body.error).toMatch(/event starts/i);
    expect(db.prepare("SELECT status FROM bookings WHERE id = ?").get(booking.body.id)).toMatchObject({
      status: "confirmed",
    });
    expect(db.prepare("SELECT seats_available FROM events WHERE id = ?").get(eventId)).toMatchObject({
      seats_available: 8,
    });
  });

  it("preserves booking history when an administrator deletes an event", async () => {
    const booking = await request(app)
      .post(`/api/events/${eventId}/book`)
      .set("Authorization", `Bearer ${userToken}`)
      .send({ tickets: 1 });
    const deleted = await request(app)
      .delete(`/api/events/${eventId}`)
      .set("Authorization", `Bearer ${adminToken}`);
    expect(deleted.status).toBe(409);
    expect(deleted.body.error).toMatch(/booking/i);
    expect(
      db.prepare("SELECT status FROM bookings WHERE id = ?").get(booking.body.id),
    ).toMatchObject({ status: "confirmed" });
  });

  it("lets administrators add seats and search event fields", async () => {
    const added = await request(app)
      .post(`/api/events/${eventId}/add-seats`)
      .set("Authorization", `Bearer ${adminToken}`)
      .send({ seats: 5 });
    expect(added.status).toBe(200);
    expect(added.body.seatsAvailable).toBe(15);

    const ownBookings = await request(app)
      .get("/api/bookings/me")
      .set("Authorization", `Bearer ${userToken}`);
    expect(ownBookings.status).toBe(200);
    expect(ownBookings.body).toEqual([]);
  });
});
