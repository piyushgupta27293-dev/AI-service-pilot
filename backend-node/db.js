const fs = require("fs");
const path = require("path");
const initSqlJs = require("sql.js");

const DATA_DIR = process.env.VERCEL
  ? path.join("/tmp", "servicepilot-data")
  : path.resolve(__dirname, "..", "data");
const DB_PATH = path.join(DATA_DIR, "servicepilot.sqlite");

let db = null;

async function initDatabase() {
  if (db) return db;
  if (!fs.existsSync(DATA_DIR)) {
    fs.mkdirSync(DATA_DIR, { recursive: true });
  }

  let SQL = null;
  try {
    SQL = await initSqlJs({
      locateFile: (file) =>
        path.join(path.dirname(require.resolve("sql.js")), file)
    });
  } catch {
    SQL = await initSqlJs();
  }
  if (fs.existsSync(DB_PATH)) {
    const fileBuffer = fs.readFileSync(DB_PATH);
    db = new SQL.Database(fileBuffer);
  } else {
    db = new SQL.Database();
  }

  db.run(`
    CREATE TABLE IF NOT EXISTS users (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      name TEXT NOT NULL,
      email TEXT NOT NULL UNIQUE,
      passwordHash TEXT NOT NULL,
      phone TEXT,
      avatar TEXT,
      role TEXT NOT NULL DEFAULT 'USER',
      createdAt TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS bookings (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      userId INTEGER NOT NULL,
      customerName TEXT NOT NULL,
      email TEXT NOT NULL,
      phone TEXT NOT NULL,
      service TEXT NOT NULL,
      date TEXT NOT NULL,
      timeSlot TEXT NOT NULL,
      address TEXT NOT NULL,
      description TEXT,
      latitude REAL,
      longitude REAL,
      status TEXT NOT NULL DEFAULT 'PENDING',
      providerTrackingActive INTEGER NOT NULL DEFAULT 0,
      providerLatitude REAL,
      providerLongitude REAL,
      providerLocationUpdatedAt TEXT,
      rating INTEGER,
      reviewComment TEXT,
      createdAt TEXT NOT NULL,
      completedAt TEXT
    );

    CREATE TABLE IF NOT EXISTS contact_messages (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      name TEXT NOT NULL,
      email TEXT NOT NULL,
      subject TEXT NOT NULL,
      message TEXT NOT NULL,
      createdAt TEXT NOT NULL
    );
  `);

  persist();
  return db;
}

function persist() {
  if (!db) return;
  const data = db.export();
  fs.writeFileSync(DB_PATH, Buffer.from(data));
}

function queryOne(sql, params = []) {
  const stmt = db.prepare(sql);
  stmt.bind(params);
  let row = null;
  if (stmt.step()) {
    row = stmt.getAsObject();
  }
  stmt.free();
  return row;
}

function queryAll(sql, params = []) {
  const stmt = db.prepare(sql);
  stmt.bind(params);
  const rows = [];
  while (stmt.step()) {
    rows.push(stmt.getAsObject());
  }
  stmt.free();
  return rows;
}

function runInsert(sql, params = []) {
  db.run(sql, params);
  const row = queryOne("SELECT last_insert_rowid() AS id");
  persist();
  return row.id;
}

function runUpdate(sql, params = []) {
  db.run(sql, params);
  persist();
}

module.exports = {
  initDatabase,
  queryOne,
  queryAll,
  runInsert,
  runUpdate
};
