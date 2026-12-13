import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { createDatabase } from "../src/database.js";

describe("SQLite persistence", () => {
  let directory = "";

  afterEach(() => {
    if (directory) rmSync(directory, { recursive: true, force: true });
    directory = "";
  });

  it("retains events after the database connection is reopened", () => {
    directory = mkdtempSync(join(tmpdir(), "crowd-persistence-"));
    const path = join(directory, "events.sqlite");
    const firstConnection = createDatabase({ dbPath: path });
    firstConnection
      .prepare(
        `INSERT INTO events (code, name, venue, category, starts_at, price, seats_available, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
      )
      .run("PERSIST-01", "Saved Event", "The Hall", "concert", "2027-01-01T19:00:00.000Z", 20, 10, new Date().toISOString());
    firstConnection.close();

    const reopenedConnection = createDatabase({ dbPath: path });
    try {
      expect(reopenedConnection.prepare("SELECT code FROM events").get()).toMatchObject({
        code: "PERSIST-01",
      });
    } finally {
      reopenedConnection.close();
    }
  });
});
