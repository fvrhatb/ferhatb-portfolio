// Appwrite yedeğini (rows.json, files.json, files/) MySQL'e aktarır ve her kaydı geri okuyup karşılaştırır.
// Kullanım: npm run import:backup -- <yedek-klasörü>           (var olan kayıtlara dokunmaz)
//           npm run import:backup -- <yedek-klasörü> --force   (var olan içerik satırlarının üstüne yazar)
const fs = require("fs");
const path = require("path");
const crypto = require("crypto");
const db = require("../server/db");

const FORCE = process.argv.includes("--force");
const dir = process.argv.slice(2).find((a) => !a.startsWith("--"));
const sha = (v) => crypto.createHash("sha256").update(v).digest("hex");

(async () => {
  if (!db.enabled) throw new Error("MySQL ayarlı değil (.env içindeki DB_* alanları).");
  if (!dir) throw new Error("Yedek klasörünü belirt.");
  const read = (name) => JSON.parse(fs.readFileSync(path.join(dir, name), "utf8"));
  const wanted = new Map();
  for (const row of read("rows.json")) {
    if (row.$id !== "snake") { wanted.set(row.$id, row.data); continue; } // metin olduğu gibi: CV doğrulama kodları değişmesin
    // Eski düzende skorlar ve panel ayarları aynı satırdaydı; ayrılır.
    const { players, ...settings } = JSON.parse(row.data);
    wanted.set("snake", JSON.stringify(settings));
    wanted.set("snake_scores", JSON.stringify({ players: players || {} }));
  }
  await db.createTables();

  const before = await db.getAllText();
  let written = 0;
  const differs = [];
  for (const [id, text] of wanted) {
    if (before[id] === text) continue;
    if (id in before && !FORCE) { differs.push(id); continue; }
    await db.putText(id, text);
    written++;
  }
  const after = await db.getAllText();
  for (const [id, text] of wanted) if (!differs.includes(id) && after[id] !== text) throw new Error(`Satır doğrulanamadı: ${id}`);
  console.log(`\n  ✓ İçerik: ${wanted.size} satır (${written} yazıldı)`);
  if (differs.length) console.log(`  ! Veritabanında farklı olduğu için dokunulmadı: ${differs.join(", ")}  (üstüne yazmak için --force)`);

  const have = new Set((await db.listMedia()).map((f) => f.id));
  let uploaded = 0;
  const files = read("files.json");
  for (const f of files) {
    if (!have.has(f.id)) {
      const buffer = fs.readFileSync(path.join(dir, "files", f.id));
      if (sha(buffer) !== f.sha256) throw new Error(`Yedek dosyası bozuk: ${f.id}`);
      await db.putMedia({ id: f.id, name: f.name, mime: f.mime, buffer, createdAt: f.createdAt });
      uploaded++;
    }
    const stored = await db.getMedia(f.id);
    if (sha(stored.buffer) !== f.sha256) throw new Error(`Dosya doğrulanamadı: ${f.id}`);
  }
  console.log(`  ✓ Dosyalar: ${files.length} dosya (${uploaded} yüklendi), hepsi SHA-256 ile doğrulandı\n`);
})().catch((err) => { console.error(`\n[!] ${err.message}\n`); process.exitCode = 1; }).finally(() => db.close());
