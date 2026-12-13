import { useCallback, useEffect, useMemo, useState, type FormEvent } from "react";
import {
  ArrowDownRight,
  ArrowRight,
  CalendarDays,
  Check,
  ChevronDown,
  Compass,
  MapPin,
  Minus,
  Plus,
  Search,
  Sparkles,
  Ticket,
  X,
} from "lucide-react";
import { apiRequest, type Booking, type EventInput, type EventItem, type User } from "./api";

type AuthResponse = { token: string; user: User };
type View = "discover" | "bookings";

const categoryColors: Record<string, string> = {
  concert: "coral",
  conference: "blue",
  sports: "green",
  theatre: "purple",
  other: "gold",
};

const artwork: Record<string, string> = {
  concert: "art-concert",
  conference: "art-conference",
  sports: "art-sports",
  theatre: "art-theatre",
  other: "art-other",
};

function prettyDate(value: string) {
  return new Intl.DateTimeFormat("en", { weekday: "short", month: "short", day: "numeric" }).format(new Date(value));
}

function prettyTime(value: string) {
  return new Intl.DateTimeFormat("en", { hour: "numeric", minute: "2-digit" }).format(new Date(value));
}

function formatPrice(value: number) {
  return new Intl.NumberFormat("en-US", { style: "currency", currency: "USD", maximumFractionDigits: 0 }).format(value);
}

function isPast(event: EventItem | Booking) {
  return new Date(event.startsAt).getTime() <= Date.now();
}

function EventArt({ category, className = "" }: { category: string; className?: string }) {
  return (
    <div className={`event-art ${artwork[category] ?? artwork.other} ${className}`} aria-hidden="true">
      <span className="art-glow" />
      <span className="art-ring art-ring-one" />
      <span className="art-ring art-ring-two" />
      <span className="art-sun" />
      <span className="art-wave art-wave-one" />
      <span className="art-wave art-wave-two" />
      <span className="art-grain" />
      <span className="art-caption">{category}</span>
    </div>
  );
}

function AuthPanel({ onAuth }: { onAuth: (result: AuthResponse) => void }) {
  const [mode, setMode] = useState<"login" | "register">("register");
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  async function submit(event: FormEvent) {
    event.preventDefault();
    setError("");
    setBusy(true);
    try {
      const result = await apiRequest<AuthResponse>(`/api/auth/${mode === "register" ? "register" : "login"}`, undefined, {
        method: "POST",
        body: JSON.stringify({ ...(mode === "register" ? { name } : {}), email, password }),
      });
      onAuth(result);
    } catch (issue) {
      setError(issue instanceof Error ? issue.message : "Something went wrong. Please try again.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="auth-card">
      <div className="auth-icon"><Sparkles size={20} /></div>
      <div className="eyebrow">YOUR NEXT GREAT STORY</div>
      <h2>{mode === "register" ? "Find your people." : "Welcome back."}</h2>
      <p className="auth-copy">
        {mode === "register" ? "One account. Every plan worth making." : "The good stuff is still happening."}
      </p>
      <form className="auth-form" onSubmit={submit}>
        {mode === "register" && (
          <label>
            <span>Your name</span>
            <input autoComplete="name" value={name} onChange={(event) => setName(event.target.value)} placeholder="Alex Morgan" required />
          </label>
        )}
        <label>
          <span>Email address</span>
          <input autoComplete="email" type="email" value={email} onChange={(event) => setEmail(event.target.value)} placeholder="you@example.com" required />
        </label>
        <label>
          <span>Password</span>
          <input autoComplete={mode === "register" ? "new-password" : "current-password"} type="password" minLength={8} value={password} onChange={(event) => setPassword(event.target.value)} placeholder="At least 8 characters" required />
        </label>
        {error && <p className="form-error" role="alert">{error}</p>}
        <button className="button button-dark auth-submit" disabled={busy}>
          {busy ? "One moment…" : mode === "register" ? "Create your account" : "Log in"}
          <ArrowRight size={17} />
        </button>
      </form>
      <p className="auth-switch">
        {mode === "register" ? "Already have an account?" : "New around here?"}{" "}
        <button type="button" onClick={() => { setError(""); setMode(mode === "register" ? "login" : "register"); }}>
          {mode === "register" ? "Log in" : "Sign up"}
        </button>
      </p>
    </section>
  );
}

function EventCard({
  event,
  admin,
  onBook,
  onEdit,
  onDelete,
  onAddSeats,
}: {
  event: EventItem;
  admin: boolean;
  onBook: (event: EventItem, tickets: number) => void;
  onEdit: (event: EventItem) => void;
  onDelete: (event: EventItem) => void;
  onAddSeats: (event: EventItem) => void;
}) {
  const [tickets, setTickets] = useState(1);
  const soldOut = event.seatsAvailable === 0;
  const past = isPast(event);
  const color = categoryColors[event.category] ?? "gold";
  const [menuOpen, setMenuOpen] = useState(false);

  return (
    <article className="event-card">
      <div className="art-wrap">
        <EventArt category={event.category} />
        <span className="category-pill" data-tone={color}>{event.category}</span>
        {admin && (
          <div className="card-menu-wrap">
            <button className="icon-button card-menu-trigger" aria-label="Event actions" onClick={() => setMenuOpen(!menuOpen)}>
              <ChevronDown size={17} />
            </button>
            {menuOpen && <div className="card-menu">
              <button onClick={() => { setMenuOpen(false); onEdit(event); }}>Edit event</button>
              <button onClick={() => { setMenuOpen(false); onAddSeats(event); }}>Add seats</button>
              <button className="danger-text" onClick={() => { setMenuOpen(false); onDelete(event); }}>Delete event</button>
            </div>}
          </div>
        )}
        <span className="art-index">NO. {String(event.id).padStart(2, "0")}</span>
      </div>
      <div className="event-card-body">
        <div className="event-date"><CalendarDays size={14} /> {prettyDate(event.startsAt)} <span>·</span> {prettyTime(event.startsAt)}</div>
        <h3>{event.name}</h3>
        <div className="event-venue"><MapPin size={15} /> <span>{event.venue}</span></div>
        <div className="event-card-bottom">
          <div className="event-price">{formatPrice(event.price)}<span> / ticket</span></div>
          <div className="event-card-action">
            {!soldOut && !past && <div className="ticket-stepper" aria-label="Number of tickets">
              <button aria-label="Remove one ticket" disabled={tickets <= 1} onClick={() => setTickets(Math.max(1, tickets - 1))}><Minus size={13} /></button>
              <span>{tickets}</span>
              <button aria-label="Add one ticket" disabled={tickets >= Math.min(9, event.seatsAvailable)} onClick={() => setTickets(Math.min(9, event.seatsAvailable, tickets + 1))}><Plus size={13} /></button>
            </div>}
            <button className={`button book-button ${soldOut || past ? "button-muted" : "button-accent"}`} disabled={soldOut || past} onClick={() => onBook(event, tickets)}>
              {soldOut ? "Sold out" : past ? "Started" : "Book"}
              {!soldOut && !past && <ArrowDownRight size={15} />}
            </button>
          </div>
        </div>
        <div className="seats-note">{soldOut ? "No seats left" : `${event.seatsAvailable} ${event.seatsAvailable === 1 ? "seat" : "seats"} left`}</div>
      </div>
    </article>
  );
}

function BookingCard({ booking, onCancel }: { booking: Booking; onCancel: (booking: Booking) => void }) {
  const cancelable = booking.status === "confirmed" && !isPast(booking);
  return (
    <article className="booking-card">
      <EventArt category={booking.category} className="booking-art" />
      <div className="booking-info">
        <span className={`status-chip ${booking.status}`}>{booking.status === "confirmed" ? <Check size={12} /> : <X size={12} />} {booking.status}</span>
        <h3>{booking.eventName}</h3>
        <div className="booking-meta"><CalendarDays size={14} /> {prettyDate(booking.startsAt)} <span>·</span> <MapPin size={14} /> {booking.venue}</div>
        <div className="booking-ticket-line"><Ticket size={15} /> {booking.tickets} {booking.tickets === 1 ? "ticket" : "tickets"} <span>·</span> Booked {prettyDate(booking.bookedAt)}</div>
      </div>
      <div className="booking-total">
        <span>ORDER TOTAL</span>
        <strong>{formatPrice(booking.totalPrice)}</strong>
        {cancelable && <button className="text-button" onClick={() => onCancel(booking)}>Cancel booking</button>}
      </div>
    </article>
  );
}

function EventModal({
  event,
  onClose,
  onSave,
}: {
  event: EventItem | null;
  onClose: () => void;
  onSave: (input: EventInput) => Promise<void>;
}) {
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [form, setForm] = useState({
    code: event?.code ?? "",
    name: event?.name ?? "",
    venue: event?.venue ?? "",
    category: event?.category ?? "concert",
    startsAt: event ? new Date(event.startsAt).toISOString().slice(0, 16) : "",
    price: String(event?.price ?? ""),
    seatsAvailable: String(event?.seatsAvailable ?? ""),
  });
  const setField = (field: keyof typeof form, value: string) => setForm((current) => ({ ...current, [field]: value }));

  async function submit(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError("");
    try {
      await onSave({
        ...form,
        startsAt: new Date(form.startsAt).toISOString(),
        price: Number(form.price),
        seatsAvailable: Number(form.seatsAvailable),
      });
      onClose();
    } catch (issue) {
      setError(issue instanceof Error ? issue.message : "Unable to save this event.");
    } finally {
      setBusy(false);
    }
  }

  return <div className="modal-backdrop" onMouseDown={(e) => { if (e.target === e.currentTarget) onClose(); }}>
    <section className="modal-card" role="dialog" aria-modal="true" aria-labelledby="event-modal-title">
      <div className="modal-heading">
        <div><span className="eyebrow">{event ? "MAKE IT JUST RIGHT" : "PUT IT ON THE CALENDAR"}</span><h2 id="event-modal-title">{event ? "Edit event" : "Create an event"}</h2></div>
        <button className="icon-button" aria-label="Close dialog" onClick={onClose}><X size={19} /></button>
      </div>
      <form className="event-form" onSubmit={submit}>
        <div className="form-grid">
          <label><span>Event name</span><input required maxLength={150} value={form.name} onChange={(e) => setField("name", e.target.value)} placeholder="A night to remember" /></label>
          <label><span>Event code</span><input required maxLength={32} value={form.code} onChange={(e) => setField("code", e.target.value)} placeholder="NIGHT-001" /></label>
          <label><span>Venue</span><input required value={form.venue} onChange={(e) => setField("venue", e.target.value)} placeholder="The Grand Hall" /></label>
          <label><span>Category</span><select value={form.category} onChange={(e) => setField("category", e.target.value)}>{["concert", "conference", "sports", "theatre", "other"].map((item) => <option key={item}>{item}</option>)}</select></label>
          <label><span>Date & time</span><input required type="datetime-local" value={form.startsAt} onChange={(e) => setField("startsAt", e.target.value)} /></label>
          <label><span>Ticket price ($)</span><input required type="number" min="0" step="0.01" value={form.price} onChange={(e) => setField("price", e.target.value)} /></label>
          <label><span>Available seats</span><input required type="number" min="0" step="1" value={form.seatsAvailable} onChange={(e) => setField("seatsAvailable", e.target.value)} /></label>
        </div>
        {error && <p className="form-error" role="alert">{error}</p>}
        <div className="modal-actions"><button type="button" className="button button-outline" onClick={onClose}>Cancel</button><button className="button button-dark" disabled={busy}>{busy ? "Saving…" : event ? "Save changes" : "Create event"}<ArrowRight size={16} /></button></div>
      </form>
    </section>
  </div>;
}

function AddSeatsModal({ event, onClose, onSave }: { event: EventItem; onClose: () => void; onSave: (seats: number) => Promise<void> }) {
  const [seats, setSeats] = useState("25");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  async function submit(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError("");
    try { await onSave(Number(seats)); onClose(); }
    catch (issue) { setError(issue instanceof Error ? issue.message : "Unable to add seats."); }
    finally { setBusy(false); }
  }
  return <div className="modal-backdrop" onMouseDown={(e) => { if (e.target === e.currentTarget) onClose(); }}>
    <section className="modal-card compact-modal" role="dialog" aria-modal="true" aria-labelledby="seats-title">
      <div className="modal-heading"><div><span className="eyebrow">ROOM FOR MORE</span><h2 id="seats-title">Add seats</h2></div><button className="icon-button" aria-label="Close dialog" onClick={onClose}><X size={19} /></button></div>
      <p className="modal-description">Adding seats to <strong>{event.name}</strong>.</p>
      <form onSubmit={submit}><label><span>Number of seats</span><input type="number" min="1" step="1" required value={seats} onChange={(e) => setSeats(e.target.value)} /></label>
        {error && <p className="form-error" role="alert">{error}</p>}
        <div className="modal-actions"><button type="button" className="button button-outline" onClick={onClose}>Cancel</button><button className="button button-dark" disabled={busy}>{busy ? "Adding…" : "Add seats"}<Plus size={16} /></button></div>
      </form>
    </section>
  </div>;
}

export default function App() {
  const [token, setToken] = useState(() => localStorage.getItem("crowd-token") ?? "");
  const [user, setUser] = useState<User | null>(() => {
    const saved = localStorage.getItem("crowd-user");
    return saved ? JSON.parse(saved) as User : null;
  });
  const [view, setView] = useState<View>("discover");
  const [events, setEvents] = useState<EventItem[]>([]);
  const [bookings, setBookings] = useState<Booking[]>([]);
  const [loading, setLoading] = useState(false);
  const [notice, setNotice] = useState("");
  const [query, setQuery] = useState("");
  const [category, setCategory] = useState("");
  const [fromDate, setFromDate] = useState("");
  const [toDate, setToDate] = useState("");
  const [minPrice, setMinPrice] = useState("");
  const [maxPrice, setMaxPrice] = useState("");
  const [modalEvent, setModalEvent] = useState<EventItem | null | undefined>(undefined);
  const [seatsEvent, setSeatsEvent] = useState<EventItem | null>(null);

  const loadEvents = useCallback(async () => {
    if (!token) return;
    setLoading(true);
    const params = new URLSearchParams();
    if (query.trim()) params.set("q", query.trim());
    if (category) params.set("category", category);
    if (fromDate) params.set("from", new Date(`${fromDate}T00:00:00`).toISOString());
    if (toDate) params.set("to", new Date(`${toDate}T23:59:59.999`).toISOString());
    if (minPrice) params.set("minPrice", minPrice);
    if (maxPrice) params.set("maxPrice", maxPrice);
    try {
      const items = await apiRequest<EventItem[]>(`/api/events/search${params.size ? `?${params}` : ""}`, token);
      setEvents(items);
    } catch (error) {
      setNotice(error instanceof Error ? error.message : "Could not load events.");
    } finally {
      setLoading(false);
    }
  }, [token, query, category, fromDate, toDate, minPrice, maxPrice]);

  const loadBookings = useCallback(async () => {
    if (!token) return;
    const items = await apiRequest<Booking[]>("/api/bookings/me", token);
    setBookings(items);
  }, [token]);

  useEffect(() => { void loadEvents(); }, [loadEvents]);
  useEffect(() => {
    if (token && view === "bookings") void loadBookings().catch((error: unknown) => setNotice(error instanceof Error ? error.message : "Could not load bookings."));
  }, [token, view, loadBookings]);
  useEffect(() => {
    if (!notice) return;
    const timeout = window.setTimeout(() => setNotice(""), 3800);
    return () => window.clearTimeout(timeout);
  }, [notice]);

  const handleAuth = (result: AuthResponse) => {
    localStorage.setItem("crowd-token", result.token);
    localStorage.setItem("crowd-user", JSON.stringify(result.user));
    setToken(result.token);
    setUser(result.user);
  };
  const logout = () => {
    localStorage.removeItem("crowd-token");
    localStorage.removeItem("crowd-user");
    setToken("");
    setUser(null);
    setEvents([]);
    setBookings([]);
  };
  const book = async (event: EventItem, tickets: number) => {
    try {
      await apiRequest(`/api/events/${event.id}/book`, token, { method: "POST", body: JSON.stringify({ tickets }) });
      setNotice(`${tickets} ${tickets === 1 ? "ticket" : "tickets"} reserved for ${event.name}.`);
      await Promise.all([loadEvents(), view === "bookings" ? loadBookings() : Promise.resolve()]);
    } catch (error) { setNotice(error instanceof Error ? error.message : "Booking failed."); }
  };
  const cancelBooking = async (booking: Booking) => {
    try {
      await apiRequest(`/api/bookings/${booking.id}/cancel`, token, { method: "POST" });
      setNotice("Booking cancelled. Your seats are back.");
      await Promise.all([loadBookings(), loadEvents()]);
    } catch (error) { setNotice(error instanceof Error ? error.message : "Cancellation failed."); }
  };
  const saveEvent = async (input: EventInput) => {
    if (modalEvent) {
      await apiRequest(`/api/events/${modalEvent.id}`, token, { method: "PUT", body: JSON.stringify(input) });
      setNotice("Event updated.");
    } else {
      await apiRequest("/api/events", token, { method: "POST", body: JSON.stringify(input) });
      setNotice("Your event is on the calendar.");
    }
    await loadEvents();
  };
  const deleteEvent = async (event: EventItem) => {
    if (!window.confirm(`Delete “${event.name}”? This cannot be undone.`)) return;
    try {
      await apiRequest(`/api/events/${event.id}`, token, { method: "DELETE" });
      setNotice("Event deleted.");
      await loadEvents();
    } catch (error) { setNotice(error instanceof Error ? error.message : "Could not delete event."); }
  };
  const addSeats = async (seats: number) => {
    if (!seatsEvent) return;
    await apiRequest(`/api/events/${seatsEvent.id}/add-seats`, token, { method: "POST", body: JSON.stringify({ seats }) });
    setNotice(`${seats} seats added to ${seatsEvent.name}.`);
    await loadEvents();
  };
  const upcomingBookings = useMemo(() => bookings.filter((booking) => booking.status === "confirmed" && !isPast(booking)).length, [bookings]);

  if (!token || !user) return <div className="auth-page">
    <header className="site-header auth-header"><a className="brand" href="#"><span className="brand-mark"><Ticket size={19} /></span>crowd<span className="brand-dot">.</span></a><span className="header-note"><span className="live-dot" /> GOOD THINGS ARE HAPPENING</span></header>
    <main className="auth-layout">
      <section className="auth-story">
        <div className="story-kicker"><span className="sparkle-line" /> MAKE ROOM FOR THE UNEXPECTED</div>
        <h1>Life’s better<br />when it’s <span>live.</span></h1>
        <p>Find the nights you’ll talk about for years. From front-row singalongs to ideas that change everything.</p>
        <div className="story-stats"><div><strong>01</strong><span>Find your next thing</span></div><div><strong>02</strong><span>Bring your people</span></div><div><strong>03</strong><span>Make it a story</span></div></div>
        <div className="auth-floating-art"><EventArt category="concert" /><div className="floating-caption"><span className="live-dot" /> YOUR CITY, TONIGHT</div></div>
      </section>
      <AuthPanel onAuth={handleAuth} />
    </main>
    <footer className="site-footer"><span>© 2025 CROWD, INC.</span><span>MADE FOR THE MOMENTS THAT MATTER</span></footer>
  </div>;

  return <div className="app-shell">
    <header className="site-header">
      <a className="brand" href="#" onClick={(event) => { event.preventDefault(); setView("discover"); }}><span className="brand-mark"><Ticket size={19} /></span>crowd<span className="brand-dot">.</span></a>
      <nav className="main-nav" aria-label="Main navigation">
        <button className={view === "discover" ? "active" : ""} onClick={() => setView("discover")}><Compass size={16} /> Discover</button>
        <button className={view === "bookings" ? "active" : ""} onClick={() => setView("bookings")}><Ticket size={16} /> My bookings{upcomingBookings > 0 && <span className="nav-count">{upcomingBookings}</span>}</button>
      </nav>
      <div className="header-user"><span className="avatar">{user.name.slice(0, 1).toUpperCase()}</span><div className="user-name"><span>GOOD TO SEE YOU</span><strong>{user.name.split(" ")[0]}</strong></div><button className="logout-button" onClick={logout}>Sign out</button></div>
    </header>

    {view === "discover" ? <>
      <main>
        <section className="hero">
          <div className="hero-copy">
            <div className="hero-kicker"><span className="live-dot" /> THE CITY IS YOURS</div>
            <h1>Make a night<br />of <span>something.</span></h1>
            <p>Good shows. Great people. Stories you’ll keep telling. Find your next favorite thing, right here.</p>
            <a className="hero-link" href="#events">FIND YOUR NEXT PLAN <ArrowRight size={15} /></a>
          </div>
          <div className="hero-art">
            <EventArt category="concert" className="hero-illustration" />
            <div className="hero-sticker"><Sparkles size={15} /><span>THE BEST<br />NIGHTS START<br />WITH “WHY NOT?”</span></div>
            <div className="hero-index">CROWD / CITY GUIDE<br /><span>VOL. 01 — OPEN LATE</span></div>
            <div className="hero-art-caption">MAKE<br />MEMORIES<br /><span>NOT PLANS.</span></div>
          </div>
          <div className="hero-bottom-note"><span>SCROLL FOR THE GOOD STUFF</span><span className="scroll-mark" /></div>
        </section>

        <section className="events-section" id="events">
          <div className="section-heading">
            <div><div className="eyebrow"><span className="section-number">01</span> THE GOOD STUFF</div><h2>Find your <em>thing.</em></h2></div>
            <p className="section-description">A little out of the ordinary.<br />A lot worth showing up for.</p>
          </div>
          <div className="filters">
            <label className="search-field"><Search size={17} /><input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Try “jazz”, “downtown”, “Friday”…" aria-label="Search events" /><kbd>↵</kbd></label>
            <label className="select-field"><span>CATEGORY</span><select value={category} onChange={(e) => setCategory(e.target.value)}><option value="">All events</option>{["concert", "conference", "sports", "theatre", "other"].map((item) => <option key={item} value={item}>{item[0].toUpperCase() + item.slice(1)}</option>)}</select></label>
            <label className="date-field"><span>FROM</span><input type="date" value={fromDate} onChange={(e) => setFromDate(e.target.value)} aria-label="Events from date" /></label>
            <label className="date-field"><span>TO</span><input type="date" value={toDate} min={fromDate || undefined} onChange={(e) => setToDate(e.target.value)} aria-label="Events to date" /></label>
            <label className="price-field"><span>MIN $</span><div><input type="number" min="0" value={minPrice} onChange={(e) => setMinPrice(e.target.value)} placeholder="Any" aria-label="Minimum ticket price" /></div></label>
            <label className="price-field"><span>MAX $</span><div><input type="number" min={minPrice || "0"} value={maxPrice} onChange={(e) => setMaxPrice(e.target.value)} placeholder="Any" aria-label="Maximum ticket price" /></div></label>
            {(query || category || fromDate || toDate || minPrice || maxPrice) && <button className="clear-filter" onClick={() => { setQuery(""); setCategory(""); setFromDate(""); setToDate(""); setMinPrice(""); setMaxPrice(""); }}>Clear <X size={13} /></button>}
          </div>
          <div className="results-row"><span>{loading ? "FINDING YOUR NEXT PLAN…" : `${events.length.toString().padStart(2, "0")} UPCOMING ${events.length === 1 ? "EVENT" : "EVENTS"}`}</span><span>HANDPICKED FOR YOU <Sparkles size={13} /></span></div>
          {events.length ? <div className="event-grid">{events.map((event) => <EventCard key={event.id} event={event} admin={user.role === "admin"} onBook={book} onEdit={(item) => setModalEvent(item)} onDelete={deleteEvent} onAddSeats={setSeatsEvent} />)}</div> : <div className="empty-state"><div className="empty-icon"><Search size={21} /></div><h3>No plans found. Yet.</h3><p>Try a different search or clear a filter. Your next great night is out there.</p>{user.role === "admin" && <button className="button button-dark" onClick={() => setModalEvent(null)}>Create the first event <Plus size={16} /></button>}</div>}
          {user.role === "admin" && <button className="admin-add-button" onClick={() => setModalEvent(null)}><Plus size={16} /> Add an event</button>}
        </section>

        <section className="marquee-strip"><span>GO OUT</span><span className="marquee-star">✳</span><span>FEEL SOMETHING</span><span className="marquee-star">✳</span><span>DO IT AGAIN</span><span className="marquee-star">✳</span><span>GO OUT</span></section>
      </main>
    </> : <main className="bookings-page">
      <div className="booking-page-heading"><div><div className="eyebrow"><span className="section-number">02</span> THE PLANS YOU MADE</div><h1>Your <em>bookings.</em></h1><p>All the good stuff you’ve got coming up.</p></div><div className="booking-summary"><span>UP NEXT</span><strong>{upcomingBookings.toString().padStart(2, "0")}</strong><span>{upcomingBookings === 1 ? "GOOD NIGHT AHEAD" : "GOOD NIGHTS AHEAD"}</span></div></div>
      {bookings.length ? <div className="booking-list">{bookings.map((booking) => <BookingCard key={booking.id} booking={booking} onCancel={cancelBooking} />)}</div> : <div className="empty-state bookings-empty"><div className="empty-icon"><Ticket size={21} /></div><h3>Nothing on the calendar.</h3><p>That’s a blank canvas for a great night. Let’s find something worth showing up for.</p><button className="button button-dark" onClick={() => setView("discover")}>Explore events <ArrowRight size={16} /></button></div>}
      <button className="back-discover" onClick={() => setView("discover")}><ArrowRight size={15} /> BACK TO DISCOVER</button>
    </main>}

    <footer className="app-footer"><a className="brand footer-brand" href="#" onClick={(event) => { event.preventDefault(); setView("discover"); }}><span className="brand-mark"><Ticket size={16} /></span>crowd<span className="brand-dot">.</span></a><span>THE BEST STORIES HAPPEN OFF-SCREEN.</span><span>DESIGNED TO GET YOU OUT THERE <Sparkles size={13} /></span></footer>
    {notice && <div className="toast" role="status"><Check size={16} /> {notice}<button aria-label="Dismiss notification" onClick={() => setNotice("")}><X size={15} /></button></div>}
    {modalEvent !== undefined && <EventModal event={modalEvent} onClose={() => setModalEvent(undefined)} onSave={saveEvent} />}
    {seatsEvent && <AddSeatsModal event={seatsEvent} onClose={() => setSeatsEvent(null)} onSave={addSeats} />}
  </div>;
}
