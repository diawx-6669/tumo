import "../src/utils/warnings.js";
import { Storage } from "../src/services/storage.js";

/** Локальный отзыв доступа: npm run unlink -- TA-2023 */
const subject = (process.argv[2] ?? "").trim().toUpperCase();
const storage = new Storage();
const link = storage.listLinks().find((l) => l.subject === subject);
if (link) storage.unlink(link.telegramId);
storage.db.prepare("DELETE FROM codes WHERE subject = ?").run(subject);
console.log(link ? `✅ ${subject}: доступ отозван.` : `У ${subject || "этого ученика"} нет активной привязки.`);
storage.close();
