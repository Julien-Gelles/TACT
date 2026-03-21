import express from "express";
import cors from "cors";
import { readFile, writeFile } from "fs/promises";
import { fileURLToPath } from "url";
import { dirname, join } from "path";
import crypto from "crypto";
import pg from "pg";
import jwt from "jsonwebtoken";
import { isAllowedPasswordString, PASSWORD_CHARSET_ERROR } from "./passwordCharset.js";

const __dirname = dirname(fileURLToPath(import.meta.url));
const DATA_DIR = join(__dirname, "data");
const ACTIVITIES_PATH = join(DATA_DIR, "activities.json");

const PASSWORD = process.env.PASSWORD || "tact2025";
/** Token d’inscription distinct de PASSWORD : compte créé avec le rôle administrateur. */
const PASSWORD_ADMIN = process.env.PASSWORD_ADMIN != null ? String(process.env.PASSWORD_ADMIN) : "";
const PORT = Number(process.env.PORT) || 3001;
const JWT_SECRET = process.env.JWT_SECRET || "change-me-in-production";
const JWT_EXPIRES_IN = process.env.JWT_EXPIRES_IN || "7d";

const {
  DB_HOST = "db",
  DB_PORT = "5432",
  DB_USER = "tact",
  DB_PASSWORD = "tact",
  DB_NAME = "tact",
} = process.env;

const pool = new pg.Pool({
  host: DB_HOST,
  port: Number(DB_PORT),
  user: DB_USER,
  password: DB_PASSWORD,
  database: DB_NAME,
});

async function initDb() {
  await pool.query(`
    CREATE TABLE IF NOT EXISTS users (
      id SERIAL PRIMARY KEY,
      name TEXT UNIQUE NOT NULL
    );
  `);
  await pool.query(`
    ALTER TABLE users
    ADD COLUMN IF NOT EXISTS password_hash TEXT;
  `);
  await pool.query(`
    ALTER TABLE users
    ADD COLUMN IF NOT EXISTS is_admin BOOLEAN NOT NULL DEFAULT FALSE;
  `);

  await pool.query(`
    CREATE TABLE IF NOT EXISTS votes (
      user_id INTEGER PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
      primary_activity_id TEXT,
      secondary_activity_ids TEXT[]
    );
  `);

  await pool.query(`
    CREATE TABLE IF NOT EXISTS availability (
      id SERIAL PRIMARY KEY,
      user_id INTEGER REFERENCES users(id) ON DELETE CASCADE,
      date DATE NOT NULL,
      slots JSONB NOT NULL,
      preference TEXT NOT NULL
    );
  `);

  await pool.query(`
    CREATE TABLE IF NOT EXISTS activity_requests (
      id SERIAL PRIMARY KEY,
      user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      title TEXT NOT NULL,
      description TEXT NOT NULL DEFAULT '',
      image TEXT NOT NULL DEFAULT '',
      link TEXT NOT NULL DEFAULT '',
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );
  `);
  await pool.query(`
    ALTER TABLE activity_requests
    ADD COLUMN IF NOT EXISTS image TEXT NOT NULL DEFAULT '';
  `);
  await pool.query(`
    ALTER TABLE activity_requests
    ADD COLUMN IF NOT EXISTS min_people INTEGER NOT NULL DEFAULT 1;
  `);
  await pool.query(`
    ALTER TABLE activity_requests
    ADD COLUMN IF NOT EXISTS max_people INTEGER;
  `);

  await pool.query(`
    CREATE TABLE IF NOT EXISTS sessions (
      id SERIAL PRIMARY KEY,
      user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      jti TEXT UNIQUE NOT NULL,
      expires_at TIMESTAMPTZ NOT NULL,
      revoked_at TIMESTAMPTZ,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );
  `);
}

async function waitForDb(retries = 20, delayMs = 1000) {
  for (let attempt = 1; attempt <= retries; attempt += 1) {
    try {
      await pool.query("SELECT 1");
      return;
    } catch (e) {
      if (attempt === retries) throw e;
      console.warn(`DB not ready (attempt ${attempt}/${retries}), retrying in ${delayMs}ms...`);
      await new Promise((resolve) => setTimeout(resolve, delayMs));
    }
  }
}

const app = express();

const allowedOrigins =
  process.env.ALLOWED_ORIGINS?.split(",").map((o) => o.trim()).filter(Boolean) ??
  ["http://localhost:5173", "https://tact.nowapi.fr"];

app.use(
  cors({
    origin: allowedOrigins,
    credentials: true,
  }),
);
/** Activités en admin peuvent contenir des images en data URL (base64) — limite relevée pour ~plusieurs Mo. */
app.use(express.json({ limit: "15mb" }));

async function loadActivities() {
  try {
    const raw = await readFile(ACTIVITIES_PATH, "utf-8");
    return JSON.parse(raw);
  } catch (e) {
    if (e.code === "ENOENT") return [];
    throw e;
  }
}

async function saveActivities(activities) {
  await writeFile(ACTIVITIES_PATH, JSON.stringify(activities, null, 2), "utf-8");
}

function getTokenFromHeader(req) {
  const auth = req.headers.authorization;
  return auth?.startsWith("Bearer ") ? auth.slice(7) : null;
}

async function authMiddleware(req, res, next) {
  const token = getTokenFromHeader(req);
  if (!token) {
    return res.status(401).json({ error: "Non authentifié" });
  }

  try {
    const payload = jwt.verify(token, JWT_SECRET);
    const userId = Number(payload.sub);
    const userName = payload.name;
    const jti = payload.jti;
    if (!userId || !userName || !jti) {
      return res.status(401).json({ error: "Token invalide" });
    }

    const sessionRes = await pool.query(
      `SELECT 1
       FROM sessions
       WHERE jti = $1
         AND user_id = $2
         AND revoked_at IS NULL
         AND expires_at > NOW()`,
      [jti, userId],
    );
    if (!sessionRes.rowCount) {
      return res.status(401).json({ error: "Session expirée" });
    }

    req.userId = userId;
    req.userName = String(userName);
    req.sessionJti = String(jti);
    req.isAdmin = payload.admin === true;
    next();
  } catch (_e) {
    return res.status(401).json({ error: "Non authentifié" });
  }
}

function adminMiddleware(req, res, next) {
  if (!req.isAdmin) {
    return res.status(403).json({ error: "Accès réservé aux administrateurs" });
  }
  next();
}

function parseJwtExpiryToSeconds(value) {
  const m = String(value).trim().match(/^(\d+)([smhd])$/i);
  if (!m) return 7 * 24 * 60 * 60;
  const amount = Number(m[1]);
  const unit = m[2].toLowerCase();
  if (unit === "s") return amount;
  if (unit === "m") return amount * 60;
  if (unit === "h") return amount * 60 * 60;
  return amount * 24 * 60 * 60;
}

function hashPassword(password) {
  const salt = crypto.randomBytes(16).toString("hex");
  const hash = crypto.scryptSync(password, salt, 64).toString("hex");
  return `${salt}:${hash}`;
}

function verifyPassword(password, storedHash) {
  if (!storedHash || typeof storedHash !== "string" || !storedHash.includes(":")) return false;
  const [salt, hash] = storedHash.split(":");
  const compareHash = crypto.scryptSync(password, salt, 64).toString("hex");
  const a = Buffer.from(hash, "hex");
  const b = Buffer.from(compareHash, "hex");
  if (a.length !== b.length) return false;
  return crypto.timingSafeEqual(a, b);
}

function safeStringEqual(a, b) {
  try {
    const ba = Buffer.from(String(a), "utf8");
    const bb = Buffer.from(String(b), "utf8");
    if (ba.length !== bb.length) return false;
    return crypto.timingSafeEqual(ba, bb);
  } catch {
    return false;
  }
}

async function getOrCreateUserId(name) {
  const existing = await pool.query("SELECT id FROM users WHERE name = $1", [name]);
  if (existing.rows[0]) return existing.rows[0].id;
  const inserted = await pool.query("INSERT INTO users (name) VALUES ($1) RETURNING id", [name]);
  return inserted.rows[0].id;
}

app.post("/api/auth", async (req, res) => {
  const { name, password } = req.body || {};
  if (!name || typeof name !== "string" || !password) {
    return res.status(400).json({ error: "Nom et mot de passe requis" });
  }
  const cleanName = name.trim();
  try {
    if (!cleanName) {
      return res.status(400).json({ error: "Nom invalide" });
    }
    const userRes = await pool.query(
      "SELECT id, password_hash, COALESCE(is_admin, false) AS is_admin FROM users WHERE name = $1",
      [cleanName],
    );
    let userId = null;
    let shouldUpgradeLegacyPassword = false;
    let isAdmin = false;
    if (userRes.rows[0]) {
      userId = userRes.rows[0].id;
      isAdmin = Boolean(userRes.rows[0].is_admin);
      const storedHash = userRes.rows[0].password_hash;
      const valid = storedHash ? verifyPassword(password, storedHash) : password === PASSWORD;
      if (!valid) {
        return res.status(401).json({ error: "Mot de passe incorrect" });
      }
      shouldUpgradeLegacyPassword = !storedHash;
    } else {
      return res.status(404).json({ error: "Compte introuvable. Créez un compte d’abord." });
    }

    if (shouldUpgradeLegacyPassword) {
      await pool.query("UPDATE users SET password_hash = $1 WHERE id = $2", [hashPassword(password), userId]);
    }

    const jti = crypto.randomUUID();
    const token = jwt.sign(
      {
        name: cleanName,
        admin: isAdmin,
      },
      JWT_SECRET,
      {
        subject: String(userId),
        jwtid: jti,
        expiresIn: JWT_EXPIRES_IN,
      },
    );

    const expiresInSeconds = parseJwtExpiryToSeconds(JWT_EXPIRES_IN);
    await pool.query(
      `INSERT INTO sessions (user_id, jti, expires_at)
       VALUES ($1, $2, NOW() + ($3 * INTERVAL '1 second'))`,
      [userId, jti, expiresInSeconds],
    );

    return res.json({ token, name: cleanName, isAdmin });
  } catch (e) {
    console.error("Error ensuring user", e);
    return res.status(500).json({ error: "Erreur serveur" });
  }
});

app.post("/api/auth/register", async (req, res) => {
  const { name, inviteToken, password } = req.body || {};
  if (!name || typeof name !== "string") {
    return res.status(400).json({ error: "Nom requis" });
  }
  if (!inviteToken || typeof inviteToken !== "string") {
    return res.status(400).json({ error: "Token d’inscription requis" });
  }
  let registerAsAdmin = false;
  if (safeStringEqual(inviteToken, PASSWORD)) {
    registerAsAdmin = false;
  } else if (PASSWORD_ADMIN.length > 0 && safeStringEqual(inviteToken, PASSWORD_ADMIN)) {
    registerAsAdmin = true;
  } else {
    return res.status(403).json({ error: "Token d’inscription invalide" });
  }
  const cleanName = name.trim();
  if (!cleanName) {
    return res.status(400).json({ error: "Nom invalide" });
  }
  const customPwd = typeof password === "string" && password.length > 0 ? password : null;
  const accountPassword = customPwd ?? inviteToken;
  if (customPwd && !isAllowedPasswordString(customPwd)) {
    return res.status(400).json({ error: PASSWORD_CHARSET_ERROR });
  }
  try {
    const existing = await pool.query("SELECT id FROM users WHERE name = $1", [cleanName]);
    if (existing.rows[0]) {
      return res.status(409).json({ error: "Ce pseudo est déjà utilisé" });
    }
    const inserted = await pool.query(
      "INSERT INTO users (name, password_hash, is_admin) VALUES ($1, $2, $3) RETURNING id",
      [cleanName, hashPassword(accountPassword), registerAsAdmin],
    );
    const userId = inserted.rows[0].id;
    const jti = crypto.randomUUID();
    const token = jwt.sign(
      { name: cleanName, admin: registerAsAdmin },
      JWT_SECRET,
      {
        subject: String(userId),
        jwtid: jti,
        expiresIn: JWT_EXPIRES_IN,
      },
    );
    const expiresInSeconds = parseJwtExpiryToSeconds(JWT_EXPIRES_IN);
    await pool.query(
      `INSERT INTO sessions (user_id, jti, expires_at)
       VALUES ($1, $2, NOW() + ($3 * INTERVAL '1 second'))`,
      [userId, jti, expiresInSeconds],
    );
    return res.json({ token, name: cleanName, isAdmin: registerAsAdmin });
  } catch (e) {
    if (e?.code === "23505") {
      return res.status(409).json({ error: "Ce pseudo est déjà utilisé" });
    }
    console.error("Error in /api/auth/register", e);
    return res.status(500).json({ error: "Erreur serveur" });
  }
});

app.post("/api/auth/logout", authMiddleware, async (req, res) => {
  try {
    await pool.query("UPDATE sessions SET revoked_at = NOW() WHERE jti = $1 AND revoked_at IS NULL", [
      req.sessionJti,
    ]);
    return res.json({ ok: true });
  } catch (e) {
    console.error("Error in /api/auth/logout", e);
    return res.status(500).json({ error: "Erreur serveur" });
  }
});

app.put("/api/account", authMiddleware, async (req, res) => {
  const rawName = typeof req.body?.name === "string" ? req.body.name.trim() : "";
  const rawPassword = typeof req.body?.password === "string" ? req.body.password : "";
  const hasNameChange = rawName.length > 0 && rawName !== req.userName;
  const hasPasswordChange = rawPassword.length > 0;

  if (!hasNameChange && !hasPasswordChange) {
    return res.status(400).json({ error: "Aucune modification détectée" });
  }
  if (hasPasswordChange && !isAllowedPasswordString(rawPassword)) {
    return res.status(400).json({ error: PASSWORD_CHARSET_ERROR });
  }

  try {
    const currentRes = await pool.query(
      "SELECT name, COALESCE(is_admin, false) AS is_admin FROM users WHERE id = $1",
      [req.userId],
    );
    if (!currentRes.rows[0]) {
      return res.status(404).json({ error: "Utilisateur introuvable" });
    }
    const nextName = hasNameChange ? rawName : currentRes.rows[0].name;
    const isAdminUser = Boolean(currentRes.rows[0].is_admin);

    await pool.query("BEGIN");
    if (hasNameChange && hasPasswordChange) {
      await pool.query("UPDATE users SET name = $1, password_hash = $2 WHERE id = $3", [
        nextName,
        hashPassword(rawPassword),
        req.userId,
      ]);
    } else if (hasNameChange) {
      await pool.query("UPDATE users SET name = $1 WHERE id = $2", [nextName, req.userId]);
    } else if (hasPasswordChange) {
      await pool.query("UPDATE users SET password_hash = $1 WHERE id = $2", [
        hashPassword(rawPassword),
        req.userId,
      ]);
    }

    await pool.query("UPDATE sessions SET revoked_at = NOW() WHERE jti = $1 AND revoked_at IS NULL", [
      req.sessionJti,
    ]);
    const newJti = crypto.randomUUID();
    const newToken = jwt.sign(
      { name: nextName, admin: isAdminUser },
      JWT_SECRET,
      { subject: String(req.userId), jwtid: newJti, expiresIn: JWT_EXPIRES_IN },
    );
    const expiresInSeconds = parseJwtExpiryToSeconds(JWT_EXPIRES_IN);
    await pool.query(
      `INSERT INTO sessions (user_id, jti, expires_at)
       VALUES ($1, $2, NOW() + ($3 * INTERVAL '1 second'))`,
      [req.userId, newJti, expiresInSeconds],
    );
    await pool.query("COMMIT");
    return res.json({ ok: true, token: newToken, name: nextName, isAdmin: isAdminUser });
  } catch (e) {
    await pool.query("ROLLBACK").catch(() => {});
    if (e?.code === "23505") {
      return res.status(409).json({ error: "Ce pseudo est déjà utilisé" });
    }
    console.error("Error in /api/account", e);
    return res.status(500).json({ error: "Erreur serveur" });
  }
});

app.delete("/api/account", authMiddleware, async (req, res) => {
  try {
    await pool.query("BEGIN");
    await pool.query("DELETE FROM availability WHERE user_id = $1", [req.userId]);
    await pool.query("DELETE FROM votes WHERE user_id = $1", [req.userId]);
    await pool.query("DELETE FROM sessions WHERE user_id = $1", [req.userId]);
    const del = await pool.query("DELETE FROM users WHERE id = $1 RETURNING id", [req.userId]);
    if (!del.rowCount) {
      await pool.query("ROLLBACK");
      return res.status(404).json({ error: "Utilisateur introuvable" });
    }
    await pool.query("COMMIT");
    return res.json({ ok: true });
  } catch (e) {
    await pool.query("ROLLBACK").catch(() => {});
    console.error("Error in DELETE /api/account", e);
    return res.status(500).json({ error: "Erreur serveur" });
  }
});

app.get("/api/activities", async (_req, res) => {
  try {
    const activities = await loadActivities();
    return res.json(activities);
  } catch (e) {
    return res.status(500).json({ error: String(e.message) });
  }
});

app.get("/api/activities/voters", authMiddleware, async (_req, res) => {
  try {
    const votesRes = await pool.query(
      `SELECT u.name, v.primary_activity_id, v.secondary_activity_ids
       FROM votes v
       INNER JOIN users u ON u.id = v.user_id
       ORDER BY LOWER(u.name)`,
    );
    const byActivity = {};
    for (const row of votesRes.rows) {
      const voterName = String(row.name);
      const primaryId = row.primary_activity_id ? String(row.primary_activity_id) : null;
      const secondaryIds = Array.isArray(row.secondary_activity_ids) ? row.secondary_activity_ids : [];
      if (primaryId) {
        if (!byActivity[primaryId]) byActivity[primaryId] = { primary: [], secondary: [] };
        byActivity[primaryId].primary.push(voterName);
      }
      for (const sid of secondaryIds) {
        const activityId = String(sid);
        if (!byActivity[activityId]) byActivity[activityId] = { primary: [], secondary: [] };
        byActivity[activityId].secondary.push(voterName);
      }
    }
    return res.json({ byActivity });
  } catch (e) {
    console.error("Error in GET /api/activities/voters", e);
    return res.status(500).json({ error: "Erreur serveur" });
  }
});

app.get("/api/activity-requests/me", authMiddleware, async (req, res) => {
  try {
    const r = await pool.query(
      `SELECT id, title, description, image, link, min_people, max_people, created_at
       FROM activity_requests
       WHERE user_id = $1
       ORDER BY created_at ASC, id ASC`,
      [req.userId],
    );
    return res.json({
      requests: r.rows.map((x) => ({
        id: x.id,
        title: x.title,
        description: x.description,
        image: x.image,
        link: x.link,
        minPeople: x.min_people,
        maxPeople: x.max_people,
        createdAt: x.created_at,
      })),
    });
  } catch (e) {
    console.error("Error in GET /api/activity-requests/me", e);
    return res.status(500).json({ error: "Erreur serveur" });
  }
});

app.post("/api/activity-requests", authMiddleware, async (req, res) => {
  const parsed = parseActivityRequestPayload(req.body || {});
  if (!parsed.ok) return res.status(400).json({ error: parsed.error });
  try {
    const countRes = await pool.query(
      "SELECT COUNT(*)::int AS count FROM activity_requests WHERE user_id = $1",
      [req.userId],
    );
    const pendingCount = Number(countRes.rows[0]?.count ?? 0);
    if (pendingCount >= 5) {
      return res.status(400).json({ error: "Limite atteinte : 5 demandes en attente maximum." });
    }
    const ins = await pool.query(
      `INSERT INTO activity_requests (user_id, title, description, image, link, min_people, max_people)
       VALUES ($1, $2, $3, $4, $5, $6, $7)
       RETURNING id, title, description, image, link, min_people, max_people, created_at`,
      [
        req.userId,
        parsed.payload.title,
        parsed.payload.description,
        parsed.payload.image,
        parsed.payload.link,
        parsed.payload.minPeople,
        parsed.payload.maxPeople,
      ],
    );
    const row = ins.rows[0];
    return res.json({
      ok: true,
      request: {
        id: row.id,
        title: row.title,
        description: row.description,
        image: row.image,
        link: row.link,
        minPeople: row.min_people,
        maxPeople: row.max_people,
        createdAt: row.created_at,
      },
    });
  } catch (e) {
    console.error("Error in POST /api/activity-requests", e);
    return res.status(500).json({ error: "Erreur serveur" });
  }
});

app.delete("/api/activity-requests/:requestId", authMiddleware, async (req, res) => {
  try {
    const requestId = Number(req.params.requestId);
    if (!Number.isInteger(requestId) || requestId < 1) {
      return res.status(400).json({ error: "Identifiant de demande invalide" });
    }
    const del = await pool.query(
      "DELETE FROM activity_requests WHERE id = $1 AND user_id = $2 RETURNING id",
      [requestId, req.userId],
    );
    if (!del.rowCount) {
      return res.status(404).json({ error: "Demande introuvable" });
    }
    return res.json({ ok: true });
  } catch (e) {
    console.error("Error in DELETE /api/activity-requests/:requestId", e);
    return res.status(500).json({ error: "Erreur serveur" });
  }
});

app.get("/api/votes/me", authMiddleware, async (req, res) => {
  try {
    const userId = req.userId;
    const votesRes = await pool.query(
      "SELECT primary_activity_id, secondary_activity_ids FROM votes WHERE user_id = $1",
      [userId],
    );
    const voteRow = votesRes.rows[0] || {};

    const availRes = await pool.query(
      "SELECT date, slots, preference FROM availability WHERE user_id = $1 ORDER BY date",
      [userId],
    );

    return res.json({
      primaryActivityId: voteRow.primary_activity_id ?? null,
      secondaryActivityIds: voteRow.secondary_activity_ids ?? [],
      availability: availRes.rows.map((r) => ({
        date: r.date.toISOString().slice(0, 10),
        slots: r.slots,
        preference: r.preference,
      })),
    });
  } catch (e) {
    console.error("Error in /api/votes/me", e);
    return res.status(500).json({ error: "Erreur serveur" });
  }
});

app.post("/api/votes", authMiddleware, async (req, res) => {
  const { primaryActivityId, secondaryActivityIds } = req.body || {};
  const secondaries = Array.isArray(secondaryActivityIds)
    ? secondaryActivityIds.slice(0, 3)
    : [];
  try {
    const userId = req.userId;
    await pool.query(
      `INSERT INTO votes (user_id, primary_activity_id, secondary_activity_ids)
       VALUES ($1, $2, $3)
       ON CONFLICT (user_id) DO UPDATE
       SET primary_activity_id = EXCLUDED.primary_activity_id,
           secondary_activity_ids = EXCLUDED.secondary_activity_ids`,
      [userId, primaryActivityId ?? null, secondaries],
    );
    return res.json({ ok: true });
  } catch (e) {
    console.error("Error in /api/votes", e);
    return res.status(500).json({ error: "Erreur serveur" });
  }
});

app.get("/api/ranking", async (_req, res) => {
  try {
    const activities = await loadActivities();
    const idToTitle = Object.fromEntries(activities.map((a) => [a.id, a.title]));

    const votesRes = await pool.query("SELECT primary_activity_id, secondary_activity_ids FROM votes");
    const points = {};
    for (const row of votesRes.rows) {
      if (row.primary_activity_id) {
        points[row.primary_activity_id] = (points[row.primary_activity_id] || 0) + 2;
      }
      for (const id of row.secondary_activity_ids || []) {
        points[id] = (points[id] || 0) + 1;
      }
    }

    const ranking = activities.map((a) => ({
      activityId: a.id,
      title: idToTitle[a.id] || a.id,
      points: points[a.id] || 0,
    }));
    ranking.sort((a, b) => b.points - a.points);
    return res.json(ranking);
  } catch (e) {
    console.error("Error in /api/ranking", e);
    return res.status(500).json({ error: "Erreur serveur" });
  }
});

app.get("/api/availability/global", authMiddleware, async (_req, res) => {
  try {
    const usersRes = await pool.query(`SELECT id, name FROM users ORDER BY LOWER(name)`);
    const availRes = await pool.query(
      `SELECT user_id, date, slots, preference FROM availability ORDER BY user_id, date`,
    );
    const byUser = new Map();
    for (const row of usersRes.rows) {
      byUser.set(row.id, {
        id: row.id,
        name: row.name,
        availability: [],
      });
    }
    for (const row of availRes.rows) {
      const u = byUser.get(row.user_id);
      if (!u) continue;
      u.availability.push({
        date: row.date.toISOString().slice(0, 10),
        slots: row.slots,
        preference: row.preference,
      });
    }
    return res.json({ users: Array.from(byUser.values()) });
  } catch (e) {
    console.error("Error in GET /api/availability/global", e);
    return res.status(500).json({ error: "Erreur serveur" });
  }
});

/** Si les 3 créneaux sont des niveaux texte : jour homogène → ce niveau (sauf tout "unset" → available), sinon "available". Ancien format (booléens) → null. */
function deriveAvailabilityPreference(slots) {
  if (!slots || typeof slots !== "object") return null;
  const m = slots.morning;
  const a = slots.afternoon;
  const e = slots.evening;
  const ok = (x) =>
    x === "available" || x === "preferred" || x === "unavailable" || x === "unset";
  if (ok(m) && ok(a) && ok(e)) {
    if (m === "unset" && a === "unset" && e === "unset") return "available";
    if (m === a && a === e && m !== "unset") return m;
    return "available";
  }
  return null;
}

app.put("/api/availability", authMiddleware, async (req, res) => {
  const { availability } = req.body || {};
  const list = Array.isArray(availability) ? availability : [];
  try {
    const userId = req.userId;
    const byDate = new Map();
    for (const entry of list) {
      if (!entry?.date) continue;
      const slots = entry.slots || {};
      const allUnset =
        slots.morning === "unset" &&
        slots.afternoon === "unset" &&
        slots.evening === "unset";
      if (allUnset) continue;
      const preference =
        deriveAvailabilityPreference(slots) ??
        (typeof entry.preference === "string" ? entry.preference : null) ??
        "available";
      byDate.set(String(entry.date), {
        date: String(entry.date),
        slots,
        preference,
      });
    }
    if (byDate.size > MAX_AVAILABILITY_DAYS) {
      return res.status(400).json({
        error: `Limite atteinte : ${MAX_AVAILABILITY_DAYS} jours maximum.`,
      });
    }
    await pool.query("DELETE FROM availability WHERE user_id = $1", [userId]);
    for (const entry of [...byDate.values()].sort((a, b) => a.date.localeCompare(b.date))) {
      await pool.query(
        "INSERT INTO availability (user_id, date, slots, preference) VALUES ($1, $2, $3, $4)",
        [userId, entry.date, entry.slots, entry.preference],
      );
    }
    return res.json({ ok: true });
  } catch (e) {
    console.error("Error in /api/availability", e);
    return res.status(500).json({ error: "Erreur serveur" });
  }
});

app.get("/api/admin/users", authMiddleware, adminMiddleware, async (_req, res) => {
  try {
    const activities = await loadActivities();
    const idToTitle = Object.fromEntries(activities.map((a) => [a.id, a.title]));
    const titleOf = (id) => (id ? idToTitle[id] || id : null);

    const usersRes = await pool.query(
      `SELECT u.id, u.name, u.is_admin,
              v.user_id AS votes_row_user_id,
              v.primary_activity_id,
              v.secondary_activity_ids
       FROM users u
       LEFT JOIN votes v ON v.user_id = u.id
       ORDER BY LOWER(u.name)`,
    );

    const availRes = await pool.query(
      `SELECT user_id, date, slots, preference FROM availability ORDER BY user_id, date`,
    );
    const availByUser = new Map();
    for (const row of availRes.rows) {
      const uid = row.user_id;
      if (!availByUser.has(uid)) availByUser.set(uid, []);
      availByUser.get(uid).push({
        date: row.date.toISOString().slice(0, 10),
        slots: row.slots,
        preference: row.preference,
      });
    }

    const users = usersRes.rows.map((row) => {
      const secIds = Array.isArray(row.secondary_activity_ids) ? row.secondary_activity_ids : [];
      const hasVotesRow = row.votes_row_user_id != null;
      const pid = row.primary_activity_id;
      return {
        id: row.id,
        name: row.name,
        isAdmin: Boolean(row.is_admin),
        votes: hasVotesRow
          ? {
              primary: pid ? { id: pid, title: titleOf(pid) } : null,
              secondaries: secIds.map((id) => ({
                id,
                title: titleOf(id),
              })),
            }
          : null,
        availability: availByUser.get(row.id) || [],
      };
    });

    return res.json({ users });
  } catch (e) {
    console.error("Error in GET /api/admin/users", e);
    return res.status(500).json({ error: "Erreur serveur" });
  }
});

const MAX_ACTIVITY_IMAGE_BYTES = 2 * 1024 * 1024;
const ACTIVITY_TITLE_MAX = 50;
const ACTIVITY_DESCRIPTION_MAX = 300;
const ACTIVITY_LINK_MAX = 100;
const PEOPLE_MIN = 1;
const PEOPLE_MAX = 500;
const MAX_AVAILABILITY_DAYS = 60;

function validateActivityImageField(image) {
  if (image == null || image === "") return { ok: true };
  const s = String(image).trim();
  if (/^https?:\/\//i.test(s)) return { ok: true };
  const m = /^data:image\/(jpeg|png|gif|webp);base64,([\s\S]+)$/i.exec(s);
  if (!m) {
    return {
      ok: false,
      error:
        "Image : format non pris en charge (JPEG, PNG, GIF ou WebP, max 2 Mo) ou utilisez une URL http(s).",
    };
  }
  let buf;
  try {
    buf = Buffer.from(m[2].replace(/\s/g, ""), "base64");
  } catch {
    return { ok: false, error: "Image : données invalides." };
  }
  if (buf.length > MAX_ACTIVITY_IMAGE_BYTES) {
    return { ok: false, error: "Image trop volumineuse (maximum 2 Mo par activité)." };
  }
  return { ok: true };
}

function parsePeoplePayload(body = {}) {
  const minRaw = body.minPeople ?? body.min_people;
  const maxRaw = body.maxPeople ?? body.max_people;
  let minNum;
  if (minRaw === undefined || minRaw === null || minRaw === "") {
    minNum = 1;
  } else {
    minNum = typeof minRaw === "number" ? minRaw : parseInt(String(minRaw), 10);
    if (!Number.isInteger(minNum) || minNum < PEOPLE_MIN || minNum > PEOPLE_MAX) {
      return {
        ok: false,
        error: `Nombre de personnes : indiquez un entier entre ${PEOPLE_MIN} et ${PEOPLE_MAX}.`,
      };
    }
  }
  let maxPeople = null;
  if (maxRaw !== undefined && maxRaw !== null && maxRaw !== "") {
    const maxNum = typeof maxRaw === "number" ? maxRaw : parseInt(String(maxRaw), 10);
    if (!Number.isInteger(maxNum) || maxNum < PEOPLE_MIN || maxNum > PEOPLE_MAX) {
      return {
        ok: false,
        error: `Effectif max. : entier entre ${PEOPLE_MIN} et ${PEOPLE_MAX}.`,
      };
    }
    if (maxNum < minNum) {
      return { ok: false, error: "L’effectif maximum doit être supérieur ou égal au minimum." };
    }
    maxPeople = maxNum === minNum ? null : maxNum;
  }
  return { ok: true, minPeople: minNum, maxPeople };
}

function parseActivityRequestPayload(body = {}) {
  const title = typeof body.title === "string" ? body.title.trim() : "";
  const description = typeof body.description === "string" ? body.description.trim() : "";
  const image = typeof body.image === "string" ? body.image : "";
  const link = typeof body.link === "string" ? body.link.trim() : "";
  if (!title) return { ok: false, error: "Le titre est requis." };
  if (!description) return { ok: false, error: "La description est requise." };
  if (title.length > ACTIVITY_TITLE_MAX) {
    return { ok: false, error: `Titre trop long (${ACTIVITY_TITLE_MAX} caractères max).` };
  }
  if (description.length > ACTIVITY_DESCRIPTION_MAX) {
    return { ok: false, error: `Description trop longue (${ACTIVITY_DESCRIPTION_MAX} caractères max).` };
  }
  if (link.length > ACTIVITY_LINK_MAX) {
    return { ok: false, error: `Lien trop long (${ACTIVITY_LINK_MAX} caractères max).` };
  }
  const imgCheck = validateActivityImageField(image);
  if (!imgCheck.ok) return { ok: false, error: imgCheck.error };
  if (link && !/^https?:\/\//i.test(link)) {
    return { ok: false, error: "Le lien doit commencer par http:// ou https://." };
  }
  const people = parsePeoplePayload(body);
  if (!people.ok) return people;
  return {
    ok: true,
    payload: {
      title,
      description,
      image,
      link,
      minPeople: people.minPeople,
      maxPeople: people.maxPeople,
    },
  };
}

function makeRequestedActivityId() {
  return `activity-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
}

app.get("/api/admin/activity-requests", authMiddleware, adminMiddleware, async (_req, res) => {
  try {
    const r = await pool.query(
      `SELECT ar.id, ar.user_id, u.name AS user_name, ar.title, ar.description, ar.image, ar.link, ar.min_people, ar.max_people, ar.created_at
       FROM activity_requests ar
       INNER JOIN users u ON u.id = ar.user_id
       ORDER BY ar.created_at ASC, ar.id ASC`,
    );
    return res.json({
      requests: r.rows.map((x) => ({
        id: x.id,
        userId: x.user_id,
        userName: x.user_name,
        title: x.title,
        description: x.description,
        image: x.image,
        link: x.link,
        minPeople: x.min_people,
        maxPeople: x.max_people,
        createdAt: x.created_at,
      })),
    });
  } catch (e) {
    console.error("Error in GET /api/admin/activity-requests", e);
    return res.status(500).json({ error: "Erreur serveur" });
  }
});

app.post("/api/admin/activity-requests/:requestId/accept", authMiddleware, adminMiddleware, async (req, res) => {
  const requestId = Number(req.params.requestId);
  if (!Number.isInteger(requestId) || requestId < 1) {
    return res.status(400).json({ error: "Identifiant de demande invalide" });
  }
  try {
    await pool.query("BEGIN");
    const reqRes = await pool.query(
      `SELECT id, title, description, image, link, min_people, max_people
       FROM activity_requests
       WHERE id = $1
       FOR UPDATE`,
      [requestId],
    );
    if (!reqRes.rowCount) {
      await pool.query("ROLLBACK");
      return res.status(404).json({ error: "Demande introuvable" });
    }
    const request = reqRes.rows[0];
    const parsed = parseActivityRequestPayload(request);
    if (!parsed.ok) {
      await pool.query("ROLLBACK");
      return res.status(400).json({ error: parsed.error });
    }
    const activities = await loadActivities();
    let activityId = makeRequestedActivityId();
    while (activities.some((a) => a.id === activityId)) {
      activityId = makeRequestedActivityId();
    }
    const act = {
      id: activityId,
      title: parsed.payload.title,
      description: parsed.payload.description,
      link: parsed.payload.link,
      image: parsed.payload.image,
      minPeople: parsed.payload.minPeople,
    };
    if (parsed.payload.maxPeople != null) act.maxPeople = parsed.payload.maxPeople;
    activities.push(act);
    await saveActivities(activities);
    await pool.query("DELETE FROM activity_requests WHERE id = $1", [requestId]);
    await pool.query("COMMIT");
    return res.json({ ok: true });
  } catch (e) {
    await pool.query("ROLLBACK").catch(() => {});
    console.error("Error in POST /api/admin/activity-requests/:requestId/accept", e);
    return res.status(500).json({ error: "Erreur serveur" });
  }
});

app.delete("/api/admin/activity-requests/:requestId", authMiddleware, adminMiddleware, async (req, res) => {
  try {
    const requestId = Number(req.params.requestId);
    if (!Number.isInteger(requestId) || requestId < 1) {
      return res.status(400).json({ error: "Identifiant de demande invalide" });
    }
    const del = await pool.query("DELETE FROM activity_requests WHERE id = $1 RETURNING id", [requestId]);
    if (!del.rowCount) {
      return res.status(404).json({ error: "Demande introuvable" });
    }
    return res.json({ ok: true });
  } catch (e) {
    console.error("Error in DELETE /api/admin/activity-requests/:requestId", e);
    return res.status(500).json({ error: "Erreur serveur" });
  }
});

app.get("/api/admin/activities", authMiddleware, adminMiddleware, async (_req, res) => {
  try {
    const activities = await loadActivities();
    return res.json({ activities });
  } catch (e) {
    console.error("Error in GET /api/admin/activities", e);
    return res.status(500).json({ error: "Erreur serveur" });
  }
});

app.put("/api/admin/activities", authMiddleware, adminMiddleware, async (req, res) => {
  try {
    const previousActivities = await loadActivities();
    const list = Array.isArray(req.body?.activities) ? req.body.activities : null;
    if (!list) {
      return res.status(400).json({ error: "Liste d'activités invalide" });
    }
    const seen = new Set();
    const clean = [];
    for (const item of list) {
      const id = typeof item?.id === "string" ? item.id.trim() : "";
      if (!id) return res.status(400).json({ error: "Chaque activité doit avoir un id" });
      if (seen.has(id)) return res.status(400).json({ error: `Id d'activité dupliqué: ${id}` });
      seen.add(id);
      const image = typeof item?.image === "string" ? item.image : "";
      const imgCheck = validateActivityImageField(image);
      if (!imgCheck.ok) return res.status(400).json({ error: imgCheck.error });
      const minRaw = item?.minPeople;
      const minNum =
        minRaw === undefined || minRaw === null || minRaw === ""
          ? 1
          : Number(minRaw);
      const maxRaw = item?.maxPeople;
      const maxNum =
        maxRaw === undefined || maxRaw === null || maxRaw === "" ? null : Number(maxRaw);
      if (!Number.isInteger(minNum) || minNum < PEOPLE_MIN || minNum > PEOPLE_MAX) {
        return res.status(400).json({
          error: `Activité « ${id} » : effectif min. invalide (entier ${PEOPLE_MIN}–${PEOPLE_MAX}).`,
        });
      }
      if (maxNum !== null) {
        if (!Number.isInteger(maxNum) || maxNum < PEOPLE_MIN || maxNum > PEOPLE_MAX || maxNum < minNum) {
          return res.status(400).json({
            error: `Activité « ${id} » : effectif max. invalide ou inférieur au minimum.`,
          });
        }
      }
      const act = {
        id,
        title: typeof item?.title === "string" ? item.title.slice(0, ACTIVITY_TITLE_MAX) : "",
        description:
          typeof item?.description === "string"
            ? item.description.slice(0, ACTIVITY_DESCRIPTION_MAX)
            : "",
        image,
        link: typeof item?.link === "string" ? item.link.slice(0, ACTIVITY_LINK_MAX) : "",
        minPeople: minNum,
      };
      if (maxNum !== null && maxNum !== minNum) act.maxPeople = maxNum;
      clean.push(act);
    }
    await saveActivities(clean);

    const nextIds = new Set(clean.map((a) => a.id));
    const removedIds = previousActivities
      .map((a) => a.id)
      .filter((id) => !nextIds.has(id));

    if (removedIds.length > 0) {
      const removedSet = new Set(removedIds);
      await pool.query("BEGIN");
      try {
        const votesRes = await pool.query(
          "SELECT user_id, primary_activity_id, secondary_activity_ids FROM votes",
        );
        for (const row of votesRes.rows) {
          const userId = row.user_id;
          let primary = row.primary_activity_id ?? null;
          let secondaries = Array.isArray(row.secondary_activity_ids)
            ? row.secondary_activity_ids.filter((id) => !removedSet.has(id))
            : [];

          if (primary && removedSet.has(primary)) {
            if (secondaries.length > 0) {
              primary = secondaries[0];
              secondaries = secondaries.slice(1);
            } else {
              primary = null;
            }
          }

          const uniqueSecondaries = [];
          const seenSecondaries = new Set();
          for (const id of secondaries) {
            if (!id || id === primary || seenSecondaries.has(id)) continue;
            seenSecondaries.add(id);
            uniqueSecondaries.push(id);
          }

          if (!primary && uniqueSecondaries.length === 0) {
            await pool.query("DELETE FROM votes WHERE user_id = $1", [userId]);
          } else {
            await pool.query(
              `UPDATE votes
               SET primary_activity_id = $2,
                   secondary_activity_ids = $3::text[]
               WHERE user_id = $1`,
              [userId, primary, uniqueSecondaries],
            );
          }
        }
        await pool.query("COMMIT");
      } catch (e) {
        await pool.query("ROLLBACK").catch(() => {});
        throw e;
      }
    }

    return res.json({ ok: true });
  } catch (e) {
    console.error("Error in PUT /api/admin/activities", e);
    return res.status(500).json({ error: "Erreur serveur" });
  }
});

async function adminTargetUserExists(targetUserId, res) {
  const n = Number(targetUserId);
  if (!Number.isInteger(n) || n < 1) {
    res.status(400).json({ error: "Identifiant utilisateur invalide" });
    return null;
  }
  const r = await pool.query("SELECT id FROM users WHERE id = $1", [n]);
  if (!r.rowCount) {
    res.status(404).json({ error: "Utilisateur introuvable" });
    return null;
  }
  return n;
}

app.delete(
  "/api/admin/users/:targetUserId",
  authMiddleware,
  adminMiddleware,
  async (req, res) => {
    try {
      const uid = await adminTargetUserExists(req.params.targetUserId, res);
      if (uid == null) return;
      if (uid === req.userId) {
        return res.status(400).json({ error: "Vous ne pouvez pas supprimer votre propre compte" });
      }
      await pool.query("DELETE FROM users WHERE id = $1", [uid]);
      return res.json({ ok: true });
    } catch (e) {
      console.error("Error in DELETE /api/admin/users/:targetUserId", e);
      return res.status(500).json({ error: "Erreur serveur" });
    }
  },
);

app.put(
  "/api/admin/users/:targetUserId/votes",
  authMiddleware,
  adminMiddleware,
  async (req, res) => {
    try {
      const uid = await adminTargetUserExists(req.params.targetUserId, res);
      if (uid == null) return;
      const { primaryActivityId, secondaryActivityIds } = req.body || {};
      const primary =
        primaryActivityId === null || primaryActivityId === undefined || primaryActivityId === ""
          ? null
          : String(primaryActivityId);
      const secRaw = Array.isArray(secondaryActivityIds) ? secondaryActivityIds : [];
      const sec = [...new Set(secRaw.map((x) => String(x)).filter(Boolean))].filter((id) => id !== primary);
      if (!primary && sec.length === 0) {
        await pool.query("DELETE FROM votes WHERE user_id = $1", [uid]);
        return res.json({ ok: true });
      }
      await pool.query(
        `INSERT INTO votes (user_id, primary_activity_id, secondary_activity_ids)
         VALUES ($1, $2, $3::text[])
         ON CONFLICT (user_id) DO UPDATE SET
           primary_activity_id = EXCLUDED.primary_activity_id,
           secondary_activity_ids = EXCLUDED.secondary_activity_ids`,
        [uid, primary, sec],
      );
      return res.json({ ok: true });
    } catch (e) {
      console.error("Error in PUT /api/admin/users/.../votes", e);
      return res.status(500).json({ error: "Erreur serveur" });
    }
  },
);

app.delete(
  "/api/admin/users/:targetUserId/votes",
  authMiddleware,
  adminMiddleware,
  async (req, res) => {
    try {
      const uid = await adminTargetUserExists(req.params.targetUserId, res);
      if (uid == null) return;
      await pool.query("DELETE FROM votes WHERE user_id = $1", [uid]);
      return res.json({ ok: true });
    } catch (e) {
      console.error("Error in DELETE /api/admin/users/.../votes", e);
      return res.status(500).json({ error: "Erreur serveur" });
    }
  },
);

app.delete(
  "/api/admin/users/:targetUserId/votes/primary",
  authMiddleware,
  adminMiddleware,
  async (req, res) => {
    try {
      const uid = await adminTargetUserExists(req.params.targetUserId, res);
      if (uid == null) return;
      await pool.query(
        `UPDATE votes SET
           primary_activity_id = CASE
             WHEN COALESCE(array_length(COALESCE(secondary_activity_ids, ARRAY[]::text[]), 1), 0) >= 1
             THEN (COALESCE(secondary_activity_ids, ARRAY[]::text[]))[1]
             ELSE NULL
           END,
           secondary_activity_ids = CASE
             WHEN COALESCE(array_length(COALESCE(secondary_activity_ids, ARRAY[]::text[]), 1), 0) >= 1
             THEN COALESCE(
               (COALESCE(secondary_activity_ids, ARRAY[]::text[]))[
                 2:array_length(COALESCE(secondary_activity_ids, ARRAY[]::text[]), 1)
               ],
               ARRAY[]::text[]
             )
             ELSE COALESCE(secondary_activity_ids, ARRAY[]::text[])
           END
         WHERE user_id = $1`,
        [uid],
      );
      return res.json({ ok: true });
    } catch (e) {
      console.error("Error in DELETE .../votes/primary", e);
      return res.status(500).json({ error: "Erreur serveur" });
    }
  },
);

app.delete(
  "/api/admin/users/:targetUserId/votes/secondary/:activityId",
  authMiddleware,
  adminMiddleware,
  async (req, res) => {
    try {
      const uid = await adminTargetUserExists(req.params.targetUserId, res);
      if (uid == null) return;
      const activityId = req.params.activityId;
      if (!activityId || typeof activityId !== "string") {
        return res.status(400).json({ error: "Activité invalide" });
      }
      await pool.query(
        `UPDATE votes
         SET secondary_activity_ids = array_remove(COALESCE(secondary_activity_ids, ARRAY[]::text[]), $2::text)
         WHERE user_id = $1`,
        [uid, activityId],
      );
      return res.json({ ok: true });
    } catch (e) {
      console.error("Error in DELETE .../votes/secondary/...", e);
      return res.status(500).json({ error: "Erreur serveur" });
    }
  },
);

app.delete(
  "/api/admin/users/:targetUserId/availability",
  authMiddleware,
  adminMiddleware,
  async (req, res) => {
    try {
      const uid = await adminTargetUserExists(req.params.targetUserId, res);
      if (uid == null) return;
      await pool.query("DELETE FROM availability WHERE user_id = $1", [uid]);
      return res.json({ ok: true });
    } catch (e) {
      console.error("Error in DELETE .../availability", e);
      return res.status(500).json({ error: "Erreur serveur" });
    }
  },
);

app.delete(
  "/api/admin/users/:targetUserId/availability/:date",
  authMiddleware,
  adminMiddleware,
  async (req, res) => {
    try {
      const uid = await adminTargetUserExists(req.params.targetUserId, res);
      if (uid == null) return;
      const dateStr = req.params.date;
      if (!dateStr || !/^\d{4}-\d{2}-\d{2}$/.test(dateStr)) {
        return res.status(400).json({ error: "Date invalide" });
      }
      await pool.query("DELETE FROM availability WHERE user_id = $1 AND date = $2::date", [uid, dateStr]);
      return res.json({ ok: true });
    } catch (e) {
      console.error("Error in DELETE .../availability/:date", e);
      return res.status(500).json({ error: "Erreur serveur" });
    }
  },
);

waitForDb()
  .then(() => initDb())
  .then(() => {
    app.listen(PORT, () => {
      console.log(`Backend running at http://localhost:${PORT}`);
    });
  })
  .catch((e) => {
    console.error("Failed to init DB", e);
    process.exit(1);
  });
