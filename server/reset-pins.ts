/**
 * Notausgang, wenn alle Eltern ihre PIN vergessen haben: entfernt die PINs aller Elternprofile (und alte Profil-Schlüssel).
 * Danach ist alles offen, bis ein Elternteil im Eltern-Bereich eine neue PIN vergibt.
 * Aufruf im Container: `docker compose exec discimus node dist/reset-pins.js`
 */
import { db } from "./db";

const parents = db.prepare(`SELECT id, name FROM users WHERE is_parent = 1`).all() as { id: number; name: string }[];
for (const p of parents) {
  db.prepare(`DELETE FROM settings WHERE key = ?`).run(`pin_u${p.id}`);
  db.prepare(`DELETE FROM profile_tokens WHERE user_id = ?`).run(p.id);
}
db.prepare(`DELETE FROM settings WHERE key = 'parent_pin'`).run();
console.log(`PINs entfernt: ${parents.map((p) => p.name).join(", ") || "keine Elternprofile"}. Jetzt im Eltern-Bereich neue PINs vergeben.`);
