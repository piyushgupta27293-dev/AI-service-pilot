const API = (
  window.SERVICEPILOT_API_URL ||
  (location.protocol === "file:" || !location.hostname
    ? "http://localhost:8080/api"
    : (location.hostname === "localhost" || location.hostname === "127.0.0.1") && location.port && location.port !== "8080"
      ? `${location.protocol}//${location.hostname}:8080/api`
      : "/api")
).replace(/\/$/, "");

const USER_KEY = "servicepilot_user";
const RECENT_BOOKING_KEY = "servicepilot_recent_booking";
const THEME_KEY = "servicepilot_theme";
const NOTIFS_KEY = "servicepilot_notifications";

const locationWatchers = new Map();
const locationUpdateTimes = new Map();
const seenStatusMap = new Map();

const DEFAULT_SERVICES = [
  { name: "Electrical", icon: "⚡", price: "₹299", basePrice: 299, rating: 4.9, description: "Switches, wiring, fans, MCB panels and lighting repairs." },
  { name: "Plumbing", icon: "🔧", price: "₹249", basePrice: 249, rating: 4.8, description: "Leaks, taps, pipes, drainage and bathroom fittings." },
  { name: "Home Cleaning", icon: "🧹", price: "₹499", basePrice: 499, rating: 4.9, description: "Deep cleaning for kitchens, bathrooms, sofas and homes." },
  { name: "AC Repair", icon: "❄", price: "₹399", basePrice: 399, rating: 4.9, description: "Servicing, filter cleaning, gas check and cooling problems." },
  { name: "Painting", icon: "🎨", price: "₹499", basePrice: 499, rating: 4.8, description: "Interior painting, waterproofing, touch-ups and wall care." },
  { name: "Appliance Repair", icon: "🛠", price: "₹349", basePrice: 349, rating: 4.8, description: "Repair support for refrigerators, washing machines & microwaves." }
];

let services = [...DEFAULT_SERVICES];

const $ = (id) => document.getElementById(id);
const currentUser = () => JSON.parse(localStorage.getItem(USER_KEY) || "null");
const escapeHtml = (value) => String(value ?? "").replace(/[&<>"']/g, (char) => ({
  "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#039;"
}[char]));

function serviceIcon(name) {
  return services.find((s) => s.name === name)?.icon || "⌂";
}

function formatDate(value) {
  if (!value) return "";
  const date = new Date(`${value}T00:00:00`);
  return Number.isNaN(date.getTime()) ? value : date.toLocaleDateString("en-IN", { day: "2-digit", month: "short", year: "numeric" });
}

function formatDateTime(value) {
  if (!value) return "";
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? value : date.toLocaleString("en-IN", {
    day: "2-digit", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit"
  });
}

function hasLocation(booking) {
  return booking.latitude != null && booking.longitude != null;
}

function mapEmbed(latitude, longitude, title) {
  const lat = Number(latitude);
  const lng = Number(longitude);
  const delta = 0.008;
  return `<iframe title="${escapeHtml(title)}" loading="lazy" src="https://www.openstreetmap.org/export/embed.html?bbox=${lng - delta}%2C${lat - delta}%2C${lng + delta}%2C${lat + delta}&layer=mapnik&marker=${lat}%2C${lng}"></iframe>`;
}

function directionsUrl(booking) {
  return `https://www.openstreetmap.org/directions?engine=fossgis_osrm_car&route=${booking.providerLatitude}%2C${booking.providerLongitude}%3B${booking.latitude}%2C${booking.longitude}`;
}

/* Theme */
function initTheme() {
  const saved = localStorage.getItem(THEME_KEY) || "light";
  document.documentElement.setAttribute("data-theme", saved);
  updateThemeButton(saved);
  $("themeToggle")?.addEventListener("click", () => {
    const current = document.documentElement.getAttribute("data-theme") === "dark" ? "dark" : "light";
    const next = current === "dark" ? "light" : "dark";
    document.documentElement.setAttribute("data-theme", next);
    localStorage.setItem(THEME_KEY, next);
    updateThemeButton(next);
  });
}

function updateThemeButton(theme) {
  const btn = $("themeToggle");
  if (btn) btn.textContent = theme === "dark" ? "☀" : "🌙";
}

/* Notifications */
function getNotifications() {
  try { return JSON.parse(localStorage.getItem(NOTIFS_KEY) || "[]"); }
  catch { return []; }
}

function addNotification(text) {
  const list = getNotifications();
  list.unshift({ text, time: new Date().toISOString(), unread: true });
  localStorage.setItem(NOTIFS_KEY, JSON.stringify(list.slice(0, 15)));
  renderNotifications();
}

function renderNotifications() {
  const user = currentUser();
  const wrap = $("notifWrap");
  if (!wrap) return;
  wrap.hidden = !user;
  if (!user) return;
  const list = getNotifications();
  const unreadCount = list.filter((item) => item.unread).length;
  const badge = $("notifBadge");
  badge.hidden = unreadCount === 0;
  badge.textContent = String(unreadCount);
  $("notifList").innerHTML = list.length
    ? list.map((item) => `<div class="notif-item">${escapeHtml(item.text)}<small>${escapeHtml(formatDateTime(item.time))}</small></div>`).join("")
    : `<p class="notif-empty">No new updates yet.</p>`;
}

const LOCAL_DB_KEY = "servicepilot_local_db";
let backendOfflineMode = false;

function getLocalDb() {
  try {
    const raw = JSON.parse(localStorage.getItem(LOCAL_DB_KEY) || "null");
    if (raw && Array.isArray(raw.users) && Array.isArray(raw.bookings)) return raw;
  } catch { /* ignore */ }
  return { nextUserId: 1, nextBookingId: 1, sessionUserId: null, users: [], bookings: [], contacts: [] };
}

function saveLocalDb(db) {
  localStorage.setItem(LOCAL_DB_KEY, JSON.stringify(db));
}

function showOfflineBanner() {
  backendOfflineMode = true;
  if ($("offlineBanner")) return;
  const banner = document.createElement("div");
  banner.id = "offlineBanner";
  banner.className = "offline-banner";
  banner.innerHTML = `
    <div>
      <strong>Browser Demo Mode:</strong> Backend server (port 8080) is currently off, so data is saved in this browser. Start <code>start-node.bat</code> or <code>start-java.bat</code> for the SQLite/H2 database.
    </div>
    <div class="offline-banner-actions">
      <button type="button" id="demoAdminBtn">Demo Admin View</button>
      <button type="button" id="retryBackendBtn">Retry Backend</button>
      <button type="button" id="dismissOfflineBtn" aria-label="Dismiss">×</button>
    </div>
  `;
  const header = document.querySelector(".topbar");
  header?.insertAdjacentElement("afterend", banner);
  $("retryBackendBtn")?.addEventListener("click", async () => {
    try {
      const res = await fetch(`${API}/services`, { credentials: "include" });
      if (res.ok) {
        hideOfflineBanner();
        toast("Connected to backend on port 8080!");
        loadServices();
        if (location.hash === "#dashboard") renderDashboard();
      }
    } catch {
      toast("Backend still offline on port 8080. Run start-node.bat or start-java.bat.");
    }
  });
  $("demoAdminBtn")?.addEventListener("click", () => {
    const db = getLocalDb();
    let admin = db.users.find((u) => u.role === "ADMIN");
    if (!admin) {
      admin = { id: db.nextUserId++, name: "ServicePilot Admin", email: "admin@servicepilot.local", password: "", phone: null, avatar: null, role: "ADMIN" };
      db.users.push(admin);
    }
    db.sessionUserId = admin.id;
    saveLocalDb(db);
    localStorage.setItem(USER_KEY, JSON.stringify({ id: admin.id, name: admin.name, email: admin.email, phone: null, avatar: null, role: "ADMIN" }));
    updateNavbar();
    renderNotifications();
    location.hash = "#dashboard";
    toast("Demo Admin mode active — open Admin Panel from sidebar");
  });
  $("dismissOfflineBtn")?.addEventListener("click", () => banner.remove());
}

function hideOfflineBanner() {
  backendOfflineMode = false;
  $("offlineBanner")?.remove();
}

function localFallbackApi(path, options = {}) {
  showOfflineBanner();
  if (path === "/auth/forgot-password" || path === "/auth/reset-password") {
    throw new Error("Password reset needs the backend. Start start-windows-local.bat, start-node.bat, or start-java.bat first.");
  }
  const method = (options.method || "GET").toUpperCase();
  const body = options.body ? JSON.parse(options.body) : {};
  const db = getLocalDb();
  const cleanUser = (u) => ({ id: u.id, name: u.name, email: u.email, phone: u.phone || null, avatar: u.avatar || null, role: u.role || "USER" });

  if (path === "/auth/signup" && method === "POST") {
    const email = String(body.email || "").trim().toLowerCase();
    if (!body.name || !email || String(body.password || "").length < 6) {
      throw new Error("Name, valid email and 6+ char password are required.");
    }
    if (db.users.some((u) => u.email === email)) {
      throw new Error("An account with this email already exists.");
    }
    const user = {
      id: db.nextUserId++,
      name: String(body.name).trim(),
      email,
      password: String(body.password),
      phone: null,
      avatar: null,
      role: "USER"
    };
    db.users.push(user);
    db.sessionUserId = user.id;
    saveLocalDb(db);
    return cleanUser(user);
  }

  if (path === "/auth/login" && method === "POST") {
    const email = String(body.email || "").trim().toLowerCase();
    const user = db.users.find((u) => u.email === email);
    if (!user || user.password !== String(body.password || "")) {
      throw new Error("Invalid email or password.");
    }
    db.sessionUserId = user.id;
    saveLocalDb(db);
    return cleanUser(user);
  }

  if (path === "/auth/logout" && method === "POST") {
    db.sessionUserId = null;
    saveLocalDb(db);
    return null;
  }

  if (path === "/auth/me" && method === "GET") {
    const activeId = db.sessionUserId || currentUser()?.id;
    const user = db.users.find((u) => u.id === activeId);
    if (!user) throw new Error("Not signed in.");
    return cleanUser(user);
  }

  const profileMatch = path.match(/^\/auth\/(\d+)\/profile$/);
  if (profileMatch && method === "PATCH") {
    const id = Number(profileMatch[1]);
    const user = db.users.find((u) => u.id === id);
    if (!user) throw new Error("User not found.");
    user.name = String(body.name || user.name).trim();
    user.phone = body.phone != null ? String(body.phone).trim() : user.phone;
    if (body.avatar) user.avatar = body.avatar;
    saveLocalDb(db);
    return cleanUser(user);
  }

  if (path === "/services" && method === "GET") {
    return [...DEFAULT_SERVICES];
  }

  if (path === "/bookings" && method === "POST") {
    const activeUser = currentUser();
    if (!activeUser) throw new Error("Please sign in first.");
    const booking = {
      id: db.nextBookingId++,
      userId: activeUser.id,
      customerName: body.customerName,
      email: body.email,
      phone: body.phone,
      service: body.service,
      date: body.date,
      timeSlot: body.timeSlot,
      address: body.address,
      description: body.description || null,
      latitude: body.latitude ?? null,
      longitude: body.longitude ?? null,
      status: "PENDING",
      providerTrackingActive: false,
      providerLatitude: null,
      providerLongitude: null,
      providerLocationUpdatedAt: null,
      rating: null,
      reviewComment: null,
      createdAt: new Date().toISOString(),
      completedAt: null
    };
    db.bookings.unshift(booking);
    saveLocalDb(db);
    return booking;
  }

  const userBookingsMatch = path.match(/^\/bookings\/user\/(\d+)$/);
  if (userBookingsMatch && method === "GET") {
    const uid = Number(userBookingsMatch[1]);
    return db.bookings.filter((b) => b.userId === uid);
  }

  if (path === "/bookings" && method === "GET") {
    return db.bookings;
  }

  const editBookingMatch = path.match(/^\/bookings\/(\d+)$/);
  if (editBookingMatch && method === "PATCH") {
    const id = Number(editBookingMatch[1]);
    const booking = db.bookings.find((b) => b.id === id);
    if (!booking) throw new Error("Booking not found.");
    Object.assign(booking, {
      customerName: body.customerName || booking.customerName,
      phone: body.phone || booking.phone,
      service: body.service || booking.service,
      date: body.date || booking.date,
      timeSlot: body.timeSlot || booking.timeSlot,
      address: body.address || booking.address,
      description: body.description ?? booking.description,
      latitude: body.latitude ?? booking.latitude,
      longitude: body.longitude ?? booking.longitude
    });
    saveLocalDb(db);
    return booking;
  }

  const rateMatch = path.match(/^\/bookings\/(\d+)\/rating$/);
  if (rateMatch && method === "PATCH") {
    const id = Number(rateMatch[1]);
    const booking = db.bookings.find((b) => b.id === id);
    if (!booking) throw new Error("Booking not found.");
    booking.rating = body.rating;
    booking.reviewComment = body.reviewComment || null;
    saveLocalDb(db);
    return booking;
  }

  const statusMatch = path.match(/^\/bookings\/(\d+)\/status\?status=([A-Z_]+)$/);
  if (statusMatch && method === "PATCH") {
    const id = Number(statusMatch[1]);
    const nextStatus = statusMatch[2];
    const booking = db.bookings.find((b) => b.id === id);
    if (!booking) throw new Error("Booking not found.");
    booking.status = nextStatus;
    if (nextStatus === "COMPLETED") {
      booking.completedAt = new Date().toISOString();
      booking.providerTrackingActive = false;
    } else if (nextStatus === "CANCELLED") {
      booking.providerTrackingActive = false;
    }
    saveLocalDb(db);
    return booking;
  }

  const completionMatch = path.match(/^\/bookings\/(\d+)\/completion-request$/);
  if (completionMatch && method === "PATCH") {
    const id = Number(completionMatch[1]);
    const booking = db.bookings.find((b) => b.id === id);
    if (!booking) throw new Error("Booking not found.");
    booking.status = "COMPLETION_REQUESTED";
    saveLocalDb(db);
    return booking;
  }

  const trackingMatch = path.match(/^\/bookings\/(\d+)\/tracking$/);
  if (trackingMatch && method === "PATCH") {
    const id = Number(trackingMatch[1]);
    const booking = db.bookings.find((b) => b.id === id);
    if (!booking) throw new Error("Booking not found.");
    booking.providerTrackingActive = true;
    booking.providerLatitude = body.latitude;
    booking.providerLongitude = body.longitude;
    booking.providerLocationUpdatedAt = new Date().toISOString();
    saveLocalDb(db);
    return booking;
  }
  if (trackingMatch && method === "DELETE") {
    const id = Number(trackingMatch[1]);
    const booking = db.bookings.find((b) => b.id === id);
    if (!booking) throw new Error("Booking not found.");
    booking.providerTrackingActive = false;
    booking.providerLatitude = null;
    booking.providerLongitude = null;
    booking.providerLocationUpdatedAt = null;
    saveLocalDb(db);
    return booking;
  }

  if (path === "/contact" && method === "POST") {
    db.contacts.push({ ...body, createdAt: new Date().toISOString() });
    saveLocalDb(db);
    return { status: "saved" };
  }

  if (path === "/ai/chat" && method === "POST") {
    return getLocalAIResponse(body.message || "");
  }

  throw new Error("Backend server on port 8080 is required for this action.");
}

/* API helper */
async function api(path, options = {}) {
  let response;
  try {
    response = await fetch(API + path, {
      ...options,
      credentials: "include",
      headers: { "Content-Type": "application/json", ...(options.headers || {}) }
    });
    if (backendOfflineMode) hideOfflineBanner();
  } catch {
    return localFallbackApi(path, options);
  }
  const text = await response.text();
  let data = null;
  try { data = text ? JSON.parse(text) : null; } catch { data = text; }
  if (!response.ok) {
    const message = typeof data === "string"
      ? data
      : data?.detail || data?.message || data?.error || data?.title || "Something went wrong";
    throw new Error(message);
  }
  return data;
}

/* Toast & form helpers */
function toast(message) {
  const element = $("toast");
  element.textContent = message;
  element.classList.add("show");
  clearTimeout(window.toastTimer);
  window.toastTimer = setTimeout(() => element.classList.remove("show"), 3400);
}

function showInlineError(form, message) {
  let error = form.querySelector(".form-error");
  if (!error) {
    error = document.createElement("div");
    error.className = "form-error";
    form.insertBefore(error, form.querySelector(".full-button") || null);
  }
  error.textContent = message;
  error.classList.add("show");
  form.classList.add("shake");
  setTimeout(() => form.classList.remove("shake"), 420);
}

function setSubmitLoading(form, loading, text) {
  const button = form.querySelector('button[type="submit"]');
  if (!button) return;
  button.disabled = loading;
  button.classList.toggle("is-loading", loading);
  button.innerHTML = loading ? `<span class="button-spinner"></span>${text}` : `${text} <span>→</span>`;
}

/* Services */
async function loadServices() {
  try {
    const remote = await api("/services");
    if (Array.isArray(remote) && remote.length) services = remote;
  } catch {
    services = [...DEFAULT_SERVICES];
  }
  renderServices();
}

function renderServices(filter = "") {
  const query = filter.trim().toLowerCase();
  const list = services.filter((s) =>
    !query || `${s.name} ${s.description}`.toLowerCase().includes(query)
  );

  $("serviceGrid").innerHTML = list.length ? list.map((service) => `
    <article class="service-card">
      <div class="service-card-top">
        <div class="service-icon">${service.icon}</div>
        <span class="service-rating-pill">★ ${service.rating || "4.9"}</span>
      </div>
      <h3>${escapeHtml(service.name)}</h3>
      <p>${escapeHtml(service.description)}</p>
      <footer>
        <strong>From ${escapeHtml(service.price)}</strong>
        <button type="button" class="book-service" data-service="${escapeHtml(service.name)}">Book now →</button>
      </footer>
    </article>
  `).join("") : `<div class="empty-state full"><h3>No matching services</h3><p>Try searching for Electrical, Plumbing, Cleaning or AC Repair.</p></div>`;

  const select = $("bookingService");
  if (select && select.options.length <= 1) {
    select.insertAdjacentHTML("beforeend", services.map((s) => `<option value="${escapeHtml(s.name)}">${escapeHtml(s.name)} (${escapeHtml(s.price)})</option>`).join(""));
  }

  document.querySelectorAll(".book-service").forEach((button) => {
    button.addEventListener("click", () => {
      $("bookingService").value = button.dataset.service;
      updateBookingEstimate();
      location.hash = "#booking";
    });
  });
}

function updateBookingEstimate() {
  const selected = $("bookingService")?.value;
  const found = services.find((s) => s.name === selected);
  const el = $("bookingEstimatePrice");
  if (el) el.textContent = found ? `Starting from ${found.price}` : "Select a service";
}

/* Navigation */
function navigate() {
  const page = location.hash.replace("#", "") || "home";
  document.querySelectorAll(".page").forEach((section) => section.classList.toggle("active", section.id === page));
  document.querySelectorAll(".topbar nav a").forEach((link) => link.classList.toggle("active", link.dataset.page === page));
  $("navbarMenu").classList.remove("show");
  if (page === "dashboard") renderDashboard();
  if (page === "booking") setDefaultBooking();
  updateNavbar();
  renderNotifications();
  window.scrollTo({ top: 0, behavior: "smooth" });
}

function updateNavbar() {
  const user = currentUser();
  if (user) {
    $("navActions").innerHTML = `<span class="welcome">Hi, ${escapeHtml(user.name.split(" ")[0])}</span><button class="button button-primary" id="navLogout" style="height:40px">Logout</button>`;
    $("navLogout").addEventListener("click", logout);
  } else {
    $("navActions").innerHTML = `<a class="button-outline" href="#login">Login</a><a class="button button-primary" href="#signup" style="height:40px">Sign up</a>`;
  }
}

function setDefaultBooking() {
  const user = currentUser();
  if (user && !$("bookingName").value) $("bookingName").value = user.name;
  if (user?.phone && !$("bookingPhone").value) $("bookingPhone").value = user.phone;
  const today = new Date();
  const local = new Date(today.getTime() - today.getTimezoneOffset() * 60000).toISOString().split("T")[0];
  $("bookingDate").min = local;
  if (!$("bookingDate").value) $("bookingDate").value = local;
  updateBookingEstimate();
}

/* Location Picker */
function setupLocation() {
  const button = $("useLocation");
  if (!button) return;
  button.addEventListener("click", () => {
    if (!navigator.geolocation) return toast("Location is not supported by this browser");
    button.disabled = true;
    button.textContent = "Locating...";
    navigator.geolocation.getCurrentPosition((position) => {
      const lat = position.coords.latitude;
      const lng = position.coords.longitude;
      $("bookingLatitude").value = lat;
      $("bookingLongitude").value = lng;
      $("mapPreview").innerHTML = mapEmbed(lat, lng, "Selected service location");
      button.disabled = false;
      button.textContent = "✓ Location added";
      toast("Your GPS location was added");
    }, () => {
      button.disabled = false;
      button.textContent = "⌖ Use my location";
      toast("Unable to access location. Please allow location permission.");
    }, { enableHighAccuracy: true, timeout: 10000 });
  });
}

/* Auth */
function showAuthSuccess(user) {
  let modal = $("authSuccess");
  if (!modal) {
    modal = document.createElement("div");
    modal.id = "authSuccess";
    modal.className = "auth-success";
    document.body.appendChild(modal);
  }
  modal.innerHTML = `
    <div class="auth-success-card">
      <div class="success-ring"><span>✓</span></div>
      <span class="eyebrow">Account ready</span>
      <h2>Welcome, ${escapeHtml(user.name.split(" ")[0])}!</h2>
      <p>Your ServicePilot AI account has been created.</p>
      <button type="button" class="button button-primary full-button" id="continueDashboard">Open dashboard <span>→</span></button>
    </div>
  `;
  requestAnimationFrame(() => modal.classList.add("show"));
  $("continueDashboard").addEventListener("click", () => {
    modal.classList.remove("show");
    setTimeout(() => modal.remove(), 250);
    location.hash = "#dashboard";
  });
}

async function submitSignup(event) {
  event.preventDefault();
  const form = event.target;
  const password = $("signupPassword").value;
  if (password !== $("confirmPassword").value) return showInlineError(form, "Passwords do not match.");
  if (password.length < 6) return showInlineError(form, "Password must contain at least 6 characters.");
  setSubmitLoading(form, true, "Creating account...");
  try {
    const user = await api("/auth/signup", {
      method: "POST",
      body: JSON.stringify({
        name: $("signupName").value.trim(),
        email: $("signupEmail").value.trim(),
        password
      })
    });
    localStorage.setItem(USER_KEY, JSON.stringify(user));
    form.reset();
    updateNavbar();
    renderNotifications();
    showAuthSuccess(user);
  } catch (error) {
    showInlineError(form, error.message);
  } finally {
    setSubmitLoading(form, false, "Create account");
  }
}

async function submitLogin(event) {
  event.preventDefault();
  const form = event.target;
  setSubmitLoading(form, true, "Signing in...");
  try {
    const user = await api("/auth/login", {
      method: "POST",
      body: JSON.stringify({
        email: $("loginEmail").value.trim(),
        password: $("loginPassword").value
      })
    });
    localStorage.setItem(USER_KEY, JSON.stringify(user));
    form.reset();
    updateNavbar();
    renderNotifications();
    toast("Welcome back");
    location.hash = "#dashboard";
  } catch (error) {
    showInlineError(form, error.message);
  } finally {
    setSubmitLoading(form, false, "Sign in");
  }
}

async function requestPasswordReset(event) {
  event.preventDefault();
  const form = event.target;
  setSubmitLoading(form, true, "Requesting code...");
  try {
    await api("/auth/forgot-password", {
      method: "POST",
      body: JSON.stringify({ email: $("resetEmail").value.trim() })
    });
    $("resetPasswordForm").hidden = false;
    toast("If the account exists, check the backend window for its reset code.");
  } catch (error) {
    showInlineError(form, error.message);
  } finally {
    setSubmitLoading(form, false, "Request reset code");
  }
}

async function submitPasswordReset(event) {
  event.preventDefault();
  const form = event.target;
  setSubmitLoading(form, true, "Saving password...");
  try {
    await api("/auth/reset-password", {
      method: "POST",
      body: JSON.stringify({
        email: $("resetEmail").value.trim(),
        code: $("resetCode").value.trim(),
        password: $("resetNewPassword").value
      })
    });
    form.reset();
    $("forgotPasswordForm").reset();
    form.hidden = true;
    location.hash = "#login";
    toast("Password updated. Sign in with your new password.");
  } catch (error) {
    showInlineError(form, error.message);
  } finally {
    setSubmitLoading(form, false, "Save new password");
  }
}

async function logout() {
  let logoutError = null;
  try { await api("/auth/logout", { method: "POST" }); }
  catch (error) { logoutError = error; }
  localStorage.removeItem(USER_KEY);
  updateNavbar();
  renderNotifications();
  if (logoutError) toast(`Signed out on this device.`);
  else toast("You have been logged out");
  location.hash = "#login";
}

/* Profile Editor */
function showProfileEditor() {
  const user = currentUser();
  if (!user) return toast("Please login to edit your profile");
  let modal = $("profileEditor");
  if (!modal) {
    modal = document.createElement("div");
    modal.id = "profileEditor";
    modal.className = "profile-editor";
    document.body.appendChild(modal);
  }
  modal.innerHTML = `
    <form class="profile-editor-card" id="profileEditorForm">
      <button type="button" class="profile-editor-close" id="closeProfileEditor" aria-label="Close">×</button>
      <span class="eyebrow">Your profile</span>
      <h2>Edit personal details</h2>
      <label class="profile-photo-picker">
        <span class="profile-preview ${user.avatar ? "has-photo" : ""}" id="profilePreview">${user.avatar ? `<img src="${escapeHtml(user.avatar)}" alt="Profile preview">` : escapeHtml(user.name.charAt(0).toUpperCase())}</span>
        <span><strong>Change photo</strong><small>JPG or PNG, under 3 MB</small></span>
        <input type="file" id="profilePhoto" accept="image/jpeg,image/png,image/webp">
      </label>
      <label>Full name<input id="profileEditName" maxlength="80" required value="${escapeHtml(user.name)}"></label>
      <label>Phone number<input id="profileEditPhone" maxlength="20" value="${escapeHtml(user.phone || "")}" placeholder="+91 98765 43210"></label>
      <button type="submit" class="button button-primary full-button" id="saveProfile">Save changes <span>→</span></button>
    </form>
  `;
  requestAnimationFrame(() => modal.classList.add("show"));
  $("closeProfileEditor").addEventListener("click", () => modal.classList.remove("show"));
  let avatar = user.avatar || null;
  $("profilePhoto").addEventListener("change", (event) => {
    const file = event.target.files[0];
    if (!file) return;
    if (!["image/jpeg", "image/png", "image/webp"].includes(file.type)) return toast("Please choose a JPG, PNG or WebP image");
    if (file.size > 3 * 1024 * 1024) return toast("Image must be smaller than 3 MB");
    const reader = new FileReader();
    reader.onload = () => {
      avatar = reader.result;
      $("profilePreview").classList.add("has-photo");
      $("profilePreview").innerHTML = `<img src="${escapeHtml(avatar)}" alt="Profile preview">`;
    };
    reader.readAsDataURL(file);
  });
  $("profileEditorForm").addEventListener("submit", async (event) => {
    event.preventDefault();
    const button = $("saveProfile");
    button.disabled = true;
    button.textContent = "Saving...";
    try {
      const updated = await api(`/auth/${user.id}/profile`, {
        method: "PATCH",
        body: JSON.stringify({
          name: $("profileEditName").value.trim(),
          phone: $("profileEditPhone").value.trim(),
          avatar
        })
      });
      localStorage.setItem(USER_KEY, JSON.stringify(updated));
      modal.classList.remove("show");
      updateNavbar();
      renderDashboard();
      toast("Profile updated successfully");
    } catch (error) {
      showInlineError(event.target, error.message);
    } finally {
      button.disabled = false;
      button.innerHTML = "Save changes <span>→</span>";
    }
  });
}

/* Bookings */
async function submitBooking(event) {
  event.preventDefault();
  const user = currentUser();
  if (!user) {
    toast("Please login before booking");
    location.hash = "#login";
    return;
  }
  const form = event.target;
  setSubmitLoading(form, true, "Confirming booking...");
  try {
    const booking = await api("/bookings", {
      method: "POST",
      body: JSON.stringify({
        customerName: $("bookingName").value.trim(),
        email: user.email,
        phone: $("bookingPhone").value.trim(),
        service: $("bookingService").value,
        date: $("bookingDate").value,
        timeSlot: $("bookingTime").value,
        address: $("bookingAddress").value.trim(),
        description: $("bookingDescription").value.trim(),
        latitude: $("bookingLatitude").value ? Number($("bookingLatitude").value) : null,
        longitude: $("bookingLongitude").value ? Number($("bookingLongitude").value) : null
      })
    });
    localStorage.setItem(RECENT_BOOKING_KEY, JSON.stringify(booking));
    addNotification(`Booking SP-${String(booking.id).padStart(5, "0")} (${booking.service}) confirmed.`);
    form.reset();
    $("mapPreview").textContent = 'Click "Use my location" to preview your map pin';
    $("bookingLatitude").value = "";
    $("bookingLongitude").value = "";
    showBookingSuccess(booking);
  } catch (error) {
    showInlineError(form, error.message);
  } finally {
    setSubmitLoading(form, false, "Confirm booking");
  }
}

function showBookingSuccess(booking) {
  let modal = $("bookingSuccess");
  if (!modal) {
    modal = document.createElement("div");
    modal.id = "bookingSuccess";
    modal.className = "booking-success";
    document.body.appendChild(modal);
  }
  modal.innerHTML = `
    <div class="success-card" role="dialog" aria-modal="true" aria-label="Booking confirmed">
      <div class="success-ring"><span>✓</span></div>
      <span class="eyebrow">Booking confirmed</span>
      <h2>Your service is booked!</h2>
      <p>We have received your request and will keep you updated.</p>
      <div class="success-details">
        <div><small>Service</small><strong>${escapeHtml(booking.service)}</strong></div>
        <div><small>Booking ID</small><strong>SP-${String(booking.id).padStart(5, "0")}</strong></div>
        <div><small>Date &amp; time</small><strong>${escapeHtml(booking.date)} · ${escapeHtml(booking.timeSlot)}</strong></div>
      </div>
      <button class="button button-primary full-button" type="button" id="viewMyBookings">View my bookings <span>→</span></button>
    </div>
  `;
  requestAnimationFrame(() => modal.classList.add("show"));
  $("viewMyBookings").addEventListener("click", () => {
    modal.classList.remove("show");
    setTimeout(() => modal.remove(), 260);
    location.hash = "#dashboard";
  });
}

/* Customer Dashboard */
async function renderDashboard() {
  const user = currentUser();
  if (!user) {
    $("profileName").textContent = "Guest";
    $("profileEmail").textContent = "Please sign in";
    $("editProfile").hidden = true;
    $("dashboardLogout").hidden = true;
    $("userMetrics").hidden = true;
    $("completedHistory").hidden = true;
    $("adminLink").hidden = true;
    $("bookingList").innerHTML = `<div class="empty-state"><div class="empty-icon">⌂</div><h3>Your dashboard is ready</h3><p>Sign in to view booking details, track service progress and manage your profile.</p><a class="button button-primary" href="#login">Sign in <span>→</span></a> <a class="button button-ghost" href="#signup">Create account</a></div>`;
    return;
  }

  $("editProfile").hidden = false;
  $("dashboardLogout").hidden = false;
  $("userMetrics").hidden = false;
  $("profileAvatar").classList.toggle("has-photo", Boolean(user.avatar));
  if (user.avatar) $("profileAvatar").innerHTML = `<img src="${escapeHtml(user.avatar)}" alt="${escapeHtml(user.name)}">`;
  else $("profileAvatar").textContent = user.name.charAt(0).toUpperCase();
  $("profileName").textContent = user.name;
  $("profileEmail").textContent = user.email;
  $("adminLink").hidden = user.role !== "ADMIN";

  let recent = null;
  try {
    recent = JSON.parse(localStorage.getItem(RECENT_BOOKING_KEY) || "null");
    let bookings = await api(`/bookings/user/${user.id}`);
    if (recent && recent.userId === user.id && !bookings.some((b) => b.id === recent.id)) {
      bookings = [recent, ...bookings];
    }

    bookings.forEach((b) => {
      const prev = seenStatusMap.get(b.id);
      if (prev && prev !== b.status) {
        addNotification(`Booking SP-${String(b.id).padStart(5, "0")} status changed to ${b.status}.`);
      }
      seenStatusMap.set(b.id, b.status);
    });

    $("totalBookings").textContent = bookings.length;
    $("pendingBookings").textContent = bookings.filter((b) => b.status === "PENDING").length;
    $("completedBookings").textContent = bookings.filter((b) => b.status === "COMPLETED").length;

    const completed = bookings.filter((b) => b.status === "COMPLETED");
    const history = $("completedHistory");
    if (completed.length) {
      history.hidden = false;
      $("completedCountBadge").textContent = `${completed.length} ${completed.length === 1 ? "service" : "services"}`;
      $("completedList").innerHTML = completed.map((booking) => `
        <article class="completed-item">
          <div class="completed-icon">${serviceIcon(booking.service)}</div>
          <div>
            <h4>${escapeHtml(booking.service)} ${booking.rating ? `· ${"★".repeat(booking.rating)}` : ""}</h4>
            <p>SP-${String(booking.id).padStart(5, "0")} · ${escapeHtml(booking.address)}</p>
          </div>
          <div class="completed-time">
            <small>Completed</small>
            <strong>${booking.completedAt ? formatDateTime(booking.completedAt) : "Completed"}</strong>
          </div>
        </article>
      `).join("");
    } else {
      history.hidden = true;
    }

    $("bookingList").innerHTML = bookings.length ? bookings.map((booking) => `
      <article class="booking-item">
        <div class="booking-main">
          <div class="booking-icon">${serviceIcon(booking.service)}</div>
          <div><h3>${escapeHtml(booking.service)}</h3><p>Booking ID: <b>SP-${String(booking.id).padStart(5, "0")}</b></p></div>
        </div>
        <div class="booking-details">
          <div><small>Date</small><strong>${formatDate(booking.date)}</strong></div>
          <div><small>Time</small><strong>${escapeHtml(booking.timeSlot)}</strong></div>
          <div><small>Address</small><strong>${escapeHtml(booking.address)}</strong></div>
          ${booking.phone ? `<div><small>Phone</small><strong>${escapeHtml(booking.phone)}</strong></div>` : ""}
          ${booking.description ? `<div class="booking-description"><small>Service details</small><strong>${escapeHtml(booking.description)}</strong></div>` : ""}
          ${booking.rating ? `<div class="booking-rating-badge">Your Rating: <strong>${"★".repeat(booking.rating)}${"☆".repeat(5 - booking.rating)}</strong> ${booking.reviewComment ? `— "${escapeHtml(booking.reviewComment)}"` : ""}</div>` : ""}
        </div>
        <span class="status ${booking.status}">${booking.status}</span>
        ${renderUserLocation(booking)}
        <div class="booking-actions">
          ${booking.status === "PENDING" ? `<button class="button button-ghost" type="button" data-edit-booking="${booking.id}">Edit booking</button>` : ""}
          ${booking.status === "IN_PROGRESS" ? `<button class="button button-primary" type="button" data-request-completion="${booking.id}">Mark service complete</button>` : ""}
          ${booking.status === "COMPLETED" && !booking.rating ? `<button class="button button-ghost" type="button" data-rate-booking="${booking.id}">★ Rate Service</button>` : ""}
          ${booking.status === "COMPLETION_REQUESTED" ? `<span class="tracking-indicator">Waiting for admin confirmation</span>` : ""}
          ${booking.providerTrackingActive ? `<span class="tracking-indicator"><i></i> Professional location sharing</span>` : ""}
        </div>
      </article>
    `).join("") : `<div class="empty-state"><div class="empty-icon">⌂</div><h3>No bookings yet</h3><p>Choose a trusted expert and your booking will appear here.</p><a class="button button-primary" href="#booking">Book a service <span>→</span></a></div>`;

    document.querySelectorAll("[data-edit-booking]").forEach((btn) => {
      btn.addEventListener("click", () => showBookingEditor(bookings.find((item) => item.id === Number(btn.dataset.editBooking))));
    });
    document.querySelectorAll("[data-request-completion]").forEach((btn) => {
      btn.addEventListener("click", requestBookingCompletion);
    });
    document.querySelectorAll("[data-rate-booking]").forEach((btn) => {
      btn.addEventListener("click", () => showRatingModal(bookings.find((item) => item.id === Number(btn.dataset.rateBooking))));
    });
  } catch (error) {
    if (recent && recent.userId === user.id) {
      $("totalBookings").textContent = "—";
      $("pendingBookings").textContent = "—";
      $("completedBookings").textContent = "—";
      $("completedHistory").hidden = true;
      $("bookingList").innerHTML = `
        <div class="offline-booking-note">
          <strong>Showing the latest booking saved on this browser.</strong>
          <p>Reconnect to the backend to load your full booking history and make changes.</p>
          <button type="button" class="button button-ghost" id="retryBookings">Try again</button>
        </div>`;
    } else {
      $("bookingList").innerHTML = `<div class="empty-state"><div class="empty-icon">!</div><h3>Could not load bookings</h3><p>${escapeHtml(error.message)}</p><button type="button" class="button button-ghost" id="retryBookings">Try again</button></div>`;
    }
    $("retryBookings")?.addEventListener("click", renderDashboard);
  }
}

async function requestBookingCompletion(event) {
  const button = event.currentTarget;
  button.disabled = true;
  try {
    await api(`/bookings/${button.dataset.requestCompletion}/completion-request`, { method: "PATCH" });
    toast("Completion sent to the admin for confirmation");
    await renderDashboard();
  } catch (error) {
    toast(error.message);
    button.disabled = false;
  }
}

function showRatingModal(booking) {
  if (!booking) return;
  let modal = $("ratingModal");
  if (!modal) {
    modal = document.createElement("div");
    modal.id = "ratingModal";
    modal.className = "profile-editor";
    document.body.appendChild(modal);
  }
  let selectedRating = 5;
  modal.innerHTML = `
    <form class="profile-editor-card" id="ratingForm">
      <button type="button" class="profile-editor-close" id="closeRatingModal" aria-label="Close">×</button>
      <span class="eyebrow">Booking SP-${String(booking.id).padStart(5, "0")}</span>
      <h2>Rate ${escapeHtml(booking.service)}</h2>
      <div class="star-picker" id="starPicker">
        ${[1, 2, 3, 4, 5].map((n) => `<button type="button" class="active" data-star="${n}">★</button>`).join("")}
      </div>
      <label>Your feedback (optional)
        <textarea id="ratingComment" maxlength="500" placeholder="How was the technician's work and punctuality?"></textarea>
      </label>
      <button type="submit" class="button button-primary full-button" id="submitRatingBtn">Submit review <span>→</span></button>
    </form>
  `;
  requestAnimationFrame(() => modal.classList.add("show"));
  $("closeRatingModal").addEventListener("click", () => modal.classList.remove("show"));
  modal.querySelectorAll("[data-star]").forEach((btn) => {
    btn.addEventListener("click", () => {
      selectedRating = Number(btn.dataset.star);
      modal.querySelectorAll("[data-star]").forEach((s) => {
        s.classList.toggle("active", Number(s.dataset.star) <= selectedRating);
      });
    });
  });
  $("ratingForm").addEventListener("submit", async (e) => {
    e.preventDefault();
    const submitBtn = $("submitRatingBtn");
    submitBtn.disabled = true;
    try {
      await api(`/bookings/${booking.id}/rating`, {
        method: "PATCH",
        body: JSON.stringify({
          rating: selectedRating,
          reviewComment: $("ratingComment").value.trim()
        })
      });
      modal.classList.remove("show");
      toast("Thank you for rating the service!");
      await renderDashboard();
    } catch (error) {
      showInlineError(e.target, error.message);
      submitBtn.disabled = false;
    }
  });
}

function renderUserLocation(booking) {
  const hasProvider = booking.providerTrackingActive && booking.providerLatitude != null && booking.providerLongitude != null;
  const map = hasProvider
    ? mapEmbed(booking.providerLatitude, booking.providerLongitude, "Professional's shared location")
    : hasLocation(booking) ? mapEmbed(booking.latitude, booking.longitude, "Your service location") : "";
  if (!map && !booking.providerTrackingActive) return "";
  return `
    <div class="booking-location-panel">
      <div class="booking-location-heading">
        <strong>${hasProvider ? "Professional's last shared location" : booking.providerTrackingActive ? "Waiting for professional's location" : "Your service location"}</strong>
        <small>${hasProvider ? `Last update: ${formatDateTime(booking.providerLocationUpdatedAt)}` : booking.providerTrackingActive ? "Location sharing is on; waiting for the next update." : "Location pin saved with your booking."}</small>
      </div>
      ${map ? `<div class="booking-live-map">${map}</div>` : ""}
      ${hasProvider && hasLocation(booking) ? `<a class="map-directions-link" href="${directionsUrl(booking)}" target="_blank" rel="noopener noreferrer">Open route to your address ↗</a>` : ""}
      ${!hasProvider && hasLocation(booking) ? `<a class="map-directions-link" href="https://www.openstreetmap.org/?mlat=${booking.latitude}&mlon=${booking.longitude}#map=16/${booking.latitude}/${booking.longitude}" target="_blank" rel="noopener noreferrer">Open service location ↗</a>` : ""}
    </div>`;
}

function showBookingEditor(booking, isAdmin = false) {
  if (!booking || (!isAdmin && booking.status !== "PENDING")) return;
  let modal = $("bookingEditor");
  if (!modal) {
    modal = document.createElement("div");
    modal.id = "bookingEditor";
    modal.className = "profile-editor";
    document.body.appendChild(modal);
  }
  const serviceOptions = services.map((s) => `<option value="${escapeHtml(s.name)}" ${booking.service === s.name ? "selected" : ""}>${escapeHtml(s.name)}</option>`).join("");
  const timeOptions = ["09:00 AM - 12:00 PM", "12:00 PM - 03:00 PM", "03:00 PM - 06:00 PM", "06:00 PM - 09:00 PM"]
    .map((time) => `<option ${booking.timeSlot === time ? "selected" : ""}>${time}</option>`).join("");
  const today = new Date();
  const minDate = new Date(today.getTime() - today.getTimezoneOffset() * 60000).toISOString().split("T")[0];
  modal.innerHTML = `
    <form class="profile-editor-card booking-editor-card" id="bookingEditorForm">
      <button type="button" class="profile-editor-close" id="closeBookingEditor" aria-label="Close">×</button>
      <span class="eyebrow">Booking SP-${String(booking.id).padStart(5, "0")}</span>
      <h2>Correct booking details</h2>
      <div class="booking-editor-grid">
        <label>Full name<input id="editBookingName" maxlength="80" required value="${escapeHtml(booking.customerName)}"></label>
        <label>Phone number<input id="editBookingPhone" maxlength="20" required value="${escapeHtml(booking.phone || "")}"></label>
        ${isAdmin ? `<label class="full">Contact email<input id="editBookingEmail" type="email" required value="${escapeHtml(booking.email)}"></label>` : ""}
        <label>Service<select id="editBookingService" required>${serviceOptions}</select></label>
        <label>Date<input id="editBookingDate" type="date" min="${minDate}" required value="${escapeHtml(booking.date)}"></label>
        <label class="full">Time slot<select id="editBookingTime" required>${timeOptions}</select></label>
        <label class="full">Full service address<textarea id="editBookingAddress" maxlength="500" required>${escapeHtml(booking.address)}</textarea></label>
        <label class="full">Problem details<textarea id="editBookingDescription" maxlength="1000">${escapeHtml(booking.description || "")}</textarea></label>
      </div>
      <div class="booking-location-panel editor-location-panel">
        <div class="booking-location-heading"><strong>Map location</strong><small>Update the pin if the service address changed.</small></div>
        <div class="booking-live-map" id="editBookingMap">${hasLocation(booking) ? mapEmbed(booking.latitude, booking.longitude, "Current booking location") : `<div class="admin-no-map">No exact location saved</div>`}</div>
        <button class="location-button" type="button" id="editBookingUseLocation">⌖ Update to my current location</button>
      </div>
      <input type="hidden" id="editBookingLatitude" value="${booking.latitude ?? ""}">
      <input type="hidden" id="editBookingLongitude" value="${booking.longitude ?? ""}">
      <button type="submit" class="button button-primary full-button" id="saveBookingEdit">Save booking changes <span>→</span></button>
    </form>`;
  requestAnimationFrame(() => modal.classList.add("show"));
  $("closeBookingEditor").addEventListener("click", () => modal.classList.remove("show"));
  $("editBookingUseLocation").addEventListener("click", () => {
    const button = $("editBookingUseLocation");
    if (!navigator.geolocation) return toast("Location is not supported by this browser");
    button.disabled = true;
    navigator.geolocation.getCurrentPosition((position) => {
      const { latitude, longitude } = position.coords;
      $("editBookingLatitude").value = latitude;
      $("editBookingLongitude").value = longitude;
      $("editBookingMap").innerHTML = mapEmbed(latitude, longitude, "Updated booking location");
      button.disabled = false;
      toast("Booking map pin updated");
    }, () => {
      button.disabled = false;
      toast("Unable to access location. Please allow location permission.");
    }, { enableHighAccuracy: true, timeout: 10000 });
  });
  $("bookingEditorForm").addEventListener("submit", async (event) => {
    event.preventDefault();
    const button = $("saveBookingEdit");
    button.disabled = true;
    try {
      await api(`/bookings/${booking.id}`, {
        method: "PATCH",
        body: JSON.stringify({
          customerName: $("editBookingName").value.trim(),
          email: isAdmin ? $("editBookingEmail").value.trim() : currentUser().email,
          phone: $("editBookingPhone").value.trim(),
          service: $("editBookingService").value,
          date: $("editBookingDate").value,
          timeSlot: $("editBookingTime").value,
          address: $("editBookingAddress").value.trim(),
          description: $("editBookingDescription").value.trim(),
          latitude: $("editBookingLatitude").value ? Number($("editBookingLatitude").value) : null,
          longitude: $("editBookingLongitude").value ? Number($("editBookingLongitude").value) : null
        })
      });
      modal.classList.remove("show");
      if (isAdmin) await renderAdmin();
      else await renderDashboard();
      toast("Booking details updated");
    } catch (error) {
      showInlineError(event.target, error.message);
    } finally {
      button.disabled = false;
    }
  });
}

/* Admin Panel */
async function renderAdmin() {
  const user = currentUser();
  if (!user || user.role !== "ADMIN") return;
  try {
    const bookings = await api("/bookings");
    const previousBookings = window.adminBookingsCache || [];
    const previousStatuses = new Map(previousBookings.map((b) => [b.id, b.status]));
    const newCompletionRequests = bookings.filter((b) =>
      b.status === "COMPLETION_REQUESTED" && previousStatuses.get(b.id) !== "COMPLETION_REQUESTED"
    );
    window.adminBookingsCache = bookings;

    $("adminTotal").textContent = bookings.length;
    $("adminPending").textContent = bookings.filter((i) => i.status === "PENDING").length;
    $("adminInProgress").textContent = bookings.filter((i) => i.status === "IN_PROGRESS").length;
    $("adminAwaiting").textContent = bookings.filter((i) => i.status === "COMPLETION_REQUESTED").length;
    $("adminCompleted").textContent = bookings.filter((i) => i.status === "COMPLETED").length;
    $("adminCancelled").textContent = bookings.filter((i) => i.status === "CANCELLED").length;

    renderAdminCompletedBookings(bookings);
    applyAdminFilters();
    if (newCompletionRequests.length) {
      const count = newCompletionRequests.length;
      toast(`${count} customer ${count === 1 ? "marked a service" : "marked services"} complete. Please confirm.`);
    }
  } catch (error) {
    $("adminBookings").innerHTML = `<div class="empty-state"><div class="empty-icon">!</div><h3>Could not load bookings</h3><p>${escapeHtml(error.message)}</p><button type="button" class="button button-ghost" id="retryAdminBookings">Try again</button></div>`;
    $("retryAdminBookings")?.addEventListener("click", renderAdmin);
  }
}

function renderAdminCompletedBookings(bookings) {
  const completed = bookings
    .filter((b) => b.status === "COMPLETED")
    .sort((a, b) => new Date(b.completedAt || b.createdAt) - new Date(a.completedAt || a.createdAt));
  $("adminCompletedCount").textContent = `${completed.length} ${completed.length === 1 ? "booking" : "bookings"}`;
  $("adminCompletedBookings").innerHTML = completed.length ? completed.map((booking) => `
    <article class="completed-item">
      <div class="completed-icon">${serviceIcon(booking.service)}</div>
      <div class="admin-completed-summary">
        <h4>${escapeHtml(booking.service)} · SP-${String(booking.id).padStart(5, "0")}</h4>
        <p>${escapeHtml(booking.customerName)} · ${escapeHtml(booking.address)}</p>
        <small>Completed ${escapeHtml(formatDateTime(booking.completedAt) || "date not recorded")}</small>
      </div>
      <button type="button" class="admin-detail-button" data-completed-detail="${booking.id}">View booking</button>
    </article>
  `).join("") : `<div class="empty-state"><p>Completed services will be saved here.</p></div>`;

  document.querySelectorAll("[data-completed-detail]").forEach((btn) => {
    btn.addEventListener("click", () => showAdminDetails(Number(btn.dataset.completedDetail)));
  });
}

function renderAdminStatusOptions(status) {
  const statuses = [
    ["PENDING", "Pending"],
    ["IN_PROGRESS", "In progress"],
    ["COMPLETION_REQUESTED", "Awaiting confirmation"],
    ["COMPLETED", "Completed"],
    ["CANCELLED", "Cancelled"]
  ];
  const actions = {
    PENDING: [["IN_PROGRESS", "Start servicing"], ["CANCELLED", "Cancel booking"]],
    IN_PROGRESS: [["COMPLETED", "Complete service"], ["CANCELLED", "Cancel booking"]],
    COMPLETION_REQUESTED: [["COMPLETED", "Confirm completion"], ["IN_PROGRESS", "Reopen service"]],
    COMPLETED: [],
    CANCELLED: []
  };
  const statusOptions = statuses.map(([value, label]) =>
    `<option value="${value}"${value === status ? " selected" : ""} disabled>${label}</option>`
  ).join("");
  const actionOptions = (actions[status] || []).map(([value, label]) =>
    `<option value="${value}">${label}</option>`
  ).join("");
  return `<optgroup label="Booking status">${statusOptions}</optgroup>${actionOptions ? `<optgroup label="Available actions">${actionOptions}</optgroup>` : ""}`;
}

function applyAdminFilters() {
  const bookings = window.adminBookingsCache || [];
  const query = ($("adminSearch")?.value || "").trim().toLowerCase();
  const status = $("adminFilter")?.value || "OPEN";
  const filtered = bookings.filter((booking) => {
    const matchesStatus = status === "ALL"
      || (status === "OPEN" && booking.status !== "COMPLETED" && booking.status !== "CANCELLED")
      || booking.status === status;
    const haystack = `${booking.id} ${booking.customerName} ${booking.email} ${booking.phone || ""} ${booking.service} ${booking.address}`.toLowerCase();
    return matchesStatus && (!query || haystack.includes(query));
  });

  if (!filtered.length) {
    $("adminBookings").innerHTML = `<div class="empty-state"><div class="empty-icon">⌕</div><h3>No bookings found</h3><p>Try a different search or status filter.</p></div>`;
    return;
  }

  $("adminBookings").innerHTML = filtered.map((booking) => `
    <article class="admin-booking-card ${booking.status.toLowerCase()}">
      <div class="admin-card-top">
        <div class="admin-service">
          <span class="admin-service-icon">${serviceIcon(booking.service)}</span>
          <div><small>SP-${String(booking.id).padStart(5, "0")}</small><h3>${escapeHtml(booking.service)}</h3></div>
        </div>
        <span class="status ${booking.status}">${booking.status}</span>
      </div>
      <div class="admin-card-details">
        <div><small>Customer</small><strong>${escapeHtml(booking.customerName)}</strong><span>${escapeHtml(booking.email)}</span></div>
        <div><small>Phone</small><strong>${escapeHtml(booking.phone || "Not provided")}</strong></div>
        <div><small>Date &amp; time</small><strong>${formatDate(booking.date)}</strong><span>${escapeHtml(booking.timeSlot)}</span></div>
        <div><small>Customer service location</small><strong>${escapeHtml(booking.address)}</strong>${hasLocation(booking) ? `<span>${Number(booking.latitude).toFixed(4)}, ${Number(booking.longitude).toFixed(4)}</span>` : "<span>No map location</span>"}</div>
      </div>
      ${booking.description ? `<p class="admin-description"><b>Problem:</b> ${escapeHtml(booking.description)}</p>` : ""}
      <div class="admin-card-footer">
        <button type="button" class="admin-detail-button" data-detail="${booking.id}">View details</button>
        <button type="button" class="admin-detail-button" data-edit-admin="${booking.id}">Edit details</button>
        ${booking.status !== "COMPLETED" && booking.status !== "CANCELLED" ? `<button type="button" class="tracking-toggle ${booking.providerTrackingActive ? "sharing" : ""}" data-tracking="${booking.id}">${booking.providerTrackingActive ? "Stop location sharing" : "Start location sharing"}</button>` : ""}
        <label class="admin-status-control"><span>Action</span><select class="status-select" data-id="${booking.id}" aria-label="Booking action">
          ${renderAdminStatusOptions(booking.status)}
        </select></label>
      </div>
    </article>
  `).join("");

  document.querySelectorAll(".status-select").forEach((s) => s.addEventListener("change", updateAdminStatus));
  document.querySelectorAll("[data-detail]").forEach((b) => b.addEventListener("click", () => showAdminDetails(Number(b.dataset.detail))));
  document.querySelectorAll("[data-edit-admin]").forEach((b) => b.addEventListener("click", () => {
    showBookingEditor(bookings.find((item) => item.id === Number(b.dataset.editAdmin)), true);
  }));
  document.querySelectorAll("[data-tracking]").forEach((b) => b.addEventListener("click", () => toggleProviderTracking(Number(b.dataset.tracking))));
}

async function updateAdminStatus(event) {
  const select = event.target;
  const booking = (window.adminBookingsCache || []).find((item) => item.id === Number(select.dataset.id));
  const previousStatus = booking?.status;
  select.disabled = true;
  try {
    await api(`/bookings/${select.dataset.id}/status?status=${select.value}`, { method: "PATCH" });
    if (select.value === "COMPLETED" || select.value === "CANCELLED") stopLocalLocationWatch(Number(select.dataset.id));
    const labels = { IN_PROGRESS: "service started", COMPLETED: "service completed and saved", CANCELLED: "booking cancelled" };
    toast(labels[select.value] || "booking updated");
    await renderAdmin();
    await renderDashboard();
  } catch (error) {
    if (previousStatus) select.value = previousStatus;
    toast(error.message);
  } finally {
    select.disabled = false;
  }
}

function stopLocalLocationWatch(id) {
  const watchId = locationWatchers.get(id);
  if (watchId != null) navigator.geolocation.clearWatch(watchId);
  locationWatchers.delete(id);
  locationUpdateTimes.delete(id);
}

async function toggleProviderTracking(id) {
  const booking = (window.adminBookingsCache || []).find((item) => item.id === id);
  if (!booking) return;
  if (booking.providerTrackingActive) {
    stopLocalLocationWatch(id);
    try {
      await api(`/bookings/${id}/tracking`, { method: "DELETE" });
      toast("Professional location sharing stopped");
      await renderAdmin();
    } catch (error) {
      toast(error.message);
    }
    return;
  }
  if (!navigator.geolocation) return toast("Location is not supported by this browser");
  if (!window.isSecureContext && location.hostname !== "localhost" && location.hostname !== "127.0.0.1") {
    return toast("GPS sharing requires HTTPS or localhost");
  }
  navigator.geolocation.getCurrentPosition(async (position) => {
    try {
      await sendProviderLocation(id, position);
      const watchId = navigator.geolocation.watchPosition(async (nextPosition) => {
        const lastUpdate = locationUpdateTimes.get(id) || 0;
        if (Date.now() - lastUpdate < 15000) return;
        try {
          await sendProviderLocation(id, nextPosition);
        } catch (error) {
          stopLocalLocationWatch(id);
          toast(`Location update stopped: ${error.message}`);
        }
      }, (error) => {
        stopLocalLocationWatch(id);
        toast(`Location sharing stopped: ${error.message || "GPS is unavailable"}`);
      }, { enableHighAccuracy: true, maximumAge: 10000, timeout: 20000 });
      locationWatchers.set(id, watchId);
      toast("Professional location sharing started");
      await renderAdmin();
    } catch (error) {
      toast(error.message);
    }
  }, (error) => {
    toast(`Unable to start GPS sharing: ${error.message || "Location permission was denied"}`);
  }, { enableHighAccuracy: true, timeout: 15000 });
}

async function sendProviderLocation(id, position) {
  await api(`/bookings/${id}/tracking`, {
    method: "PATCH",
    body: JSON.stringify({ latitude: position.coords.latitude, longitude: position.coords.longitude })
  });
  locationUpdateTimes.set(id, Date.now());
}

function showAdminDetails(id) {
  const booking = (window.adminBookingsCache || []).find((item) => item.id === id);
  if (!booking) return;
  let modal = $("adminDetails");
  if (!modal) {
    modal = document.createElement("div");
    modal.id = "adminDetails";
    modal.className = "admin-details";
    document.body.appendChild(modal);
  }
  const providerMap = booking.providerLatitude != null && booking.providerLongitude != null
    ? `<section><small>Professional's last shared location</small>${mapEmbed(booking.providerLatitude, booking.providerLongitude, "Professional's shared location")}</section>`
    : "";
  const map = hasLocation(booking) || providerMap
    ? `<div class="location-map-pair">${hasLocation(booking) ? `<section><small>Customer service location</small>${mapEmbed(booking.latitude, booking.longitude, "Customer's saved service location")}</section>` : `<div class="admin-no-map">No exact customer location was shared</div>`}${providerMap}</div>`
    : `<div class="admin-no-map">No exact customer location was shared</div>`;

  modal.innerHTML = `
    <div class="admin-details-card" role="dialog" aria-modal="true">
      <button type="button" class="profile-editor-close" id="closeAdminDetails">×</button>
      <span class="eyebrow">Booking SP-${String(booking.id).padStart(5, "0")}</span>
      <h2>${escapeHtml(booking.service)}</h2>
      <span class="status ${booking.status}">${booking.status}</span>
      <div class="admin-details-grid">
        <div><small>Customer</small><strong>${escapeHtml(booking.customerName)}</strong></div>
        <div><small>Email</small><strong>${escapeHtml(booking.email)}</strong></div>
        <div><small>Phone</small><strong>${escapeHtml(booking.phone || "Not provided")}</strong></div>
        <div><small>Scheduled</small><strong>${formatDate(booking.date)} · ${escapeHtml(booking.timeSlot)}</strong></div>
        <div class="full"><small>Full address</small><strong>${escapeHtml(booking.address)}</strong></div>
        <div class="full"><small>Problem details</small><strong>${escapeHtml(booking.description || "No extra details")}</strong></div>
      </div>
      <div class="admin-details-map ${providerMap ? "has-provider-map" : ""}">${map}</div>
      <div class="tracking-detail">
        <strong>Professional location sharing</strong>
        <span>${booking.providerTrackingActive && booking.providerLatitude != null ? `Sharing · last updated ${formatDateTime(booking.providerLocationUpdatedAt)}` : "Not currently sharing"}</span>
        ${booking.providerTrackingActive && booking.providerLatitude != null && booking.providerLongitude != null && hasLocation(booking)
          ? `<a class="map-directions-link" href="${directionsUrl(booking)}" target="_blank" rel="noopener noreferrer">Open route to customer ↗</a>` : ""}
      </div>
      ${booking.completedAt ? `<div class="admin-completed-time">✓ Completed on ${escapeHtml(formatDateTime(booking.completedAt))}</div>` : ""}
    </div>
  `;
  requestAnimationFrame(() => modal.classList.add("show"));
  $("closeAdminDetails").addEventListener("click", () => modal.classList.remove("show"));
}

/* AI Assistant */
function getLocalAIResponse(message) {
  const text = message.toLowerCase();
  if (text.includes("electric") || text.includes("light") || text.includes("fan") || text.includes("wiring") || text.includes("switch") || text.includes("spark")) {
    return {
      reply: "⚡ Switch off the main MCB if you see sparks. I recommend our Electrical service starting from ₹299.",
      recommendedService: "Electrical"
    };
  }
  if (text.includes("pipe") || text.includes("tap") || text.includes("leak") || text.includes("plumb") || text.includes("water") || text.includes("sink")) {
    return {
      reply: "🔧 Shut off the nearest angle valve to stop water flow. Book Plumbing starting from ₹249.",
      recommendedService: "Plumbing"
    };
  }
  if (text.includes("clean") || text.includes("kitchen") || text.includes("sofa") || text.includes("bathroom")) {
    return {
      reply: "🧹 Home Cleaning starts from ₹499 for deep kitchen, bathroom, or full-home sanitization.",
      recommendedService: "Home Cleaning"
    };
  }
  if (text.includes("ac") || text.includes("cool") || text.includes("air") || text.includes("filter")) {
    return {
      reply: "❄ Turn off your AC unit if ice forms on coils. Book AC Repair starting from ₹399 for servicing & gas checks.",
      recommendedService: "AC Repair"
    };
  }
  if (text.includes("paint") || text.includes("wall") || text.includes("damp")) {
    return {
      reply: "🎨 Our Painting experts handle touch-ups, waterproofing & interior walls starting from ₹499.",
      recommendedService: "Painting"
    };
  }
  if (text.includes("fridge") || text.includes("washing") || text.includes("appliance") || text.includes("microwave")) {
    return {
      reply: "🛠 Appliance Repair starts from ₹349 for refrigerators, washing machines, and kitchen appliances.",
      recommendedService: "Appliance Repair"
    };
  }
  if (text.includes("price") || text.includes("cost") || text.includes("rate")) {
    return {
      reply: "Starting visit prices: Electrical ₹299 · Plumbing ₹249 · Appliance ₹349 · AC Repair ₹399 · Cleaning ₹499 · Painting ₹499.",
      recommendedService: null
    };
  }
  return {
    reply: "I can triage Electrical, Plumbing, Cleaning, AC Repair, Painting, and Appliance Repair. Tell me what went wrong!",
    recommendedService: null
  };
}

async function sendChatMessage(message) {
  const userNode = document.createElement("div");
  userNode.className = "user-message";
  userNode.textContent = message;
  $("chatMessages").appendChild(userNode);
  $("chatMessages").scrollTop = $("chatMessages").scrollHeight;

  let result;
  try {
    result = await api("/ai/chat", { method: "POST", body: JSON.stringify({ message }) });
  } catch {
    result = getLocalAIResponse(message);
  }

  const replyNode = document.createElement("div");
  replyNode.className = "bot-message";
  replyNode.innerHTML = `<div>${escapeHtml(result.reply)}</div>`;
  if (result.recommendedService) {
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = "chat-book-btn";
    btn.textContent = `Book ${result.recommendedService} →`;
    btn.addEventListener("click", () => {
      $("bookingService").value = result.recommendedService;
      if (!$("bookingDescription").value) $("bookingDescription").value = message;
      updateBookingEstimate();
      $("chatWindow").classList.remove("open");
      location.hash = "#booking";
    });
    replyNode.appendChild(btn);
  }
  $("chatMessages").appendChild(replyNode);
  $("chatMessages").scrollTop = $("chatMessages").scrollHeight;
}

async function restoreSession() {
  if (!currentUser()) return;
  try {
    const user = await api("/auth/me");
    localStorage.setItem(USER_KEY, JSON.stringify(user));
  } catch (error) {
    if (error.message.startsWith("Cannot connect to the backend.")) return;
    localStorage.removeItem(USER_KEY);
    if (location.hash === "#dashboard") toast("Your session expired. Please sign in again.");
  }
  updateNavbar();
  renderNotifications();
  if (location.hash === "#dashboard") renderDashboard();
}

document.addEventListener("DOMContentLoaded", () => {
  initTheme();
  loadServices();
  setupLocation();

  $("serviceSearch")?.addEventListener("input", (e) => renderServices(e.target.value));
  $("bookingService")?.addEventListener("change", updateBookingEstimate);

  $("adminSearch")?.addEventListener("input", applyAdminFilters);
  $("adminFilter")?.addEventListener("change", applyAdminFilters);
  document.querySelectorAll("[data-admin-filter]").forEach((button) => button.addEventListener("click", () => {
    $("adminFilter").value = button.dataset.adminFilter;
    applyAdminFilters();
    $("adminBookings").scrollIntoView({ behavior: "smooth", block: "start" });
  }));
  $("adminRefresh")?.addEventListener("click", () => { renderAdmin(); toast("Bookings refreshed"); });

  $("menuToggle")?.addEventListener("click", () => $("navbarMenu").classList.toggle("show"));
  $("signupForm")?.addEventListener("submit", submitSignup);
  $("loginForm")?.addEventListener("submit", submitLogin);
  $("forgotPasswordForm")?.addEventListener("submit", requestPasswordReset);
  $("resetPasswordForm")?.addEventListener("submit", submitPasswordReset);
  $("bookingForm")?.addEventListener("submit", submitBooking);
  $("dashboardLogout")?.addEventListener("click", logout);
  $("editProfile")?.addEventListener("click", showProfileEditor);

  document.querySelectorAll(".toggle-password").forEach((btn) => {
    btn.addEventListener("click", () => {
      const input = $(btn.dataset.target);
      if (!input) return;
      input.type = input.type === "password" ? "text" : "password";
    });
  });

  $("notifToggle")?.addEventListener("click", () => {
    const dd = $("notifDropdown");
    dd.classList.toggle("open");
    if (dd.classList.contains("open")) {
      const list = getNotifications().map((n) => ({ ...n, unread: false }));
      localStorage.setItem(NOTIFS_KEY, JSON.stringify(list));
      renderNotifications();
    }
  });
  $("clearNotifs")?.addEventListener("click", () => {
    localStorage.setItem(NOTIFS_KEY, "[]");
    renderNotifications();
  });

  $("contactForm")?.addEventListener("submit", async (event) => {
    event.preventDefault();
    try {
      await api("/contact", {
        method: "POST",
        body: JSON.stringify({
          name: $("contactName").value.trim(),
          email: $("contactEmail").value.trim(),
          subject: $("contactSubject").value.trim(),
          message: $("contactMessage").value.trim()
        })
      });
      event.target.reset();
      toast("Thank you! Your message has been sent.");
    } catch (error) {
      toast(error.message);
    }
  });

  document.querySelectorAll("[data-dashboard-view]").forEach((button) => button.addEventListener("click", () => {
    document.querySelectorAll(".sidebar-link").forEach((item) => item.classList.remove("active"));
    button.classList.add("active");
    const isAdmin = button.dataset.dashboardView === "admin";
    $("userView").hidden = isAdmin;
    $("adminView").hidden = !isAdmin;
    if (isAdmin) renderAdmin();
  }));

  $("heroAskAi")?.addEventListener("click", () => $("chatWindow").classList.add("open"));
  $("chatToggle")?.addEventListener("click", () => $("chatWindow").classList.toggle("open"));
  $("chatClose")?.addEventListener("click", () => $("chatWindow").classList.remove("open"));
  $("chatChips")?.querySelectorAll("button").forEach((chip) => {
    chip.addEventListener("click", () => sendChatMessage(chip.dataset.prompt));
  });
  $("chatForm")?.addEventListener("submit", (event) => {
    event.preventDefault();
    const input = $("chatInput");
    const message = input.value.trim();
    if (!message) return;
    input.value = "";
    sendChatMessage(message);
  });

  window.addEventListener("hashchange", navigate);
  navigate();
  restoreSession();
  window.setInterval(() => {
    if (location.hash !== "#dashboard") return;
    if (!$("userView").hidden) renderDashboard();
    if (!$("adminView").hidden) renderAdmin();
  }, 5000);
});
