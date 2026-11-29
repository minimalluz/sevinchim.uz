import "server-only";
import { promises as fs } from "node:fs";
import path from "node:path";
import { AUDIO_DIR, updateContent } from "./content";
import { getRetention } from "./autorec";
import { audit } from "./db";
import { SAFE_NAME } from "./audio";

/**
 * Эски автоматик ёзувларни ўчириш (диск тўлиб қолмаслиги учун).
 *
 * Фақат жадвал бўйича ёзилган (auto) ва PREMIUM саҳифасида турган ёзувлар
 * ўчади. Қўлда юкланган архив дастурлари ва админ «Архив»га ўтказган ёзувларга
 * тегилмайди. Ҳар соатда текширилади (instrumentation.ts).
 */

const TZ = 5 * 3600e3;

export async function purgeOldRecordings(now = Date.now()) {
  const days = await getRetention();
  if (!days || days < 1) return 0;
  // Эфир санаси (Тошкент) шу санадан олдин бўлса — ўчади
  const cutoff = new Date(now + TZ - days * 86400e3).toISOString().slice(0, 10);

  const removed: { id: string; title: string; file: string | null }[] = [];
  await updateContent((c) => {
    c.episodes = c.episodes.filter((e) => {
      const old = e.auto && e.access === "premium" && e.date < cutoff;
      if (old) {
        const file = e.audio.startsWith("/api/audio/") ? e.audio.slice("/api/audio/".length) : null;
        removed.push({ id: e.id, title: e.title, file: file && SAFE_NAME.test(file) ? file : null });
      }
      return !old;
    });
  });
  if (removed.length === 0) return 0;

  // Файллар рўйхатдан ўчирилгандан КЕЙИН ўчирилади — сайтда «бузуқ» ҳавола қолмайди
  for (const r of removed) if (r.file) await fs.unlink(path.join(AUDIO_DIR, r.file)).catch(() => undefined);
  audit("system", "recordings.purge", null, { days, count: removed.length, titles: removed.slice(0, 20).map((r) => r.title) });
  console.log(`[retention] ${days} кундан эски ${removed.length} та ёзув ўчирилди`);
  return removed.length;
}
