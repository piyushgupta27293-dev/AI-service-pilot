# ServicePilot AI

A complete full-stack home-service platform with **Customer & Admin Dashboards**, **AI Triage Assistant**, **Live OpenStreetMap GPS Tracking**, **Service Ratings**, and **Dark/Light Mode**.

It includes **both** backend implementations sharing the exact same REST API contract and serving the upgraded frontend at `http://localhost:8080`:
- **`backend-java/`** — Java 17 + Spring Boot 3.4.1 + Spring Data JPA + BCrypt + H2 (or PostgreSQL)
- **`backend-node/`** — Node.js + Express + Express Session + BCryptJS + SQLite (`sql.js`)
- **`frontend/`** — Responsive SPA (`index.html`, `styles.css`, `app.js`, SVG illustrations)

---

## Project Structure

```text
service pilot ai/
├── frontend/
│   ├── index.html
│   ├── styles.css
│   ├── app.js
│   └── assets/
│       ├── hero-technician.svg
│       └── about-team.svg
├── backend-java/
│   ├── pom.xml
│   └── src/main/
│       ├── resources/application.properties
│       └── java/com/servicepilot/...
├── backend-node/
│   ├── package.json
│   ├── server.js
│   ├── db.js
│   └── ai.js
├── start-java.bat
├── start-node.bat
└── README.md
```

---

## Quick Start

Both backends serve the frontend automatically at **`http://localhost:8080`** and expose `/api/...` on port `8080`. Run **one** of them:

### Option A: Zero-Dependency Windows Server (Instant — No Install Required)
Double-click `start-windows-local.bat` to launch a local HTTP server + JSON database (`data/servicepilot-local.json`) on `http://localhost:8080`.

### Option B: Node.js + Express + SQLite (Recommended)
Requires Node.js 18+. Double-click `start-node.bat` or run:
```powershell
cd backend-node
npm install
npm start
```
SQLite data is stored persistently in `data/servicepilot.sqlite`.

### Option B: Java 17 + Spring Boot + H2 / PostgreSQL
Requires JDK 17+ and Maven 3.9+. Double-click `start-java.bat` or run:
```powershell
cd backend-java
mvn spring-boot:run
```
H2 database files are stored persistently in `data/servicepilot`.

To use PostgreSQL instead of H2:
```powershell
$env:DATABASE_URL = "jdbc:postgresql://localhost:5432/servicepilot"
$env:DATABASE_USERNAME = "postgres"
$env:DATABASE_PASSWORD = "your-password"
```

### Standalone Frontend (Optional)
If you open `frontend/index.html` using VS Code Live Server (port `5500`), `app.js` automatically connects to `http://localhost:8080/api`.

---

## Enabling the Admin Dashboard

Admin credentials are never hardcoded. Set both environment variables before starting either backend:

```powershell
$env:SERVICEPILOT_ADMIN_EMAIL = "admin@servicepilot.com"
$securePassword = Read-Host "Enter admin password (12+ chars)" -AsSecureString
$ptr = [Runtime.InteropServices.Marshal]::SecureStringToBSTR($securePassword)
try {
    $env:SERVICEPILOT_ADMIN_PASSWORD = [Runtime.InteropServices.Marshal]::PtrToStringBSTR($ptr)
    .\start-node.bat   # or .\start-java.bat
} finally {
    [Runtime.InteropServices.Marshal]::ZeroFreeBSTR($ptr)
    Remove-Item Env:SERVICEPILOT_ADMIN_PASSWORD -ErrorAction SilentlyContinue
}
```

---

## Key Features & API Endpoints

- **Authentication & Profile (`HttpSession` + BCrypt):**
  - `POST /api/auth/signup`, `POST /api/auth/login`, `POST /api/auth/logout`, `GET /api/auth/me`
  - `PATCH /api/auth/{id}/profile` (update name, phone, and base64 avatar photo)
- **Service Catalog & AI Diagnosis:**
  - `GET /api/services` (returns catalog with live average customer ratings)
  - `POST /api/ai/chat` (smart issue triage with recommended service & quick-book prefill)
- **Booking Lifecycle & Live GPS:**
  - `POST /api/bookings`, `GET /api/bookings/user/{userId}`, `GET /api/bookings` (Admin)
  - `PATCH /api/bookings/{id}` (Customer edit while `PENDING`; Admin edit anytime)
  - `PATCH /api/bookings/{id}/status?status=...` (`PENDING` → `IN_PROGRESS` → `COMPLETED` / `CANCELLED`)
  - `PATCH /api/bookings/{id}/completion-request` (Customer marks `IN_PROGRESS` job complete)
  - `PATCH /api/bookings/{id}/rating` (1–5 stars & review after `COMPLETED`)
  - `PATCH /api/bookings/{id}/tracking` & `DELETE /api/bookings/{id}/tracking` (Live OpenStreetMap location sharing)
- **Contact Support:**
  - `POST /api/contact`
