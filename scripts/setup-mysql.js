// MySQL'de tabloları oluşturur ve eksik bölümleri yükler (varsa data/content.json, yoksa varsayılanlar).
// Kullanım: npm run setup:mysql   (birden çok kez çalıştırmak güvenlidir; var olan içeriğe dokunmaz)
const fs = require("fs");
const path = require("path");
const db = require("../server/db");
const store = require("../server/store");

(async () => {
  if (!db.enabled) throw new Error("MySQL ayarlı değil: .env içindeki DB_HOST, DB_NAME, DB_USER ve DB_PASSWORD alanlarını doldur.");
  await db.createTables();
  console.log("\n  ✓ Tablolar hazır");
  const existing = await db.getAllText();
  const file = path.join(__dirname, "..", "data", "content.json");
  const local = fs.existsSync(file) ? JSON.parse(fs.readFileSync(file, "utf8")) : {};
  for (const section of store.SECTIONS) {
    if (section in existing) { console.log(`  ✓ "${section}" zaten var`); continue; }
    await db.putJson(section, local[section] || store.defaults[section]);
    console.log(`  + "${section}" yüklendi`);
  }
  console.log("\nHazır. Sunucuyu yeniden başlat.\n");
})().catch((err) => { console.error(`\n[!] ${err.message}\n`); process.exitCode = 1; }).finally(() => db.close());
