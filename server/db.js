// MySQL / MariaDB katmanı (cPanel). DB_* bilgileri .env'de yoksa devre dışıdır; modüller data/ klasöründeki dosyaları kullanır.
// Tablolar:
//  - content      : her bölüm/kayıt bir satır (id + JSON metni)
//  - media        : görsel ve PDF bilgileri
//  - media_chunks : dosya içeriği, 1 MB'lık parçalar hâlinde (max_allowed_packet sınırına takılmasın)
const crypto = require("crypto");
const config = require("./env");

const cfg = config.db;
const enabled = Boolean(cfg.host && cfg.name && cfg.user);
const CHUNK = 1024 * 1024;
const ROW_TIMEOUT = 5000;
const FILE_TIMEOUT = 120000;
const LOST = new Set(["PROTOCOL_CONNECTION_LOST", "ECONNRESET", "EPIPE"]);
const LOCAL_HOST = /^(localhost|127\.0\.0\.1|::1)$/i;

const TABLES = [
  `CREATE TABLE IF NOT EXISTS content (
    id VARCHAR(64) CHARACTER SET ascii COLLATE ascii_bin NOT NULL PRIMARY KEY,
    data LONGTEXT NOT NULL,
    updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`,
  `CREATE TABLE IF NOT EXISTS media (
    id VARCHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL PRIMARY KEY,
    name VARCHAR(255) NOT NULL,
    mime VARCHAR(100) NOT NULL,
    size INT UNSIGNED NOT NULL,
    sha256 CHAR(64) CHARACTER SET ascii NOT NULL,
    created_at DATETIME(3) NOT NULL,
    KEY created_at (created_at)
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`,
  `CREATE TABLE IF NOT EXISTS media_chunks (
    media_id VARCHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
    seq SMALLINT UNSIGNED NOT NULL,
    data MEDIUMBLOB NOT NULL,
    PRIMARY KEY (media_id, seq),
    CONSTRAINT media_chunks_media FOREIGN KEY (media_id) REFERENCES media (id) ON DELETE CASCADE
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`
];

let pool = null;
function getPool() {
  if (!enabled) throw new Error("MySQL ayarlı değil (.env içindeki DB_* alanları)");
  if (!pool) {
    const raw = require("mysql2").createPool({
      host: cfg.host, port: cfg.port, user: cfg.user, password: cfg.password, database: cfg.name,
      charset: "utf8mb4_unicode_ci", timezone: "Z",
      connectionLimit: 4, maxIdle: 1, idleTimeout: 60000, enableKeepAlive: true, connectTimeout: 5000,
      // Uzaktan bağlanırken trafik şifrelenir (paylaşımlı hosting sertifikası IP ile eşleşmediği için sertifika adı denetlenmez)
      ssl: LOCAL_HOST.test(cfg.host) ? undefined : { rejectUnauthorized: false }
    });
    // Hosting'de sıkı mod kapalı olabilir; açık olmazsa sığmayan veri sessizce kesilir.
    raw.on("connection", (conn) => conn.query("SET SESSION sql_mode = 'STRICT_ALL_TABLES,NO_ENGINE_SUBSTITUTION'", (err) => { if (err) conn.destroy(); }));
    pool = raw.promise();
  }
  return pool;
}

// Yalnızca tekrarı zararsız sorgular için: boşta kopmuş bağlantıya denk gelirse bir kez daha dener.
async function run(sql, values, timeout = ROW_TIMEOUT) {
  for (let attempt = 0; ; attempt++) {
    try { return (await getPool().query({ sql, timeout }, values))[0]; }
    catch (err) { if (attempt || !LOST.has(err.code)) throw err; }
  }
}

async function transaction(fn) {
  const conn = await getPool().getConnection();
  try {
    await conn.beginTransaction();
    const result = await fn((sql, values) => conn.query({ sql, timeout: FILE_TIMEOUT }, values));
    await conn.commit();
    conn.release();
    return result;
  } catch (err) {
    try { await conn.rollback(); conn.release(); } catch { conn.destroy(); }
    throw err;
  }
}

async function createTables() {
  for (const sql of TABLES) await run(sql, [], 30000);
}

// ---- Kayıtlar ----
async function getText(id) {
  const rows = await run("SELECT data FROM content WHERE id = ?", [id]);
  return rows.length ? rows[0].data : null;
}
async function getJson(id) {
  const text = await getText(id);
  return text === null ? null : JSON.parse(text);
}
async function getAllText() {
  return Object.fromEntries((await run("SELECT id, data FROM content")).map((r) => [r.id, r.data]));
}
async function putText(id, text) {
  await run("INSERT INTO content (id, data) VALUES (?, ?) ON DUPLICATE KEY UPDATE data = VALUES(data)", [id, text]);
}
const putJson = (id, value) => putText(id, JSON.stringify(value));

// ---- Dosyalar ----
async function putMedia({ id, name, mime, buffer, createdAt = new Date() }) {
  const sha256 = crypto.createHash("sha256").update(buffer).digest("hex");
  await transaction(async (query) => {
    await query("INSERT INTO media (id, name, mime, size, sha256, created_at) VALUES (?, ?, ?, ?, ?, ?)", [id, name, mime, buffer.length, sha256, new Date(createdAt)]);
    for (let seq = 0; seq * CHUNK < buffer.length; seq++) {
      await query("INSERT INTO media_chunks (media_id, seq, data) VALUES (?, ?, ?)", [id, seq, buffer.subarray(seq * CHUNK, (seq + 1) * CHUNK)]);
    }
  });
}
async function getMedia(id) {
  const [meta] = await run("SELECT id, name, mime, size, sha256 FROM media WHERE id = ?", [id]);
  if (!meta) return null;
  const chunks = await run("SELECT data FROM media_chunks WHERE media_id = ? ORDER BY seq", [id], FILE_TIMEOUT);
  const buffer = Buffer.concat(chunks.map((c) => c.data));
  if (crypto.createHash("sha256").update(buffer).digest("hex") !== meta.sha256) throw new Error(`Dosya bozuk: ${id}`);
  return { ...meta, buffer };
}
const listMedia = () => run("SELECT id, name, mime, size, sha256 FROM media ORDER BY created_at DESC, id DESC");
const removeMedia = (id) => run("DELETE FROM media WHERE id = ?", [id]);

async function close() {
  if (pool) { const p = pool; pool = null; await p.end(); }
}

module.exports = { enabled, run, createTables, getText, getJson, getAllText, putText, putJson, putMedia, getMedia, listMedia, removeMedia, close };
