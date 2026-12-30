// Görsel ve PDF depolama.
// - MySQL bağlıysa: dosyalar veritabanında tutulur (media + media_chunks); site /media/<kimlik> adresinden sunar.
//   (Site dosyaları silinse bile görseller veritabanında kalır.)
// - MySQL yoksa: public/uploads klasörü kullanılır (yerelde denemek için).
// Sunulan dosyalar data/media-cache altında önbelleğe alınır; her istek veritabanına gitmez.
const fs = require("fs");
const path = require("path");
const crypto = require("crypto");
const db = require("./db");

const useStorage = db.enabled;
const CACHE = path.join(__dirname, "..", "data", "media-cache");
const LOCAL = path.join(__dirname, "..", "public", "uploads");
const ALLOWED = { png: "image/png", jpg: "image/jpeg", jpeg: "image/jpeg", webp: "image/webp", gif: "image/gif", pdf: "application/pdf" };
const ID_RE = /^[A-Za-z0-9][A-Za-z0-9._-]{0,35}$/;

const slug = (name) => path.basename(name, path.extname(name)).toLocaleLowerCase("tr").normalize("NFKD").replace(/[^\w-]+/g, "-").replace(/-+/g, "-").replace(/^-|-$/g, "").slice(0, 18) || "dosya";

function extOf(name) { return path.extname(String(name || "")).slice(1).toLowerCase(); }

async function put(buffer, originalName) {
  const ext = extOf(originalName);
  if (!ALLOWED[ext]) throw Object.assign(new Error("Yalnızca PNG, JPG, WEBP, GIF veya PDF yüklenebilir."), { status: 400 });
  if (!buffer || !buffer.length) throw Object.assign(new Error("Dosya boş."), { status: 400 });
  const base = `${Date.now().toString(36)}-${slug(originalName)}`;

  if (!useStorage) {
    fs.mkdirSync(LOCAL, { recursive: true });
    const name = `${base}.${ext}`;
    fs.writeFileSync(path.join(LOCAL, name), buffer);
    return { id: name, url: `/uploads/${name}` };
  }
  const id = `${base}-${crypto.randomBytes(2).toString("hex")}`.slice(0, 36).replace(/[^A-Za-z0-9._-]/g, "-");
  await db.putMedia({ id, name: `${slug(originalName)}.${ext}`, mime: ALLOWED[ext], buffer });
  return { id, url: `/media/${id}` };
}

// Sunulacak dosyayı yerel önbelleğe indirir; { file, mime } döner (yoksa null)
async function resolve(id) {
  if (!useStorage || !ID_RE.test(id)) return null;
  const bin = path.join(CACHE, id);
  const metaFile = `${bin}.json`;
  if (fs.existsSync(bin) && fs.existsSync(metaFile)) {
    try { return { file: bin, mime: JSON.parse(fs.readFileSync(metaFile, "utf8")).mime }; } catch { /* bozuk önbellek: yeniden indir */ }
  }
  const found = await db.getMedia(id);
  if (!found) return null;
  const { buffer, mime } = found;
  fs.mkdirSync(CACHE, { recursive: true });
  fs.writeFileSync(bin, buffer);
  fs.writeFileSync(metaFile, JSON.stringify({ mime }));
  return { file: bin, mime };
}

async function list() {
  const out = [];
  if (useStorage) {
    try {
      for (const f of await db.listMedia()) out.push({ id: f.id, name: f.name, url: `/media/${f.id}`, size: f.size, mime: f.mime });
    } catch (err) { console.error("[media] liste alınamadı:", err.message); }
  } else if (fs.existsSync(LOCAL)) {
    for (const f of fs.readdirSync(LOCAL).filter((x) => !x.startsWith(".")).sort().reverse()) out.push({ id: f, name: f, url: `/uploads/${f}` });
  }
  return out;
}

async function remove(id) {
  if (!useStorage || !ID_RE.test(id)) return;
  await db.removeMedia(id);
  for (const f of [path.join(CACHE, id), path.join(CACHE, `${id}.json`)]) fs.rmSync(f, { force: true });
}

module.exports = { put, resolve, list, remove, ALLOWED, useStorage };
