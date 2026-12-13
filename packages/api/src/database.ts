import bcrypt from "bcryptjs";
import Database from "better-sqlite3";
import { mkdirSync } from "node:fs";
import { dirname, resolve } from "node:path";

export type DatabaseOptions = {
  dbPath: string;
  adminEmail?: string;
  adminPassword?: string;
};

export function createDatabase(options: DatabaseOptions): Database.Database {
  if (options.dbPath !== ":memory:") {
    mkdirSync(dirname(resolve(options.dbPath)), { recursive: true });
  }

  const db = new Database(options.dbPath);
  db.pragma("foreign_keys = ON");
  db.pragma("busy_timeout = 5000");
  if (options.dbPath !== ":memory:") db.pragma("journal_mode = WAL");

  db.exec(`
    CREATE TABLE IF NOT EXISTS users (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      name TEXT NOT NULL,
      email TEXT NOT NULL UNIQUE COLLATE NOCASE,
      password_hash TEXT NOT NULL,
      role TEXT NOT NULL DEFAULT 'user' CHECK (role IN ('user', 'admin')),
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS events (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      code TEXT NOT NULL UNIQUE COLLATE NOCASE,
      name TEXT NOT NULL,
      venue TEXT NOT NULL,
      category TEXT NOT NULL,
      starts_at TEXT NOT NULL,
      price REAL NOT NULL CHECK (price >= 0),
      seats_available INTEGER NOT NULL CHECK (seats_available >= 0),
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS bookings (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER NOT NULL REFERENCES users(id),
      event_id INTEGER NOT NULL REFERENCES events(id),
      tickets INTEGER NOT NULL CHECK (tickets >= 1),
      total_price REAL NOT NULL CHECK (total_price >= 0),
      booked_at TEXT NOT NULL,
      status TEXT NOT NULL CHECK (status IN ('confirmed', 'cancelled'))
    );

    CREATE INDEX IF NOT EXISTS idx_events_starts_at ON events(starts_at);
    CREATE INDEX IF NOT EXISTS idx_bookings_user_id ON bookings(user_id);
  `);

  if (options.adminEmail && options.adminPassword) {
    const existing = db.prepare("SELECT role FROM users WHERE email = ?").get(options.adminEmail) as
      | { role: string }
      | undefined;
    if (existing && existing.role !== "admin") {
      db.close();
      throw new Error("Configured admin email already belongs to a non-admin account.");
    }
    db.prepare(
      `INSERT OR IGNORE INTO users (name, email, password_hash, role, created_at)
       VALUES (?, ?, ?, 'admin', ?)`,
    ).run("Administrator", options.adminEmail, bcrypt.hashSync(options.adminPassword, 12), new Date().toISOString());
  }

  return db;
}
