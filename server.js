'use strict';

const express = require('express');
const crypto = require('crypto');
const path = require('path');
const { Pool } = require('pg');
const SEED = require('./seed');

const PORT = process.env.PORT || 3000;
const PROD = process.env.NODE_ENV === 'production';
const ADMIN_PASSWORD = process.env.ADMIN_PASSWORD || '';
const SESSION_SECRET = process.env.SESSION_SECRET || crypto.randomBytes(32).toString('hex');
const COOKIE = 'tantie_session';
const SESSION_MS = 7 * 24 * 3600 * 1000;
const HEX32 = /^[0-9a-f]{32}$/;
const DISH_ID = /^[A-Za-z0-9_-]{1,64}$/;

if (!process.env.DATABASE_URL) {
  console.error('DATABASE_URL manque : indiquez l’adresse de la base PostgreSQL.');
  process.exit(1);
}
if (!ADMIN_PASSWORD) {
  console.warn('ADMIN_PASSWORD manque : personne ne pourra se connecter à l’administration.');
} else if (ADMIN_PASSWORD.length < 10) {
  console.warn('ADMIN_PASSWORD est court : choisissez au moins 10 caractères.');
}

const pool = new Pool({
  connectionString: process.env.DATABASE_URL,
  ssl: process.env.DATABASE_SSL === 'true' ? { rejectUnauthorized: false } : undefined
});

const SCHEMA = `
CREATE TABLE IF NOT EXISTS dishes (
  id text PRIMARY KEY,
  name text NOT NULL,
  description text NOT NULL DEFAULT '',
  price integer NOT NULL DEFAULT 0,
  category text NOT NULL,
  available boolean NOT NULL DEFAULT true,
  featured boolean NOT NULL DEFAULT false,
  sort bigint NOT NULL DEFAULT 0,
  image text NOT NULL DEFAULT ''
);
CREATE TABLE IF NOT EXISTS images (
  id text PRIMARY KEY,
  type text NOT NULL,
  data bytea NOT NULL,
  created timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE IF NOT EXISTS settings (
  key text PRIMARY KEY,
  value jsonb NOT NULL
);`;

async function initDb() {
  await pool.query(SCHEMA);
  const done = await pool.query("SELECT 1 FROM settings WHERE key = 'seeded'");
  if (!done.rowCount) {
    const client = await pool.connect();
    try {
      await client.query('BEGIN');
      const n = await client.query('SELECT count(*)::int AS c FROM dishes');
      if (n.rows[0].c === 0) {
        for (const d of SEED) {
          await client.query(
            'INSERT INTO dishes (id, name, description, price, category, available, featured, sort) VALUES ($1,$2,$3,$4,$5,$6,$7,$8)',
            [d.id, d.name, d.description, d.price, d.category, d.available, d.featured, d.sort]
          );
        }
      }
      await client.query("INSERT INTO settings (key, value) VALUES ('seeded', 'true') ON CONFLICT (key) DO NOTHING");
      await client.query('COMMIT');
    } catch (e) {
      await client.query('ROLLBACK');
      throw e;
    } finally {
      client.release();
    }
  }
}

/* ---------- Session administrateur (cookie signé, sans dépendance) ---------- */
function sign(v) {
  return crypto.createHmac('sha256', SESSION_SECRET).update(v).digest('base64url');
}
function makeSession() {
  const v = String(Date.now() + SESSION_MS);
  return v + '.' + sign(v);
}
function isAdmin(req) {
  const m = new RegExp('(?:^|;\\s*)' + COOKIE + '=([^;]+)').exec(req.headers.cookie || '');
  if (!m) return false;
  const parts = m[1].split('.');
  if (parts.length !== 2) return false;
  try {
    if (!crypto.timingSafeEqual(Buffer.from(parts[1]), Buffer.from(sign(parts[0])))) return false;
  } catch (e) {
    return false;
  }
  return Number(parts[0]) > Date.now();
}
function cookieHeader(value, maxAgeSec) {
  return COOKIE + '=' + value + '; HttpOnly; SameSite=Lax; Path=/; Max-Age=' + maxAgeSec + (PROD ? '; Secure' : '');
}
function requireAdmin(req, res, next) {
  if (!isAdmin(req)) return res.status(401).json({ error: 'Connexion requise.' });
  next();
}

const attempts = new Map();
function tooManyAttempts(ip) {
  const now = Date.now();
  const a = attempts.get(ip);
  if (!a || a.reset < now) return false;
  return a.n >= 8;
}
function noteFailure(ip) {
  const now = Date.now();
  const a = attempts.get(ip);
  if (!a || a.reset < now) attempts.set(ip, { n: 1, reset: now + 10 * 60 * 1000 });
  else a.n += 1;
}

/* ---------- Validation ---------- */
class BadInput extends Error {}
function bad(msg) { throw new BadInput(msg); }

function cleanDish(b, partial) {
  if (!b || typeof b !== 'object') bad('Données invalides.');
  const has = (k) => Object.prototype.hasOwnProperty.call(b, k);
  const o = {};
  if (has('name') || !partial) {
    const v = typeof b.name === 'string' ? b.name.trim() : '';
    if (!v || v.length > 80) bad('Nom du plat invalide.');
    o.name = v;
  }
  if (has('category') || !partial) {
    const v = typeof b.category === 'string' ? b.category.trim() : '';
    if (!v || v.length > 40) bad('Catégorie invalide.');
    o.category = v;
  }
  if (has('description')) {
    const v = typeof b.description === 'string' ? b.description.trim() : '';
    if (v.length > 300) bad('Description trop longue.');
    o.description = v;
  } else if (!partial) o.description = '';
  if (has('price') || !partial) {
    const n = Number(b.price);
    if (!Number.isInteger(n) || n < 0 || n > 10000000) bad('Prix invalide.');
    o.price = n;
  }
  if (has('available')) o.available = b.available === true;
  else if (!partial) o.available = true;
  if (has('featured')) o.featured = b.featured === true;
  else if (!partial) o.featured = false;
  if (has('order')) {
    const n = Number(b.order);
    if (!Number.isFinite(n)) bad('Ordre invalide.');
    o.sort = Math.round(n);
  } else if (!partial) o.sort = Date.now();
  if (has('image')) {
    const v = typeof b.image === 'string' ? b.image : '';
    if (v && !HEX32.test(v)) bad('Image invalide.');
    o.image = v;
  } else if (!partial) o.image = '';
  return o;
}

function dishOut(r) {
  return {
    id: r.id, name: r.name, description: r.description, price: r.price, category: r.category,
    available: r.available, featured: r.featured, order: Number(r.sort), image: r.image
  };
}

async function upsertDish(id, o) {
  const cols = Object.keys(o);
  const sql =
    'INSERT INTO dishes (id, ' + cols.join(', ') + ') VALUES ($1, ' + cols.map((_, i) => '$' + (i + 2)).join(', ') + ') ' +
    'ON CONFLICT (id) DO UPDATE SET ' + cols.map((c) => c + ' = EXCLUDED.' + c).join(', ') + ' RETURNING *';
  const r = await pool.query(sql, [id].concat(cols.map((c) => o[c])));
  return dishOut(r.rows[0]);
}

function sniffImage(buf) {
  if (buf.length > 3 && buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) return 'image/jpeg';
  if (buf.length > 8 && buf.slice(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) return 'image/png';
  if (buf.length > 6 && buf.slice(0, 4).toString('latin1') === 'GIF8') return 'image/gif';
  if (buf.length > 12 && buf.slice(0, 4).toString('latin1') === 'RIFF' && buf.slice(8, 12).toString('latin1') === 'WEBP') return 'image/webp';
  return null;
}

const wrap = (fn) => (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next);

/* ---------- Application ---------- */
const app = express();
app.disable('x-powered-by');
app.set('trust proxy', 1);

app.use((req, res, next) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Referrer-Policy', 'same-origin');
  res.setHeader('X-Frame-Options', 'DENY');
  res.setHeader(
    'Content-Security-Policy',
    "default-src 'self'; script-src 'self' 'unsafe-inline'; style-src 'self' 'unsafe-inline' https://fonts.googleapis.com; " +
    "font-src https://fonts.gstatic.com; img-src 'self' data:; connect-src 'self'; frame-ancestors 'none'; base-uri 'none'; form-action 'self'"
  );
  next();
});

app.get('/healthz', wrap(async (req, res) => {
  await pool.query('SELECT 1');
  res.json({ ok: true });
}));

app.get('/api/me', (req, res) => {
  res.setHeader('Cache-Control', 'no-store');
  res.json({ admin: isAdmin(req) });
});

app.post('/api/login', express.json({ limit: '2kb' }), (req, res) => {
  const ip = req.ip || 'inconnu';
  if (tooManyAttempts(ip)) return res.status(429).json({ error: 'Trop d’essais. Réessayez dans quelques minutes.' });
  const pw = req.body && typeof req.body.password === 'string' ? req.body.password : '';
  const a = crypto.createHash('sha256').update(pw).digest();
  const b = crypto.createHash('sha256').update(ADMIN_PASSWORD).digest();
  if (!ADMIN_PASSWORD || !crypto.timingSafeEqual(a, b)) {
    noteFailure(ip);
    return res.status(401).json({ error: 'Mot de passe incorrect.' });
  }
  res.setHeader('Set-Cookie', cookieHeader(makeSession(), SESSION_MS / 1000));
  res.json({ admin: true });
});

app.post('/api/logout', (req, res) => {
  res.setHeader('Set-Cookie', cookieHeader('', 0));
  res.json({ admin: false });
});

app.get('/api/menu', wrap(async (req, res) => {
  const r = await pool.query('SELECT * FROM dishes ORDER BY sort, name');
  res.setHeader('Cache-Control', 'no-store');
  res.json(r.rows.map(dishOut));
}));

app.post('/api/menu', requireAdmin, express.json({ limit: '8kb' }), wrap(async (req, res) => {
  const o = cleanDish(req.body, false);
  res.status(201).json(await upsertDish(crypto.randomUUID(), o));
}));

app.put('/api/menu/:id', requireAdmin, express.json({ limit: '8kb' }), wrap(async (req, res) => {
  if (!DISH_ID.test(req.params.id)) bad('Identifiant invalide.');
  res.json(await upsertDish(req.params.id, cleanDish(req.body, false)));
}));

app.patch('/api/menu/:id', requireAdmin, express.json({ limit: '8kb' }), wrap(async (req, res) => {
  if (!DISH_ID.test(req.params.id)) bad('Identifiant invalide.');
  const o = cleanDish(req.body, true);
  const cols = Object.keys(o);
  if (!cols.length) bad('Rien à modifier.');
  const r = await pool.query(
    'UPDATE dishes SET ' + cols.map((c, i) => c + ' = $' + (i + 2)).join(', ') + ' WHERE id = $1 RETURNING *',
    [req.params.id].concat(cols.map((c) => o[c]))
  );
  if (!r.rowCount) return res.status(404).json({ error: 'Plat introuvable.' });
  res.json(dishOut(r.rows[0]));
}));

app.delete('/api/menu/:id', requireAdmin, wrap(async (req, res) => {
  if (!DISH_ID.test(req.params.id)) bad('Identifiant invalide.');
  await pool.query('DELETE FROM dishes WHERE id = $1', [req.params.id]);
  res.status(204).end();
}));

async function readSettings() {
  const r = await pool.query("SELECT value FROM settings WHERE key = 'site'");
  const v = r.rowCount ? r.rows[0].value : {};
  return {
    heroImage: HEX32.test(v.heroImage || '') ? v.heroImage : '',
    storyImage: HEX32.test(v.storyImage || '') ? v.storyImage : ''
  };
}

app.get('/api/settings', wrap(async (req, res) => {
  res.setHeader('Cache-Control', 'no-store');
  res.json(await readSettings());
}));

app.put('/api/settings', requireAdmin, express.json({ limit: '2kb' }), wrap(async (req, res) => {
  const b = req.body || {};
  const out = {};
  for (const k of ['heroImage', 'storyImage']) {
    const v = typeof b[k] === 'string' ? b[k] : '';
    if (v && !HEX32.test(v)) bad('Image invalide.');
    out[k] = v;
  }
  await pool.query(
    "INSERT INTO settings (key, value) VALUES ('site', $1) ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value",
    [JSON.stringify(out)]
  );
  res.json(out);
}));

app.post('/api/upload', requireAdmin,
  express.raw({ type: ['image/jpeg', 'image/png', 'image/webp', 'image/gif'], limit: '8mb' }),
  wrap(async (req, res) => {
    if (!Buffer.isBuffer(req.body) || !req.body.length) return res.status(415).json({ error: 'Envoyez une image JPG, PNG, WebP ou GIF.' });
    const type = sniffImage(req.body);
    if (!type) return res.status(415).json({ error: 'Format d’image non reconnu.' });
    const id = crypto.randomBytes(16).toString('hex');
    await pool.query('INSERT INTO images (id, type, data) VALUES ($1, $2, $3)', [id, type, req.body]);
    res.status(201).json({ id });
  })
);

app.get('/_blob/:id', wrap(async (req, res) => {
  if (!HEX32.test(req.params.id)) return res.status(404).end();
  const r = await pool.query('SELECT type, data FROM images WHERE id = $1', [req.params.id]);
  if (!r.rowCount) return res.status(404).end();
  res.setHeader('Content-Type', r.rows[0].type);
  res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
  res.end(r.rows[0].data);
}));

app.use(express.static(path.join(__dirname, 'public'), { maxAge: '5m' }));

app.use((err, req, res, next) => {
  if (err instanceof BadInput) return res.status(400).json({ error: err.message });
  if (err && err.type === 'entity.too.large') return res.status(413).json({ error: 'Fichier trop volumineux.' });
  if (err && err.type === 'entity.parse.failed') return res.status(400).json({ error: 'Requête invalide.' });
  console.error(err);
  res.status(500).json({ error: 'Erreur du serveur.' });
});

initDb()
  .then(() => app.listen(PORT, () => console.log('Chez Tantie Adjoua prêt sur le port ' + PORT)))
  .catch((e) => {
    console.error('Démarrage impossible :', e.message);
    process.exit(1);
  });
