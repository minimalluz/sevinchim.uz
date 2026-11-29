import "server-only";
import { promises as fs } from "node:fs";
import os from "node:os";
import { DATA_DIR, getContent } from "./content";
import { audit, getSetting, setSetting } from "./db";

/**
 * Очиқ ва шаффоф маълумот (FM Радио саҳифасида):
 *   • ҳостинг — админ киритади (провайдер, тариф, нарх, қачонгача тўланган, ўзгаришлар тарихи);
 *   • сервер — ўзи ўлчанади (бўш диск, узлуксиз ишлаш вақти);
 *   • ёзувлар — жами неча соат ёзилгани (ўчирилганлари ҳам ҳисобда қолади).
 * IP манзил, версиялар ва ички созламалар ОШКОР ҚИЛИНМАЙДИ.
 */

export type HostingChange = { date: string; text: string };
export type Hosting = {
  provider: string;
  plan: string;
  /** Ойлик нарх (сўм), 0 — кўрсатилмайди */
  price: number;
  /** «ЙЙЙЙ-ОО-КК» — сервер шу санагача тўланган */
  paidUntil: string;
  /** Сайт ишга тушган сана */
  since: string;
  specs: string;
  changes: HostingChange[];
};

const EMPTY: Hosting = { provider: "", plan: "", price: 0, paidUntil: "", since: "", specs: "", changes: [] };
const isDate = (v: string) => /^\d{4}-\d{2}-\d{2}$/.test(v) && !Number.isNaN(Date.parse(v));

export function getHosting(): Hosting {
  try {
    return { ...EMPTY, ...JSON.parse(getSetting("hosting") ?? "{}") };
  } catch {
    return EMPTY;
  }
}

export function saveHosting(h: Hosting, by: { ip: string; actor: string }) {
  const clean: Hosting = {
    provider: String(h.provider ?? "").trim().slice(0, 60),
    plan: String(h.plan ?? "").trim().slice(0, 60),
    price: Math.max(0, Math.round(Number(h.price) || 0)),
    paidUntil: isDate(String(h.paidUntil)) ? String(h.paidUntil) : "",
    since: isDate(String(h.since)) ? String(h.since) : "",
    specs: String(h.specs ?? "").trim().slice(0, 120),
    changes: (Array.isArray(h.changes) ? h.changes : [])
      .map((c) => ({ date: String(c?.date ?? ""), text: String(c?.text ?? "").trim().slice(0, 200) }))
      .filter((c) => isDate(c.date) && c.text)
      .sort((a, b) => b.date.localeCompare(a.date))
      .slice(0, 30),
  };
  setSetting("hosting", JSON.stringify(clean));
  audit(by.actor, "settings.hosting", null, { plan: clean.plan, paidUntil: clean.paidUntil }, by.ip);
  return clean;
}

/* ---------- Ёзиб олинган дастурлар ҳисоби ---------- */

/** Автоматик ёзув сақланганда чақирилади (recorder.ts) — жами ҳисоб ўчирилганда ҳам камаймайди */
export function countRecording(seconds: number) {
  const sec = Number(getSetting("rec_total_sec")) || 0;
  const n = Number(getSetting("rec_total_count")) || 0;
  setSetting("rec_total_sec", String(sec + Math.max(0, Math.round(seconds))));
  setSetting("rec_total_count", String(n + 1));
  if (!getSetting("rec_first_at")) setSetting("rec_first_at", String(Date.now()));
}

/* ---------- Очиқ статистика ---------- */

export type PublicStats = {
  disk: { free: number; total: number } | null;
  /** Сервер охирги қайта юкланишдан бери (сония) */
  uptime: number;
  hosting: Omit<Hosting, "changes"> & { changes: HostingChange[] };
  recorded: { totalSec: number; totalCount: number; storedSec: number; storedCount: number; last30Sec: number; since: number | null };
  updatedAt: number;
};

export async function publicStats(): Promise<PublicStats> {
  const st = await fs.statfs(DATA_DIR).catch(() => null);
  const { episodes } = await getContent();
  const auto = episodes.filter((e) => e.auto && !e.draft);
  const cutoff = new Date(Date.now() + 5 * 3600e3 - 30 * 86400e3).toISOString().slice(0, 10);
  // Эски ёзувлар учун ҳисоб бўлмаса — сақланганлари асос бўлади
  const storedSec = auto.reduce((s, e) => s + (e.duration || 0), 0);
  const totalSec = Math.max(Number(getSetting("rec_total_sec")) || 0, storedSec);
  const totalCount = Math.max(Number(getSetting("rec_total_count")) || 0, auto.length);
  return {
    disk: st ? { free: st.bavail * st.bsize, total: st.blocks * st.bsize } : null,
    uptime: os.uptime(),
    hosting: getHosting(),
    recorded: {
      totalSec,
      totalCount,
      storedSec,
      storedCount: auto.length,
      last30Sec: auto.filter((e) => e.date >= cutoff).reduce((s, e) => s + (e.duration || 0), 0),
      since: Number(getSetting("rec_first_at")) || null,
    },
    updatedAt: Date.now(),
  };
}
