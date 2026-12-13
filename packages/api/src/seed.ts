import dotenv from "dotenv";
import { fileURLToPath } from "node:url";
import { createDatabase } from "./database.js";

dotenv.config({ path: fileURLToPath(new URL("../../../.env", import.meta.url)) });

const adminEmail = process.env.ADMIN_EMAIL;
const adminPassword = process.env.ADMIN_PASSWORD;
if (!adminEmail || !adminPassword) {
  throw new Error("Set ADMIN_EMAIL and ADMIN_PASSWORD before seeding the database.");
}

const db = createDatabase({
  dbPath: process.env.DATABASE_PATH ?? "./data/events.sqlite",
  adminEmail,
  adminPassword,
});
const events = [
  { code: "AFTERGLOW-01", name: "Afterglow Sessions", venue: "The Glasshouse", category: "concert", days: 7, price: 42, seats: 80 },
  { code: "IDEAS-2026", name: "Ideas in Motion", venue: "Foundry Hall", category: "conference", days: 13, price: 65, seats: 120 },
  { code: "CITY-CUP-01", name: "The City Cup", venue: "Riverside Grounds", category: "sports", days: 19, price: 28, seats: 240 },
  { code: "NIGHT-AT-ORPHEUM", name: "A Little Night Music", venue: "Orpheum Theatre", category: "theatre", days: 24, price: 54, seats: 60 },
  { code: "SUNDAY-CLUB", name: "Sunday Makers Club", venue: "Northside Studio", category: "other", days: 31, price: 18, seats: 35 },
] as const;

const insert = db.prepare(
  `INSERT OR IGNORE INTO events (code, name, venue, category, starts_at, price, seats_available, created_at)
   VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
);
const now = new Date();
const addSamples = db.transaction(() => {
  for (const event of events) {
    const startsAt = new Date(now);
    startsAt.setDate(startsAt.getDate() + event.days);
    startsAt.setHours(19, 0, 0, 0);
    insert.run(
      event.code,
      event.name,
      event.venue,
      event.category,
      startsAt.toISOString(),
      event.price,
      event.seats,
      now.toISOString(),
    );
  }
});
addSamples();
db.close();
console.log(`Seeded ${events.length} sample events. Admin account: ${adminEmail}`);
