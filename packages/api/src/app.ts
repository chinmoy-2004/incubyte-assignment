import bcrypt from "bcryptjs";
import cors from "cors";
import express, { type NextFunction, type Request, type Response } from "express";
import jwt from "jsonwebtoken";
import type { Database } from "better-sqlite3";
import { z, ZodError } from "zod";
import { createDatabase } from "./database.js";

type AppOptions = {
  dbPath: string;
  jwtSecret: string;
  adminEmail?: string;
  adminPassword?: string;
};

type AuthenticatedRequest = Request & {
  user?: { id: number; role: "user" | "admin" };
};

class HttpError extends Error {
  constructor(
    public readonly status: number,
    message: string,
  ) {
    super(message);
  }
}

const categories = ["concert", "conference", "sports", "theatre", "other"] as const;
const registerSchema = z.object({
  name: z.string().trim().min(1).max(100),
  email: z.string().trim().email().max(254),
  password: z.string().min(8).max(72),
});
const loginSchema = z.object({
  email: z.string().trim().email(),
  password: z.string().min(1),
});
const eventSchema = z.object({
  code: z.string().trim().min(1).max(32),
  name: z.string().trim().min(1).max(150),
  venue: z.string().trim().min(1).max(150),
  category: z.enum(categories),
  startsAt: z.string().datetime({ offset: true }),
  price: z
    .number()
    .finite()
    .min(0)
    .refine((value) => Number(value.toFixed(2)) === value, "Ticket prices can have at most two decimal places."),
  seatsAvailable: z.number().int().min(0),
});
const eventUpdateSchema = eventSchema.partial().refine((value) => Object.keys(value).length > 0, {
  message: "Provide at least one event field to update.",
});
const ticketsSchema = z.object({ tickets: z.number().int().min(1) });
const seatsSchema = z.object({ seats: z.number().int().min(1) });

type EventRow = {
  id: number;
  code: string;
  name: string;
  venue: string;
  category: string;
  starts_at: string;
  price: number;
  seats_available: number;
};

function publicEvent(event: EventRow) {
  return {
    id: event.id,
    code: event.code,
    name: event.name,
    venue: event.venue,
    category: event.category,
    startsAt: event.starts_at,
    price: event.price,
    seatsAvailable: event.seats_available,
  };
}

function tokenFor(id: number, role: "user" | "admin", secret: string): string {
  return jwt.sign({ role }, secret, { subject: String(id), expiresIn: "8h" });
}

function asyncRoute(
  handler: (request: AuthenticatedRequest, response: Response, next: NextFunction) => Promise<void> | void,
) {
  return (request: Request, response: Response, next: NextFunction) => {
    Promise.resolve(handler(request as AuthenticatedRequest, response, next)).catch(next);
  };
}

function isUniqueViolation(error: unknown): boolean {
  return (
    typeof error === "object" &&
    error !== null &&
    "code" in error &&
    (error.code === "SQLITE_CONSTRAINT_UNIQUE" || error.code === "SQLITE_CONSTRAINT_PRIMARYKEY")
  );
}

export function createApp(options: AppOptions): { app: express.Express; db: Database } {
  if (!options.jwtSecret) throw new Error("JWT_SECRET must be configured.");
  const db = createDatabase(options);
  const app = express();
  app.use(cors({ origin: process.env.CLIENT_ORIGIN ?? "http://localhost:5173" }));
  app.use(express.json({ limit: "32kb" }));

  const authenticate = (request: AuthenticatedRequest, _response: Response, next: NextFunction) => {
    const authorization = request.header("authorization");
    const token = authorization?.match(/^Bearer (.+)$/i)?.[1];
    if (!token) return next(new HttpError(401, "A valid bearer token is required."));
    try {
      const payload = jwt.verify(token, options.jwtSecret);
      if (typeof payload === "string" || !payload.sub || !["user", "admin"].includes(String(payload.role))) {
        return next(new HttpError(401, "Invalid authentication token."));
      }
      request.user = { id: Number(payload.sub), role: payload.role as "user" | "admin" };
      return next();
    } catch {
      return next(new HttpError(401, "Invalid or expired authentication token."));
    }
  };
  const adminOnly = (request: AuthenticatedRequest, _response: Response, next: NextFunction) => {
    if (request.user?.role !== "admin") return next(new HttpError(403, "Administrator access is required."));
    return next();
  };
  const requireEvent = (id: number): EventRow => {
    const event = db.prepare("SELECT * FROM events WHERE id = ?").get(id) as EventRow | undefined;
    if (!event) throw new HttpError(404, "Event not found.");
    return event;
  };

  app.post(
    "/api/auth/register",
    asyncRoute(async (request, response) => {
      const input = registerSchema.parse(request.body);
      try {
        const result = db
          .prepare("INSERT INTO users (name, email, password_hash, created_at) VALUES (?, ?, ?, ?)")
          .run(input.name, input.email, await bcrypt.hash(input.password, 12), new Date().toISOString());
        const id = Number(result.lastInsertRowid);
        response.status(201).json({
          token: tokenFor(id, "user", options.jwtSecret),
          user: { id, name: input.name, email: input.email, role: "user" },
        });
      } catch (error) {
        if (isUniqueViolation(error)) throw new HttpError(409, "An account with this email already exists.");
        throw error;
      }
    }),
  );

  app.post(
    "/api/auth/login",
    asyncRoute(async (request, response) => {
      const input = loginSchema.parse(request.body);
      const user = db
        .prepare("SELECT id, name, email, password_hash, role FROM users WHERE email = ?")
        .get(input.email) as
        | { id: number; name: string; email: string; password_hash: string; role: "user" | "admin" }
        | undefined;
      if (!user || !(await bcrypt.compare(input.password, user.password_hash))) {
        throw new HttpError(401, "Email or password is incorrect.");
      }
      response.json({
        token: tokenFor(user.id, user.role, options.jwtSecret),
        user: { id: user.id, name: user.name, email: user.email, role: user.role },
      });
    }),
  );

  app.get("/api/events/search", authenticate, (request, response) => {
    const filters = z
      .object({
        q: z.string().trim().optional(),
        name: z.string().trim().optional(),
        venue: z.string().trim().optional(),
        category: z.enum(categories).optional(),
        from: z.string().datetime({ offset: true }).optional(),
        to: z.string().datetime({ offset: true }).optional(),
        minPrice: z.coerce.number().min(0).optional(),
        maxPrice: z.coerce.number().min(0).optional(),
      })
      .parse(request.query);
    if (filters.minPrice !== undefined && filters.maxPrice !== undefined && filters.minPrice > filters.maxPrice) {
      throw new HttpError(400, "Minimum price cannot exceed maximum price.");
    }

    const clauses = ["starts_at > ?"];
    const values: (string | number)[] = [new Date().toISOString()];
    if (filters.q) {
      clauses.push("(name LIKE ? COLLATE NOCASE OR venue LIKE ? COLLATE NOCASE OR category LIKE ? COLLATE NOCASE)");
      const query = `%${filters.q}%`;
      values.push(query, query, query);
    }
    if (filters.name) {
      clauses.push("name LIKE ? COLLATE NOCASE");
      values.push(`%${filters.name}%`);
    }
    if (filters.venue) {
      clauses.push("venue LIKE ? COLLATE NOCASE");
      values.push(`%${filters.venue}%`);
    }
    if (filters.category) {
      clauses.push("category = ?");
      values.push(filters.category);
    }
    if (filters.from) {
      clauses.push("starts_at >= ?");
      values.push(filters.from);
    }
    if (filters.to) {
      clauses.push("starts_at <= ?");
      values.push(filters.to);
    }
    if (filters.minPrice !== undefined) {
      clauses.push("price >= ?");
      values.push(filters.minPrice);
    }
    if (filters.maxPrice !== undefined) {
      clauses.push("price <= ?");
      values.push(filters.maxPrice);
    }
    const events = db
      .prepare(`SELECT * FROM events WHERE ${clauses.join(" AND ")} ORDER BY starts_at`)
      .all(...values) as EventRow[];
    response.json(events.map(publicEvent));
  });

  app.get("/api/events", authenticate, (_request, response) => {
    const events = db
      .prepare("SELECT * FROM events WHERE starts_at > ? ORDER BY starts_at")
      .all(new Date().toISOString()) as EventRow[];
    response.json(events.map(publicEvent));
  });

  app.post("/api/events", authenticate, adminOnly, (request, response) => {
    const input = eventSchema.parse(request.body);
    try {
      const result = db
        .prepare(
          `INSERT INTO events (code, name, venue, category, starts_at, price, seats_available, created_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
        )
        .run(
          input.code,
          input.name,
          input.venue,
          input.category,
          new Date(input.startsAt).toISOString(),
          input.price,
          input.seatsAvailable,
          new Date().toISOString(),
        );
      response.status(201).json(publicEvent(requireEvent(Number(result.lastInsertRowid))));
    } catch (error) {
      if (isUniqueViolation(error)) throw new HttpError(409, "An event with this code already exists.");
      throw error;
    }
  });

  app.put("/api/events/:id", authenticate, adminOnly, (request, response) => {
    const event = requireEvent(Number(request.params.id));
    const update = eventUpdateSchema.parse(request.body);
    const fields = Object.keys(update) as (keyof typeof update)[];
    const values = fields.map((field) =>
      field === "startsAt" ? new Date(update[field] as string).toISOString() : update[field],
    );
    try {
      db.prepare(`UPDATE events SET ${fields.map((field) => `${field === "startsAt" ? "starts_at" : field === "seatsAvailable" ? "seats_available" : field} = ?`).join(", ")} WHERE id = ?`).run(
        ...values,
        event.id,
      );
      response.json(publicEvent(requireEvent(event.id)));
    } catch (error) {
      if (isUniqueViolation(error)) throw new HttpError(409, "An event with this code already exists.");
      throw error;
    }
  });

  app.delete("/api/events/:id", authenticate, adminOnly, (request, response) => {
    db.transaction(() => {
      const event = requireEvent(Number(request.params.id));
      const bookingCount = db.prepare("SELECT COUNT(*) AS count FROM bookings WHERE event_id = ?").get(event.id) as {
        count: number;
      };
      if (bookingCount.count > 0) {
        throw new HttpError(409, "An event with booking history cannot be deleted.");
      }
      db.prepare("DELETE FROM events WHERE id = ?").run(event.id);
    }).immediate();
    response.status(204).end();
  });

  app.post(
    "/api/events/:id/book",
    authenticate,
    asyncRoute((request, response) => {
      const input = ticketsSchema.parse(request.body);
      const eventId = Number(request.params.id);
      const userId = request.user!.id;
      const booking = db.transaction(() => {
        const event = requireEvent(eventId);
        if (new Date(event.starts_at).getTime() <= Date.now()) {
          throw new HttpError(400, "This event has already started or passed.");
        }
        const reserved = db
          .prepare("UPDATE events SET seats_available = seats_available - ? WHERE id = ? AND seats_available >= ?")
          .run(input.tickets, eventId, input.tickets);
        if (reserved.changes !== 1) throw new HttpError(400, "Not enough seats are available.");
        const bookedAt = new Date().toISOString();
        const totalPrice = (Math.round(event.price * 100) * input.tickets) / 100;
        const result = db
          .prepare(
            `INSERT INTO bookings (user_id, event_id, tickets, total_price, booked_at, status)
             VALUES (?, ?, ?, ?, ?, 'confirmed')`,
          )
          .run(userId, eventId, input.tickets, totalPrice, bookedAt);
        return {
          id: Number(result.lastInsertRowid),
          userId,
          eventId,
          tickets: input.tickets,
          totalPrice,
          bookedAt,
          status: "confirmed",
        };
      }).immediate();
      response.status(201).json(booking);
    }),
  );

  app.post("/api/events/:id/add-seats", authenticate, adminOnly, (request, response) => {
    const input = seatsSchema.parse(request.body);
    const event = requireEvent(Number(request.params.id));
    db.prepare("UPDATE events SET seats_available = seats_available + ? WHERE id = ?").run(input.seats, event.id);
    response.json(publicEvent(requireEvent(event.id)));
  });

  app.get("/api/bookings/me", authenticate, (request: AuthenticatedRequest, response) => {
    const bookings = db
      .prepare(
        `SELECT b.id, b.event_id AS eventId, b.tickets, b.total_price AS totalPrice,
                b.booked_at AS bookedAt, b.status, e.name AS eventName, e.code AS eventCode,
                e.venue, e.category, e.starts_at AS startsAt
         FROM bookings b JOIN events e ON e.id = b.event_id
         WHERE b.user_id = ? ORDER BY b.booked_at DESC`,
      )
      .all(request.user!.id);
    response.json(bookings);
  });

  app.post("/api/bookings/:id/cancel", authenticate, (request: AuthenticatedRequest, response) => {
    const bookingId = Number(request.params.id);
    const result = db.transaction(() => {
      const booking = db.prepare("SELECT * FROM bookings WHERE id = ?").get(bookingId) as
        | { id: number; user_id: number; event_id: number; tickets: number; status: string }
        | undefined;
      if (!booking) throw new HttpError(404, "Booking not found.");
      if (booking.user_id !== request.user!.id) {
        throw new HttpError(403, "You can only cancel your own bookings.");
      }
      if (booking.status !== "confirmed") throw new HttpError(400, "This booking has already been cancelled.");
      const event = requireEvent(booking.event_id);
      if (new Date(event.starts_at).getTime() <= Date.now()) {
        throw new HttpError(400, "A booking cannot be cancelled after the event starts.");
      }
      const cancelled = db
        .prepare("UPDATE bookings SET status = 'cancelled' WHERE id = ? AND status = 'confirmed'")
        .run(bookingId);
      if (cancelled.changes !== 1) throw new HttpError(400, "This booking has already been cancelled.");
      db.prepare("UPDATE events SET seats_available = seats_available + ? WHERE id = ?").run(
        booking.tickets,
        booking.event_id,
      );
      return db.prepare("SELECT * FROM bookings WHERE id = ?").get(bookingId);
    }).immediate();
    response.json(result);
  });

  app.use((_request, _response, next) => next(new HttpError(404, "Route not found.")));
  app.use((error: unknown, _request: Request, response: Response, _next: NextFunction) => {
    if (error instanceof ZodError) {
      response.status(400).json({
        error: "Request validation failed.",
        details: error.issues.map((issue) => ({ field: issue.path.join("."), message: issue.message })),
      });
      return;
    }
    if (error instanceof HttpError) {
      response.status(error.status).json({ error: error.message });
      return;
    }
    console.error("Unhandled API error:", error);
    response.status(500).json({ error: "An unexpected server error occurred." });
  });

  return { app, db };
}
