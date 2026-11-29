"use server";

import { headers } from "next/headers";
import { adminActor, requireAdmin } from "@/lib/auth";
import * as premium from "@/lib/premium";
import { UserError, contactOf, formatPhone, getUser, isPremium } from "@/lib/users";
import { SITE_URL } from "@/lib/site";
import type { ActionResult } from "./actions";

/** Админ: фойдаланувчилар, тўловлар, Premium созламалари, статистика, журнал */

async function ip() {
  const h = await headers();
  return h.get("x-forwarded-for")?.split(",")[0].trim() || h.get("x-real-ip") || "local";
}

async function by(): Promise<premium.By> {
  return { ip: await ip(), actor: await adminActor() };
}

async function run(fn: (by: premium.By) => unknown, message = "Сақланди"): Promise<ActionResult> {
  try {
    await requireAdmin();
    await fn(await by());
    return { ok: true, message };
  } catch (e) {
    if (!(e instanceof UserError) && !(e instanceof Error && e.message === "Рухсат йўқ")) console.error("[admin]", e);
    return { ok: false, error: e instanceof Error ? e.message : "Хатолик" };
  }
}

const FILTERS = ["all", "premium", "free", "expired", "blocked"] as const;
const STATUSES = ["all", "pending", "approved", "rejected"] as const;

/* ---------- Фойдаланувчилар ---------- */

export async function listUsersAction(q: string, filter: string, page: number) {
  await requireAdmin();
  const f = (FILTERS as readonly string[]).includes(filter) ? (filter as (typeof FILTERS)[number]) : "all";
  const r = premium.listUsers(String(q || "").slice(0, 60), f, Math.max(1, Math.floor(Number(page) || 1)));
  return { total: r.total, rows: r.rows.map((u) => ({ ...u, phone: formatPhone(u.phone) || "телефонсиз" })), now: Date.now() };
}

export async function userDetailAction(id: number) {
  await requireAdmin();
  const u = getUser(Number(id));
  if (!u) return null;
  return {
    id: u.id,
    name: u.name,
    phone: formatPhone(u.phone) || "—",
    login: u.login,
    email: u.email,
    createdAt: u.created_at,
    lastLogin: u.last_login,
    blocked: Boolean(u.blocked),
    premium: isPremium(u),
    premiumFrom: u.premium_from,
    premiumUntil: u.premium_until,
    telegram: u.tg_id ? u.tg_name || "уланган" : null,
    isAdmin: Boolean(u.is_admin),
    payments: premium.userPayments(u.id),
  };
}

export async function setBlockedAction(id: number, blocked: boolean) {
  return run((ip) => premium.adminSetBlocked(Number(id), Boolean(blocked), ip), blocked ? "Блокланди" : "Блокдан чиқарилди");
}

/** until: «ЙЙЙЙ-ОО-ККТСС:ДД» (Тошкент вақти) ёки бўш — FREE қилиш */
export async function setPremiumUntilAction(id: number, until: string) {
  return run((ip) => {
    let ms: number | null = null;
    if (until) {
      const m = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})$/.exec(String(until));
      if (!m) throw new UserError("Сана ва вақт нотўғри");
      ms = Date.UTC(+m[1], +m[2] - 1, +m[3], +m[4], +m[5]) - 5 * 3600e3;
      if (ms <= Date.now()) throw new UserError("Тугаш вақти келажакда бўлсин (FREE қилиш учун «FREE қилиш» тугмаси)");
    }
    premium.adminSetPremiumUntil(Number(id), ms, ip);
  }, until ? "Premium муддати ўрнатилди" : "Аккаунт FREE қилинди");
}

export async function extendPremiumAction(id: number, days: number) {
  return run((ip) => premium.adminExtendPremium(Number(id), Number(days), ip), `Premium ${days} кунга узайтирилди`);
}

export async function setRoleAction(id: number, admin: boolean) {
  return run((b) => premium.adminSetRole(Number(id), Boolean(admin), b), admin ? "Админ мақоми берилди" : "Админ мақоми олинди");
}

export async function resetLinkAction(id: number): Promise<ActionResult & { url?: string }> {
  try {
    await requireAdmin();
    const token = premium.adminResetLink(Number(id), await by());
    return { ok: true, url: `${SITE_URL}/profil/tiklash?t=${token}` };
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message : "Хатолик" };
  }
}

/* ---------- Тўловлар ---------- */

export async function listPaymentsAction(status: string, page: number) {
  await requireAdmin();
  const s = (STATUSES as readonly string[]).includes(status) ? (status as (typeof STATUSES)[number]) : "all";
  const r = premium.listPayments(s, Math.max(1, Math.floor(Number(page) || 1)));
  return { total: r.total, rows: r.rows.map((p) => ({ ...p, user_phone: contactOf({ phone: p.user_phone, login: p.user_login }) })) };
}

export async function approvePaymentAction(id: number) {
  return run((b) => premium.approvePayment(Number(id), b.actor, b.ip), "Тўлов тасдиқланди — Premium фаоллашди");
}

export async function rejectPaymentAction(id: number, reason: string) {
  return run((b) => premium.rejectPayment(Number(id), String(reason || ""), b.actor, b.ip), "Тўлов рад этилди");
}

/* ---------- Premium созламалари ---------- */

export async function getPremiumSettingsAction() {
  await requireAdmin();
  return premium.getPremiumSettings();
}

export async function savePremiumSettingsAction(s: premium.PremiumSettings) {
  return run((ip) => premium.savePremiumSettings(s, ip));
}

/* ---------- Статистика ва журнал ---------- */

export async function statsAction() {
  await requireAdmin();
  return premium.stats();
}

export async function auditAction() {
  await requireAdmin();
  return premium.auditLog(200);
}

/* ---------- Сервер ҳолати ---------- */

export async function serverStatusAction() {
  await requireAdmin();
  const { serverStatus } = await import("@/lib/serverStatus");
  const recorder = await import("@/lib/recorder");
  const autorec = await import("@/lib/autorec");
  const [s, rec, fm, a1, a2] = await Promise.all([
    serverStatus(),
    recorder.recordingStatus(),
    recorder.fm90Status(),
    autorec.getAutoRec("sevinchim"),
    autorec.getAutoRec("fm90"),
  ]);
  return {
    ...s,
    recording: [
      { name: "Севинчим эфири", active: rec.active, finalizing: rec.finalizing, startedAt: rec.startedAt ?? null, bytes: rec.bytes ?? 0, auto: a1.enabled, next: a1.next?.label ?? null },
      { name: "FM 90.8", active: fm.active, finalizing: fm.finalizing, startedAt: fm.startedAt ?? null, bytes: fm.bytes ?? 0, auto: a2.enabled, next: a2.next?.label ?? null },
    ],
  };
}

/* ---------- Ҳостинг (FM Радио саҳифасида очиқ кўрсатилади) ---------- */

export async function getHostingAction() {
  await requireAdmin();
  const { getHosting } = await import("@/lib/hosting");
  return getHosting();
}

export async function saveHostingAction(h: import("@/lib/hosting").Hosting) {
  return run(async (b) => {
    const { saveHosting } = await import("@/lib/hosting");
    saveHosting(h, b);
  }, "Сақланди — FM Радио саҳифасида кўринади");
}

/* ---------- Мурожаатлар ---------- */

export async function listFeedbackAction(status: string, kind: string, page: number) {
  await requireAdmin();
  const fb = await import("@/lib/feedback");
  return fb.listFeedback(String(status), String(kind), Math.max(1, Math.floor(Number(page) || 1)));
}

export async function replyFeedbackAction(id: number, text: string) {
  return run(async (b) => (await import("@/lib/feedback")).replyFeedback(Number(id), String(text ?? ""), b), "Жавоб юборилди");
}

export async function feedbackStatusAction(id: number, status: string) {
  return run(async (b) => (await import("@/lib/feedback")).setFeedbackStatus(Number(id), status as import("@/lib/feedback").Status, b), "Ҳолат ўзгартирилди");
}

export async function feedbackStatsAction() {
  await requireAdmin();
  return (await import("@/lib/feedback")).feedbackStats();
}

/* ---------- Таблардаги рақамлар (жонли) ---------- */

export async function adminCountsAction() {
  await requireAdmin();
  const { db } = await import("@/lib/db");
  const { openCount } = await import("@/lib/feedback");
  const payments = Number((db().prepare("SELECT count(*) n FROM payments WHERE status = 'pending'").get() as { n: number }).n);
  return { payments, feedback: openCount() };
}
