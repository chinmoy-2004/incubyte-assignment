# Crowd — Event Ticket Booking

Crowd is a full-stack event ticket booking app: discover upcoming events, search by venue/category/date/price, reserve seats, and manage bookings. Organizers can create and edit events, manage inventory, and remove events that have no booking history.

The project is intentionally split into a TypeScript REST API and a React single-page app. SQLite persists application data in a local database file; the in-memory database is used only by isolated automated tests.

## Features

- Email/password registration and login with signed, expiring JWTs.
- Role-protected event administration and seat inventory operations.
- Upcoming-event discovery and filters for keywords, category, venue, date range, and min/max ticket price.
- Atomic ticket reservation with inventory checks, price snapshots, and no booking for past events.
- Booking history, owner-only cancellation before an event starts, and seat restoration.
- Responsive React UI with organizer controls, useful empty states, and booking feedback.
- SQLite persistence, input validation, clear API errors, and a seeded local demo.

## Stack

- **API:** Node.js 20+, TypeScript, Express, SQLite (`better-sqlite3`), Zod, JWT, bcrypt.
- **Web:** React 18, TypeScript, Vite, Tailwind CSS 4.
- **Tests:** Vitest and Supertest.

## Run locally

Prerequisites: Node.js 20 or newer and npm.

```powershell
npm install
Copy-Item .env.example .env
```

Edit `.env` before running. Replace `JWT_SECRET` with a long random value and set a strong, private `ADMIN_PASSWORD`. The default SQLite path is `packages/api/data/events.sqlite` because API commands run from the API workspace. `DATABASE_PATH` can be set to another local file path; it is not an in-memory database.

```powershell
npm run seed
npm run dev
```

The Vite app is at [http://localhost:5173](http://localhost:5173), and the API listens on [http://localhost:3000](http://localhost:3000). The seed command creates a configured admin account and five fictional events; it is safe to rerun and does not reset existing inventory or bookings. Register a regular account in the app, or sign in with the admin email/password from `.env` to see organizer controls.

To run either app separately:

```powershell
npm run dev -w @ticketing/api
npm run dev -w @ticketing/web
```

## API reference

All event and booking endpoints require `Authorization: Bearer <token>`. Event reads require a logged-in user; event mutations and seat additions require the admin role.

| Method | Route | Access | Purpose |
|---|---|---|---|
| POST | `/api/auth/register` | Public | Create a user account |
| POST | `/api/auth/login` | Public | Sign in and receive a JWT |
| GET | `/api/events` | User | List upcoming events |
| GET | `/api/events/search` | User | Filter with `q`, `name`, `venue`, `category`, `from`, `to`, `minPrice`, `maxPrice` |
| POST | `/api/events` | Admin | Create an event |
| PUT | `/api/events/:id` | Admin | Update event details |
| DELETE | `/api/events/:id` | Admin | Delete an event with no booking history |
| POST | `/api/events/:id/book` | User | Book `{ "tickets": 2 }` |
| POST | `/api/events/:id/add-seats` | Admin | Add `{ "seats": 50 }` |
| GET | `/api/bookings/me` | User | View the user's booking history |
| POST | `/api/bookings/:id/cancel` | Owner | Cancel before the event starts |

Dates accepted by search filters and event creation use ISO 8601 timestamps (for example `2027-06-18T19:00:00.000Z`). Event creation requires a unique `code`, `name`, `venue`, `category`, `startsAt`, `price`, and `seatsAvailable`.

## Tests and build

```powershell
npm test
npm run build
```

The API tests use fresh isolated and file-backed SQLite databases and cover registration/login, authorization, duplicate event codes, search filters, ticket validation and inventory, past events, cancellation ownership/timing, seat restoration, booking-time price snapshots, booking-history preservation, and competing reservations/cancellations. The latest full run: **17 tests passed, 0 failed**. The production build completes for both workspaces. `npm audit` reports **0 vulnerabilities**.

## Screenshots

Application screenshots are included below:

![Crowd event discovery and booking UI](docs/screenshots/discover.png)

![Crowd personal bookings page](docs/screenshots/bookings.png)

## My AI Usage

I used **GitHub Copilot in VS Code (Copilot SDK)** as an implementation assistant. I supplied the detailed kata specification and explicit constraints for the stack, persistent database, business rules, test-first workflow, AI disclosure, and required deliverables. This kept the task bounded and gave the assistant concrete acceptance criteria instead of an open-ended request to “build an app.”

Copilot drafted the backend acceptance tests before implementing the API, then built the SQLite-backed service and React interface, investigated failures, and validated the result with tests, builds, a dependency audit, and a browser walkthrough. The Git history shows the test-first commit before implementation, followed by a setup fix and documentation; AI-assisted commits include the required co-author trailer.

Using AI accelerated project scaffolding and implementation, while the tests exposed concrete edge cases such as event deletion erasing booking history and concurrent cancellation restoring seats more than once. The assistant added regression coverage and corrected those behaviors. AI output still needs human review: I have not independently audited every generated line, so I will verify the implementation and be prepared to explain its design and trade-offs before submission. The manually preserved visible conversation is in [`prompts/`](prompts/); this interface did not provide a native full-chat export.

## Assessment prompt record

The assignment requested that assessment chat history be retained in `prompts/`. See the file there for this session's visible prompt transcript and the separate image-generation prompt.

## Image-generation prompt

An image-generation prompt based on the brief and this project is provided at [`prompts/image-generation-prompt.md`](prompts/image-generation-prompt.md). It describes a polished product hero image for Crowd; it is not represented as a screenshot of a generated image.
