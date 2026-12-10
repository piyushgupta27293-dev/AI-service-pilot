const path = require("path");
const crypto = require("crypto");
const express = require("express");
const session = require("express-session");
const cors = require("cors");
const bcrypt = require("bcryptjs");
const { initDatabase, queryOne, queryAll, runInsert, runUpdate } = require("./db");
const { diagnoseIssue } = require("./ai");

const PORT = Number(process.env.PORT || 8080);
const ADMIN_EMAIL = (process.env.SERVICEPILOT_ADMIN_EMAIL || "").trim().toLowerCase();
const ADMIN_PASSWORD = process.env.SERVICEPILOT_ADMIN_PASSWORD || "";
const SESSION_SECRET = process.env.SERVICEPILOT_SESSION_SECRET || crypto.randomBytes(32).toString("hex");
const configuredOrigins = (process.env.SERVICEPILOT_CORS_ALLOWED_ORIGINS || "")
  .split(",")
  .map((s) => s.trim())
  .filter(Boolean);

const vercelOrigins = [
  process.env.VERCEL_URL,
  process.env.VERCEL_PROJECT_PRODUCTION_URL
]
  .filter(Boolean)
  .map((host) => "https://" + host.replace(/^https?:\/\//i, "").replace(/\/+$/, ""));

const ALLOWED_ORIGINS = [
  ...new Set([
    ...configuredOrigins,
    ...vercelOrigins,
    "http://localhost:5500",
    "http://127.0.0.1:5500",
    "http://localhost:3000",
    "http://127.0.0.1:3000",
    "http://localhost:5173",
    "http://localhost:8080"
  ])
];

const ALLOWED_TRANSITIONS = {
  PENDING: ["IN_PROGRESS", "CANCELLED"],
  IN_PROGRESS: ["COMPLETED", "CANCELLED"],
  COMPLETION_REQUESTED: ["COMPLETED", "IN_PROGRESS"]
};

const DEFAULT_SERVICES = [
  { name: "Electrical", icon: "⚡", price: "₹299", basePrice: 299, description: "Switches, wiring, fans, MCB panels and lighting repairs." },
  { name: "Plumbing", icon: "🔧", price: "₹249", basePrice: 249, description: "Leaks, taps, pipes, drainage and bathroom fittings." },
  { name: "Home Cleaning", icon: "🧹", price: "₹499", basePrice: 499, description: "Deep cleaning for kitchens, bathrooms, sofas and homes." },
  { name: "AC Repair", icon: "❄", price: "₹399", basePrice: 399, description: "Servicing, filter cleaning, gas check and cooling problems." },
  { name: "Painting", icon: "🎨", price: "₹499", basePrice: 499, description: "Interior painting, waterproofing, touch-ups and wall care." },
  { name: "Appliance Repair", icon: "🛠", price: "₹349", basePrice: 349, description: "Repair support for refrigerators, washing machines & microwaves." }
];
const passwordResetCodes = new Map();

function formatUser(user) {
  return {
    id: user.id,
    name: user.name,
    email: user.email,
    phone: user.phone || null,
    avatar: user.avatar || null,
    role: user.role
  };
}

function formatBooking(row) {
  return {
    ...row,
    providerTrackingActive: Boolean(row.providerTrackingActive)
  };
}

function provisionAdmin() {
  if (!ADMIN_EMAIL || !ADMIN_PASSWORD) {
    console.log("Admin sign-in is disabled until SERVICEPILOT_ADMIN_EMAIL and SERVICEPILOT_ADMIN_PASSWORD are configured.");
    return;
  }
  if (ADMIN_PASSWORD.length < 12) {
    console.warn("Warning: SERVICEPILOT_ADMIN_PASSWORD should be at least 12 characters.");
  }
  const hash = bcrypt.hashSync(ADMIN_PASSWORD, 10);
  const existing = queryOne("SELECT * FROM users WHERE lower(email) = ?", [ADMIN_EMAIL]);
  if (existing) {
    runUpdate("UPDATE users SET passwordHash = ?, role = 'ADMIN' WHERE id = ?", [hash, existing.id]);
  } else {
    runInsert(
      "INSERT INTO users (name, email, passwordHash, role, createdAt) VALUES (?, ?, ?, 'ADMIN', ?)",
      ["ServicePilot Admin", ADMIN_EMAIL, hash, new Date().toISOString()]
    );
  }
  console.log(`Configured ServicePilot admin account for ${ADMIN_EMAIL}`);
}

function requireUser(req, res, next) {
  if (!req.session?.userId) {
    return res.status(401).json({ message: "Please sign in first." });
  }
  next();
}

function requireAdmin(req, res, next) {
  if (!req.session?.userId) {
    return res.status(401).json({ message: "Please sign in first." });
  }
  if (req.session.userRole !== "ADMIN") {
    return res.status(403).json({ message: "Admin access required." });
  }
  next();
}

async function createApp() {
  await initDatabase();
  provisionAdmin();

  const app = express();
  app.use(express.json({ limit: "6mb" }));
  app.use(cors({
    origin(origin, callback) {
      if (!origin || ALLOWED_ORIGINS.includes(origin)) return callback(null, true);
      console.error("Blocked CORS Origin:", origin);
      callback(new Error("Origin not allowed by CORS"));
    },
    credentials: true
  }));

  app.use(session({
    name: "SERVICEPILOT_SESSION",
    secret: SESSION_SECRET,
    resave: false,
    saveUninitialized: false,
    cookie: {
      httpOnly: true,
      secure: process.env.SESSION_COOKIE_SECURE === "true",
      sameSite: process.env.SESSION_COOKIE_SAME_SITE || "lax",
      maxAge: 7 * 24 * 60 * 60 * 1000
    }
  }));

  // Auth routes
  app.post("/api/auth/signup", (req, res) => {
    const name = String(req.body?.name || "").trim();
    const email = String(req.body?.email || "").trim().toLowerCase();
    const password = String(req.body?.password || "");

    if (!name || !email || password.length < 6) {
      return res.status(400).json({ message: "Name, valid email and 6+ char password are required." });
    }
    if (queryOne("SELECT id FROM users WHERE lower(email) = ?", [email])) {
      return res.status(409).json({ message: "An account with this email already exists." });
    }

    const hash = bcrypt.hashSync(password, 10);
    const id = runInsert(
      "INSERT INTO users (name, email, passwordHash, role, createdAt) VALUES (?, ?, ?, 'USER', ?)",
      [name, email, hash, new Date().toISOString()]
    );
    const user = queryOne("SELECT * FROM users WHERE id = ?", [id]);
    req.session.userId = user.id;
    req.session.userRole = user.role;
    res.status(201).json(formatUser(user));
  });

  app.post("/api/auth/login", (req, res) => {
    const email = String(req.body?.email || "").trim().toLowerCase();
    const password = String(req.body?.password || "");
    const user = queryOne("SELECT * FROM users WHERE lower(email) = ?", [email]);

    if (!user) {
      return res.status(401).json({ message: "Invalid email or password." });
    }
    if (user.role === "ADMIN" && (!ADMIN_EMAIL || ADMIN_EMAIL !== email)) {
      return res.status(403).json({ message: "Admin sign-in is currently disabled." });
    }
    if (!bcrypt.compareSync(password, user.passwordHash)) {
      return res.status(401).json({ message: "Invalid email or password." });
    }

    req.session.userId = user.id;
    req.session.userRole = user.role;
    res.json(formatUser(user));
  });

  app.post("/api/auth/forgot-password", (req, res) => {
    const email = String(req.body?.email || "").trim().toLowerCase();
    const user = queryOne("SELECT id, email FROM users WHERE lower(email) = ?", [email]);
    if (user) {
      const code = String(crypto.randomInt(0, 1_000_000)).padStart(6, "0");
      passwordResetCodes.set(email, { code, expiresAt: Date.now() + 15 * 60 * 1000 });
      console.info(`[password reset] One-time code for ${email}: ${code} (expires in 15 minutes)`);
    }
    res.json({ message: "If an account exists for that email, a reset code has been created. Check the backend window." });
  });

  app.post("/api/auth/reset-password", (req, res) => {
    const email = String(req.body?.email || "").trim().toLowerCase();
    const code = String(req.body?.code || "").trim();
    const password = String(req.body?.password || "");
    const reset = passwordResetCodes.get(email);
    if (password.length < 6 || !reset || reset.expiresAt < Date.now() || reset.code !== code) {
      if (reset && reset.expiresAt < Date.now()) passwordResetCodes.delete(email);
      return res.status(400).json({ message: "Reset code is invalid or expired. Request a new code." });
    }
    const user = queryOne("SELECT id FROM users WHERE lower(email) = ?", [email]);
    if (!user) return res.status(400).json({ message: "Reset code is invalid or expired. Request a new code." });
    runUpdate("UPDATE users SET passwordHash = ? WHERE id = ?", [bcrypt.hashSync(password, 10), user.id]);
    passwordResetCodes.delete(email);
    res.json({ message: "Password updated. You can sign in with your new password." });
  });

  app.post("/api/auth/logout", (req, res) => {
    req.session.destroy(() => res.status(204).end());
  });

  app.get("/api/auth/me", requireUser, (req, res) => {
    const user = queryOne("SELECT * FROM users WHERE id = ?", [req.session.userId]);
    if (!user) return res.status(401).json({ message: "Session user not found." });
    res.json(formatUser(user));
  });

  app.patch("/api/auth/:id/profile", requireUser, (req, res) => {
    const targetId = Number(req.params.id);
    if (req.session.userId !== targetId && req.session.userRole !== "ADMIN") {
      return res.status(403).json({ message: "You can only edit your own profile." });
    }
    const user = queryOne("SELECT * FROM users WHERE id = ?", [targetId]);
    if (!user) return res.status(404).json({ message: "User not found." });

    const name = String(req.body?.name || "").trim();
    if (!name) return res.status(400).json({ message: "Name is required." });
    const phone = req.body?.phone != null ? String(req.body.phone).trim() : user.phone;
    const avatar = req.body?.avatar ? String(req.body.avatar) : user.avatar;

    runUpdate("UPDATE users SET name = ?, phone = ?, avatar = ? WHERE id = ?", [name, phone, avatar, targetId]);
    res.json(formatUser(queryOne("SELECT * FROM users WHERE id = ?", [targetId])));
  });

  // Services catalog with live average rating
  app.get("/api/services", (req, res) => {
    const ratings = queryAll("SELECT service, AVG(rating) AS avgRating FROM bookings WHERE rating IS NOT NULL GROUP BY service");
    const ratingMap = new Map(ratings.map((r) => [r.service, Math.round(r.avgRating * 10) / 10]));
    res.json(DEFAULT_SERVICES.map((s) => ({
      ...s,
      rating: ratingMap.get(s.name) || 4.9
    })));
  });

  // Bookings
  app.post("/api/bookings", requireUser, (req, res) => {
    const { customerName, email, phone, service, date, timeSlot, address, description, latitude, longitude } = req.body || {};
    if (!customerName || !email || !phone || !service || !date || !timeSlot || !address) {
      return res.status(400).json({ message: "All required booking fields must be filled." });
    }

    const id = runInsert(
      `INSERT INTO bookings (userId, customerName, email, phone, service, date, timeSlot, address, description, latitude, longitude, status, providerTrackingActive, createdAt)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'PENDING', 0, ?)`,
      [
        req.session.userId,
        String(customerName).trim(),
        String(email).trim().toLowerCase(),
        String(phone).trim(),
        String(service).trim(),
        String(date).trim(),
        String(timeSlot).trim(),
        String(address).trim(),
        description ? String(description).trim() : null,
        latitude ?? null,
        longitude ?? null,
        new Date().toISOString()
      ]
    );
    res.status(201).json(formatBooking(queryOne("SELECT * FROM bookings WHERE id = ?", [id])));
  });

  app.get("/api/bookings", requireAdmin, (req, res) => {
    const rows = queryAll("SELECT * FROM bookings ORDER BY datetime(createdAt) DESC, id DESC");
    res.json(rows.map(formatBooking));
  });

  app.get("/api/bookings/user/:userId", requireUser, (req, res) => {
    const userId = Number(req.params.userId);
    if (req.session.userId !== userId && req.session.userRole !== "ADMIN") {
      return res.status(403).json({ message: "Access denied." });
    }
    const rows = queryAll("SELECT * FROM bookings WHERE userId = ? ORDER BY datetime(createdAt) DESC, id DESC", [userId]);
    res.json(rows.map(formatBooking));
  });

  app.patch("/api/bookings/:id", requireUser, (req, res) => {
    const id = Number(req.params.id);
    const booking = queryOne("SELECT * FROM bookings WHERE id = ?", [id]);
    if (!booking) return res.status(404).json({ message: "Booking not found." });

    const isAdmin = req.session.userRole === "ADMIN";
    if (!isAdmin && booking.userId !== req.session.userId) {
      return res.status(403).json({ message: "You cannot edit someone else's booking." });
    }
    if (!isAdmin && booking.status !== "PENDING") {
      return res.status(400).json({ message: "Only pending bookings can be edited by customers." });
    }

    const { customerName, email, phone, service, date, timeSlot, address, description, latitude, longitude } = req.body || {};
    runUpdate(
      `UPDATE bookings SET customerName = ?, email = ?, phone = ?, service = ?, date = ?, timeSlot = ?, address = ?, description = ?, latitude = ?, longitude = ? WHERE id = ?`,
      [
        String(customerName || booking.customerName).trim(),
        isAdmin && email ? String(email).trim().toLowerCase() : booking.email,
        String(phone || booking.phone).trim(),
        String(service || booking.service).trim(),
        String(date || booking.date).trim(),
        String(timeSlot || booking.timeSlot).trim(),
        String(address || booking.address).trim(),
        description != null ? String(description).trim() : booking.description,
        latitude ?? null,
        longitude ?? null,
        id
      ]
    );
    res.json(formatBooking(queryOne("SELECT * FROM bookings WHERE id = ?", [id])));
  });

  app.patch("/api/bookings/:id/status", requireAdmin, (req, res) => {
    const id = Number(req.params.id);
    const nextStatus = String(req.query.status || "");
    const booking = queryOne("SELECT * FROM bookings WHERE id = ?", [id]);
    if (!booking) return res.status(404).json({ message: "Booking not found." });

    const allowed = ALLOWED_TRANSITIONS[booking.status] || [];
    if (!allowed.includes(nextStatus)) {
      return res.status(400).json({ message: `Cannot move booking from ${booking.status} to ${nextStatus}` });
    }

    const completedAt = nextStatus === "COMPLETED" ? new Date().toISOString() : booking.completedAt;
    const clearTrack = nextStatus === "COMPLETED" || nextStatus === "CANCELLED";

    runUpdate(
      `UPDATE bookings SET status = ?, completedAt = ?,
       providerTrackingActive = CASE WHEN ? THEN 0 ELSE providerTrackingActive END,
       providerLatitude = CASE WHEN ? THEN NULL ELSE providerLatitude END,
       providerLongitude = CASE WHEN ? THEN NULL ELSE providerLongitude END,
       providerLocationUpdatedAt = CASE WHEN ? THEN NULL ELSE providerLocationUpdatedAt END
       WHERE id = ?`,
      [nextStatus, completedAt, clearTrack ? 1 : 0, clearTrack ? 1 : 0, clearTrack ? 1 : 0, clearTrack ? 1 : 0, id]
    );
    res.json(formatBooking(queryOne("SELECT * FROM bookings WHERE id = ?", [id])));
  });

  app.patch("/api/bookings/:id/completion-request", requireUser, (req, res) => {
    const id = Number(req.params.id);
    const booking = queryOne("SELECT * FROM bookings WHERE id = ?", [id]);
    if (!booking) return res.status(404).json({ message: "Booking not found." });
    if (booking.userId !== req.session.userId) return res.status(403).json({ message: "Access denied." });
    if (booking.status !== "IN_PROGRESS") {
      return res.status(400).json({ message: "Only in-progress bookings can be marked complete." });
    }
    runUpdate("UPDATE bookings SET status = 'COMPLETION_REQUESTED' WHERE id = ?", [id]);
    res.json(formatBooking(queryOne("SELECT * FROM bookings WHERE id = ?", [id])));
  });

  app.patch("/api/bookings/:id/rating", requireUser, (req, res) => {
    const id = Number(req.params.id);
    const booking = queryOne("SELECT * FROM bookings WHERE id = ?", [id]);
    if (!booking) return res.status(404).json({ message: "Booking not found." });
    if (booking.userId !== req.session.userId) return res.status(403).json({ message: "Access denied." });
    if (booking.status !== "COMPLETED") {
      return res.status(400).json({ message: "Only completed bookings can be rated." });
    }
    const rating = Number(req.body?.rating);
    if (!Number.isInteger(rating) || rating < 1 || rating > 5) {
      return res.status(400).json({ message: "Rating must be between 1 and 5." });
    }
    const reviewComment = req.body?.reviewComment ? String(req.body.reviewComment).trim().slice(0, 500) : null;
    runUpdate("UPDATE bookings SET rating = ?, reviewComment = ? WHERE id = ?", [rating, reviewComment, id]);
    res.json(formatBooking(queryOne("SELECT * FROM bookings WHERE id = ?", [id])));
  });

  app.patch("/api/bookings/:id/tracking", requireAdmin, (req, res) => {
    const id = Number(req.params.id);
    const booking = queryOne("SELECT * FROM bookings WHERE id = ?", [id]);
    if (!booking) return res.status(404).json({ message: "Booking not found." });
    if (booking.status === "COMPLETED" || booking.status === "CANCELLED") {
      return res.status(400).json({ message: "Cannot share location for closed bookings." });
    }
    const lat = Number(req.body?.latitude);
    const lng = Number(req.body?.longitude);
    if (Number.isNaN(lat) || Number.isNaN(lng)) {
      return res.status(400).json({ message: "Valid latitude and longitude are required." });
    }
    runUpdate(
      "UPDATE bookings SET providerTrackingActive = 1, providerLatitude = ?, providerLongitude = ?, providerLocationUpdatedAt = ? WHERE id = ?",
      [lat, lng, new Date().toISOString(), id]
    );
    res.json(formatBooking(queryOne("SELECT * FROM bookings WHERE id = ?", [id])));
  });

  app.delete("/api/bookings/:id/tracking", requireAdmin, (req, res) => {
    const id = Number(req.params.id);
    const booking = queryOne("SELECT * FROM bookings WHERE id = ?", [id]);
    if (!booking) return res.status(404).json({ message: "Booking not found." });
    runUpdate(
      "UPDATE bookings SET providerTrackingActive = 0, providerLatitude = NULL, providerLongitude = NULL, providerLocationUpdatedAt = NULL WHERE id = ?",
      [id]
    );
    res.json(formatBooking(queryOne("SELECT * FROM bookings WHERE id = ?", [id])));
  });

  // Contact & AI
  app.post("/api/contact", (req, res) => {
    const { name, email, subject, message } = req.body || {};
    if (!name || !email || !subject || !message) {
      return res.status(400).json({ message: "Please complete all contact form fields." });
    }
    const id = runInsert(
      "INSERT INTO contact_messages (name, email, subject, message, createdAt) VALUES (?, ?, ?, ?, ?)",
      [String(name).trim(), String(email).trim().toLowerCase(), String(subject).trim(), String(message).trim(), new Date().toISOString()]
    );
    res.status(201).json(queryOne("SELECT * FROM contact_messages WHERE id = ?", [id]));
  });

  app.get("/api/health", (req, res) => {
    res.json({ status: "ok", backend: "node-express-sqlite" });
  });

  app.post("/api/ai/chat", (req, res) => {
    res.json(diagnoseIssue(req.body?.message));
  });

  // Serve frontend static files
  const frontendDir = path.resolve(__dirname, "..", "frontend");
  app.use(express.static(frontendDir));
  app.get("/", (req, res) => {
    res.sendFile(path.join(frontendDir, "index.html"));
  });

  return app;
}

if (require.main === module) {
  createApp()
    .then((app) => {
      app.listen(PORT, "0.0.0.0", () => {
        console.log(`ServicePilot AI (Node.js + Express + SQLite) running at http://localhost:${PORT}`);
      });
    })
    .catch((err) => {
      console.error("Failed to start ServicePilot Node server:", err);
      process.exit(1);
    });
}

module.exports = { createApp };
