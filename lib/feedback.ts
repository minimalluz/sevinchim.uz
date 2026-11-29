import "server-only";
import { promises as fs } from "node:fs";
import path from "node:path";
import { randomBytes } from "node:crypto";
import { DATA_DIR } from "./content";
import { audit, db, tx } from "./db";
import { sniffReceipt } from "./premium";
import { UserError, contactOf, getUser, type UserRow } from "./users";
import { SITE_URL } from "./site";

/**
 * Тингловчиларнинг мурожаатлари: таклиф, талаб, шикоят, савол.
 * Фақат рўйхатдан ўтганлар юборади (спамдан ҳимоя), кунига 5 тагача.
 * Админ панелда жавоб беради — жавоб тингловчининг кабинетида ва Telegram'ида чиқади.
 */

export const KINDS = { taklif: "Таклиф", talab: "Талаб", shikoyat: "Шикоят", savol: "Савол" } as const;
export type Kind = keyof typeof KINDS;
export type Status = "new" | "progress" | "answered" | "closed";
export const STATUS_LABEL: Record<Status, string> = { new: "Янги", progress: "Кўрилмоқда", answered: "Жавоб берилди", closed: "Ёпилган" };

export const ATTACH_DIR = path.join(DATA_DIR, "feedback");
export const ATTACH_MAX = 5 * 1024 * 1024;
const DAILY_LIMIT = 5;

export type FeedbackRow = {
  id: number; user_id: number; kind: Kind; subject: string; body: string;
  attachment: string | null; attachment_type: string | null; status: Status;
  created_at: number; updated_at: number; reply: string | null; replied_at: number | null; replied_by: string | null; user_seen: number;
};
export type FeedbackView = Omit<FeedbackRow, "attachment"> & { hasAttachment: boolean };
const view = ({ attachment, ...r }: FeedbackRow): FeedbackView => ({ ...r, hasAttachment: Boolean(attachment) });

const esc = (t: string) => t.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

export async function createFeedback(user: UserRow, input: { kind: string; subject: string; body: string }, file: Buffer | null) {
  if (user.blocked) throw new UserError("Аккаунт блокланган");
  const kind = input.kind as Kind;
  if (!(kind in KINDS)) throw new UserError("Мурожаат турини танланг");
  const subject = String(input.subject || "").replace(/\s+/g, " ").trim().slice(0, 120);
  const body = String(input.body || "").trim().slice(0, 3000);
  if (subject.length < 3) throw new UserError("Мавзуни ёзинг (камида 3 белги)");
  if (body.length < 10) throw new UserError("Мурожаат матнини батафсилроқ ёзинг (камида 10 белги)");

  const since = Date.now() - 86400e3;
  const today = Number((db().prepare("SELECT count(*) n FROM feedback WHERE user_id = ? AND created_at > ?").get(user.id, since) as { n: number }).n);
  if (today >= DAILY_LIMIT) throw new UserError(`Бир кунда ${DAILY_LIMIT} тадан ортиқ мурожаат юбориб бўлмайди. Эртага қайта уриниб кўринг.`);

  let name: string | null = null;
  let type: string | null = null;
  if (file && file.length > 0) {
    if (file.length > ATTACH_MAX) throw new UserError("Расм 5 МБ дан катта бўлмасин");
    const k = sniffReceipt(file);
    if (!k) throw new UserError("Илова расм (JPG, PNG, WEBP, HEIC) ёки PDF бўлсин");
    await fs.mkdir(ATTACH_DIR, { recursive: true, mode: 0o700 });
    name = `${Date.now()}-${randomBytes(8).toString("hex")}.${k.ext}`;
    type = k.type;
    await fs.writeFile(path.join(ATTACH_DIR, name), file, { mode: 0o600 });
  }
  const now = Date.now();
  const r = db()
    .prepare("INSERT INTO feedback(user_id, kind, subject, body, attachment, attachment_type, status, created_at, updated_at) VALUES(?, ?, ?, ?, ?, ?, 'new', ?, ?)")
    .run(user.id, kind, subject, body, name, type, now, now);
  const id = Number(r.lastInsertRowid);

  // Админларга Telegram орқали
  void import("./telegram")
    .then((m) =>
      m.notifyAdmins(
        `📨 <b>Янги мурожаат #${id} — ${KINDS[kind]}</b>\n${esc(user.name)} • ${esc(contactOf(user))}\n\n<b>${esc(subject)}</b>\n${esc(body.slice(0, 600))}${body.length > 600 ? "…" : ""}` +
          (name ? "\n\n📎 Расм илова қилинган" : "") +
          "\n\nЖавоб бериш: админ-панел → «Мурожаатлар»",
      ),
    )
    .catch((e) => console.error("[feedback] telegram:", e));
  return id;
}

export function userFeedback(userId: number) {
  return (db().prepare("SELECT * FROM feedback WHERE user_id = ? ORDER BY id DESC LIMIT 50").all(userId) as FeedbackRow[]).map(view);
}

/** Тингловчи кабинетини очганда — янги жавоблар «кўрилди» */
export function markSeen(userId: number) {
  db().prepare("UPDATE feedback SET user_seen = 1 WHERE user_id = ? AND user_seen = 0").run(userId);
}

export function unseenReplies(userId: number) {
  return Number((db().prepare("SELECT count(*) n FROM feedback WHERE user_id = ? AND user_seen = 0").get(userId) as { n: number }).n);
}

/* ---------- Админ ---------- */

export type AdminFeedbackItem = FeedbackView & { user_name: string; user_contact: string; user_premium: boolean };

export function listFeedback(status: string, kind: string, page: number, per = 30) {
  const where: string[] = [];
  const args: (string | number)[] = [];
  if (status === "open") where.push("f.status IN ('new', 'progress')");
  else if (["new", "progress", "answered", "closed"].includes(status)) { where.push("f.status = ?"); args.push(status); }
  if (kind in KINDS) { where.push("f.kind = ?"); args.push(kind); }
  const w = where.length ? "WHERE " + where.join(" AND ") : "";
  const total = Number((db().prepare(`SELECT count(*) n FROM feedback f ${w}`).get(...args) as { n: number }).n);
  const rows = db()
    .prepare(
      `SELECT f.*, u.name user_name, u.phone u_phone, u.login u_login, u.premium_until u_premium FROM feedback f JOIN users u ON u.id = f.user_id ${w}
       ORDER BY (f.status = 'new') DESC, f.id DESC LIMIT ? OFFSET ?`,
    )
    .all(...args, per, Math.max(0, page - 1) * per) as (FeedbackRow & { user_name: string; u_phone: string | null; u_login: string | null; u_premium: number | null })[];
  const now = Date.now();
  return {
    total,
    rows: rows.map(({ u_phone, u_login, u_premium, ...r }) => ({
      ...view(r as FeedbackRow),
      user_name: r.user_name,
      user_contact: contactOf({ phone: u_phone, login: u_login }),
      user_premium: Boolean(u_premium && u_premium > now),
    })) as AdminFeedbackItem[],
  };
}

export function getFeedback(id: number) {
  return db().prepare("SELECT * FROM feedback WHERE id = ?").get(id) as FeedbackRow | undefined;
}

export function openCount() {
  return Number((db().prepare("SELECT count(*) n FROM feedback WHERE status = 'new'").get() as { n: number }).n);
}

export function setFeedbackStatus(id: number, status: Status, by: { ip: string; actor: string }) {
  if (!(status in STATUS_LABEL)) throw new UserError("Ҳолат нотўғри");
  const r = db().prepare("UPDATE feedback SET status = ?, updated_at = ? WHERE id = ?").run(status, Date.now(), id);
  if (Number(r.changes) !== 1) throw new UserError("Мурожаат топилмади");
  audit(by.actor, "feedback.status", id, { status }, by.ip);
}

export function replyFeedback(id: number, text: string, by: { ip: string; actor: string }) {
  const reply = String(text || "").trim().slice(0, 3000);
  if (reply.length < 2) throw new UserError("Жавоб матнини ёзинг");
  const f = tx(() => {
    const now = Date.now();
    const r = db()
      .prepare("UPDATE feedback SET reply = ?, replied_at = ?, replied_by = ?, status = 'answered', updated_at = ?, user_seen = 0 WHERE id = ?")
      .run(reply, now, by.actor, now, id);
    if (Number(r.changes) !== 1) throw new UserError("Мурожаат топилмади");
    return getFeedback(id)!;
  });
  audit(by.actor, "feedback.reply", id, null, by.ip);
  const u = getUser(f.user_id);
  if (u?.tg_id) {
    void import("./telegram")
      .then((m) =>
        m.sendToChat(
          u.tg_id!,
          `💬 <b>Мурожаатингизга жавоб берилди</b>\n«${esc(f.subject)}»\n\n${esc(reply.slice(0, 1500))}\n\nБатафсил: ${SITE_URL}/profil#murojaat`,
        ),
      )
      .catch((e) => console.error("[feedback] telegram:", e));
  }
}

export function feedbackStats() {
  const rows = db()
    .prepare(
      `SELECT strftime('%Y-%m', (created_at + ${5 * 3600e3}) / 1000, 'unixepoch') m, kind, count(*) n FROM feedback
       WHERE created_at > ? GROUP BY m, kind ORDER BY m DESC`,
    )
    .all(Date.now() - 365 * 86400e3) as { m: string; kind: Kind; n: number }[];
  const byMonth: Record<string, Partial<Record<Kind, number>>> = {};
  for (const r of rows) (byMonth[r.m] ??= {})[r.kind] = Number(r.n);
  return Object.entries(byMonth).map(([month, counts]) => ({ month, counts }));
}
