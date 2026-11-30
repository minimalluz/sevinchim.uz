"use server";

import { promises as fs } from "node:fs";
import path from "node:path";
import { headers } from "next/headers";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { AUDIO_DIR, updateContent } from "@/lib/content";
import { SAFE_NAME } from "@/lib/audio";
import * as recorder from "@/lib/recorder";
import * as telegram from "@/lib/telegram";
import * as fm90 from "@/lib/fm90";
import * as autorec from "@/lib/autorec";
import {
  checkPassword, createSession, destroySession, loginFailed, loginThrottle, requireAdmin,
} from "@/lib/auth";
import type { Announcement, Episode, LiveFallback, ScheduleSlot, StreamQuality, Weekday } from "@/lib/types";

export type ActionResult = { ok: true; message?: string } | { ok: false; error: string };

/* ---------- Текширувчи ёрдамчилар ---------- */
const str = (v: unknown, max = 500) => (typeof v === "string" ? v.trim().slice(0, max) : "");
const isTime = (v: string) => /^([01]\d|2[0-3]):[0-5]\d$|^24:00$/.test(v);
const isDate = (v: string) => /^\d{4}-\d{2}-\d{2}$/.test(v) && !Number.isNaN(Date.parse(v));
const isUrl = (v: string) => /^https?:\/\/[^\s]+$/i.test(v);
const newId = (p: string) => p + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);

function refresh() {
  revalidatePath("/", "layout");
}

async function guard<T>(fn: () => Promise<T>): Promise<ActionResult> {
  try {
    await requireAdmin();
    await fn();
    refresh();
    return { ok: true, message: "Сақланди" };
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message : "Хатолик юз берди" };
  }
}

/* ---------- Кириш / чиқиш ---------- */
export async function login(_prev: ActionResult | null, form: FormData): Promise<ActionResult> {
  const h = await headers();
  const ip = h.get("x-forwarded-for")?.split(",")[0].trim() || h.get("x-real-ip") || "local";
  if (!loginThrottle(ip)) return { ok: false, error: "Жуда кўп уриниш. 10 дақиқадан сўнг қайта уриниб кўринг." };
  if (!checkPassword(str(form.get("password"), 200))) {
    loginFailed(ip);
    return { ok: false, error: "Парол нотўғри" };
  }
  await createSession();
  redirect("/admin");
}

export async function logout() {
  await destroySession();
  // Админ мақомидаги аккаунт билан кирилган бўлса — ундан ҳам чиқилади
  const { endSession } = await import("@/lib/users");
  await endSession();
  redirect("/admin");
}

/* ---------- FM радио оқими ---------- */
export async function saveStreams(input: StreamQuality[], fallback: LiveFallback | null): Promise<ActionResult> {
  return guard(async () => {
    const streams = (Array.isArray(input) ? input : [])
      .map((s) => ({
        id: s.id && !String(s.id).startsWith("new-") ? str(s.id, 40) : newId("q"),
        label: str(s.label, 60),
        bitrate: str(s.bitrate, 30),
        url: str(s.url, 1000),
      }))
      // Бутунлай бўш қатор — эътиборсиз
      .filter((s) => s.label || s.bitrate || s.url);
    for (const s of streams) {
      if (!s.label) throw new Error("Сифат номини киритинг");
      if (!isUrl(s.url)) throw new Error(`Нотўғри манзил: ${s.url || "(бўш)"}`);
    }
    const fbUrl = str(fallback?.url, 1000);
    const fbLabel = str(fallback?.label, 60);
    if (fbUrl && !isUrl(fbUrl)) throw new Error(`Нотўғри ҳавола: ${fbUrl}`);
    if (fbUrl && !fbLabel) throw new Error("Муқобил платформа номини киритинг");
    await updateContent((c) => {
      c.streams = streams;
      c.liveFallback = fbUrl ? { label: fbLabel, url: fbUrl } : null;
    });
  });
}

/* ---------- Эфир жадвали ---------- */
export async function saveSchedule(input: ScheduleSlot[]): Promise<ActionResult> {
  return guard(async () => {
    const slots = (Array.isArray(input) ? input : []).map((s) => {
      const day = Number(s.day);
      const slot: ScheduleSlot = {
        id: str(s.id, 40) || newId("s"),
        day: (day >= 1 && day <= 7 ? day : 1) as Weekday,
        start: str(s.start, 5),
        end: str(s.end, 5),
        title: str(s.title, 120),
        own: Boolean(s.own),
      };
      if (!slot.title) throw new Error("Дастур номини киритинг");
      if (!isTime(slot.start) || !isTime(slot.end)) throw new Error(`«${slot.title}»: вақт нотўғри (ЧЧ:ДД)`);
      return slot;
    });
    await updateContent((c) => { c.schedule = slots; });
  });
}

/* ---------- Архив ---------- */
function cleanEpisode(e: Partial<Episode>): Omit<Episode, "id"> {
  const ep = {
    title: str(e.title, 200),
    rubric: str(e.rubric, 80),
    date: str(e.date, 10),
    duration: Math.max(0, Math.round(Number(e.duration) || 0)),
    description: str(e.description, 2000),
    audio: str(e.audio, 1000),
    ...(e.access === "premium" ? { access: "premium" as const } : {}),
    ...(e.download === false ? { download: false } : {}),
  };
  if (!ep.title) throw new Error("Эшиттириш номини киритинг");
  if (!ep.rubric) throw new Error("Рукнни танланг");
  if (!isDate(ep.date)) throw new Error("Сана нотўғри");
  if (!ep.audio.startsWith("/api/audio/") && !isUrl(ep.audio)) throw new Error("Аудио файл юкланмаган");
  return ep;
}

export async function addEpisode(input: Partial<Episode>): Promise<ActionResult> {
  return guard(async () => {
    const ep = cleanEpisode(input);
    await updateContent((c) => {
      c.episodes.unshift({ id: newId("e"), ...ep });
      if (!c.rubrics.includes(ep.rubric)) c.rubrics.push(ep.rubric);
    });
  });
}

export async function updateEpisode(id: string, input: Partial<Episode>): Promise<ActionResult> {
  return guard(async () => {
    const ep = cleanEpisode(input);
    await updateContent((c) => {
      const i = c.episodes.findIndex((x) => x.id === id);
      if (i < 0) throw new Error("Эшиттириш топилмади");
      // Қоралама белгиси таҳрирда сақланади (чоп этиш — алоҳида амал)
      c.episodes[i] = { id, ...ep, ...(c.episodes[i].draft ? { draft: true } : {}) };
      if (!c.rubrics.includes(ep.rubric)) c.rubrics.push(ep.rubric);
    });
  });
}

/** Қораламани сайтда чоп этиш */
export async function publishEpisode(id: string): Promise<ActionResult> {
  return guard(async () => {
    await updateContent((c) => {
      const ep = c.episodes.find((x) => x.id === id);
      if (!ep) throw new Error("Эшиттириш топилмади");
      delete ep.draft;
    });
  });
}

/* ---------- FM 90.8 (алоҳида лойиҳа учун ёзувлар) ---------- */
export type Fm90Info = {
  settings: fm90.Fm90Settings;
  files: fm90.Fm90File[];
  disk: { free: number; total: number };
  /** Оқимдаги каналлар (1 — моно, 2 — стерео; null — ҳали текширилмаган) */
  channels: number | null;
  kbps: number;
};

export async function fm90InfoAction(): Promise<Fm90Info | null> {
  try {
    await requireAdmin();
    const [settings, files, disk] = await Promise.all([fm90.getFm90Settings(), fm90.listFm90(), fm90.diskFree()]);
    const { getSetting } = await import("@/lib/db");
    const ch = Number(getSetting("fm90_channels")) || null;
    return { settings, files, disk, channels: ch, kbps: recorder.FM90_KBPS };
  } catch {
    return null;
  }
}

/* FM 90.8 — бошқа лойиҳа учун API калити */
export async function fm90ApiInfoAction() {
  await requireAdmin();
  const { hasApiToken } = await import("@/lib/fm90api");
  const { getSetting } = await import("@/lib/db");
  return { active: hasApiToken(), createdAt: Number(getSetting("fm90_api_token_at")) || null };
}

export async function fm90ApiRotateAction(): Promise<ActionResult & { token?: string }> {
  try {
    await requireAdmin();
    const { rotateApiToken } = await import("@/lib/fm90api");
    const h = await headers();
    const { adminActor } = await import("@/lib/auth");
    const token = rotateApiToken({ ip: h.get("x-forwarded-for")?.split(",")[0].trim() || "local", actor: await adminActor() });
    return { ok: true, token, message: "Янги калит яратилди — эскиси бекор бўлди" };
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message : "Хатолик" };
  }
}

export async function fm90ApiRevokeAction(): Promise<ActionResult> {
  try {
    await requireAdmin();
    const { revokeApiToken } = await import("@/lib/fm90api");
    const h = await headers();
    const { adminActor } = await import("@/lib/auth");
    revokeApiToken({ ip: h.get("x-forwarded-for")?.split(",")[0].trim() || "local", actor: await adminActor() });
    return { ok: true, message: "Калит ўчирилди — API ёпилди" };
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message : "Хатолик" };
  }
}

/** FM 90.8 оқими моно ёки стерео — ҳозир текшириш */
export async function fm90ProbeAction(): Promise<ActionResult & { channels?: number | null }> {
  try {
    await requireAdmin();
    const st = await fm90.getFm90Settings();
    if (!st.streamUrl) throw new Error("Аввал оқим манзилини киритинг");
    const n = await recorder.probeChannels(st.streamUrl);
    if (!n) throw new Error("Оқимга уланиб бўлмади — манзилни текширинг");
    const { setSetting } = await import("@/lib/db");
    setSetting("fm90_channels", String(n));
    setSetting("fm90_channels_at", String(Date.now()));
    return { ok: true, channels: n, message: n === 1 ? "Оқим МОНО — 48 kbps моно ёзилади" : `Оқим СТЕРЕО (${n} канал) — 48 kbps стерео ёзилади` };
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message : "Хатолик" };
  }
}

export async function fm90SaveSettingsAction(streamUrl: string, maxMinutes: number): Promise<ActionResult> {
  try {
    await requireAdmin();
    const url = str(streamUrl, 1000);
    if (url && !isUrl(url)) throw new Error(`Нотўғри манзил: ${url}`);
    const mins = Math.round(Number(maxMinutes));
    if (!(mins >= 1 && mins <= 720)) throw new Error("Энг кўп давомийлик 1–720 дақиқа бўлиши керак");
    await fm90.saveFm90Settings({ streamUrl: url, maxMinutes: mins });
    return { ok: true, message: "Сақланди" };
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message : "Хатолик" };
  }
}

export async function fm90StartAction(): Promise<ActionResult> {
  try {
    await requireAdmin();
    await recorder.startFm90();
    return { ok: true, message: "Ёзиш бошланди" };
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message : "Хатолик" };
  }
}

export async function fm90StopAction(): Promise<ActionResult> {
  try {
    await requireAdmin();
    await recorder.stopFm90();
    return { ok: true, message: "Ёзиш тўхтатилди ва FM90 папкасига сақланди" };
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message : "Хатолик" };
  }
}

export async function fm90StatusAction(): Promise<recorder.RecordingStatus | null> {
  try {
    await requireAdmin();
    return await recorder.fm90Status();
  } catch {
    return null;
  }
}

export async function fm90DeleteAction(name: string): Promise<ActionResult> {
  try {
    await requireAdmin();
    await fm90.deleteFm90(str(name, 200));
    return { ok: true, message: "Ўчирилди" };
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message : "Хатолик" };
  }
}

/* ---------- Telegram бот ---------- */
export type TelegramInfo = { connected: boolean; username?: string; admins: { id: number; name: string }[] };

export async function telegramInfoAction(): Promise<TelegramInfo | null> {
  try {
    await requireAdmin();
    const s = await telegram.getSettings();
    return s ? { connected: true, username: s.username, admins: s.admins } : { connected: false, admins: [] };
  } catch {
    return null;
  }
}

export async function telegramConnectAction(token: string): Promise<ActionResult> {
  try {
    await requireAdmin();
    const { username } = await telegram.connectBot(str(token, 200));
    return { ok: true, message: `@${username} уланди` };
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message : "Хатолик" };
  }
}

export async function telegramDisconnectAction(): Promise<ActionResult> {
  try {
    await requireAdmin();
    await telegram.disconnectBot();
    return { ok: true, message: "Бот узилди" };
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message : "Хатолик" };
  }
}

export async function telegramLinkCodeAction(): Promise<{ code: string } | null> {
  try {
    await requireAdmin();
    return { code: telegram.createLinkCode() };
  } catch {
    return null;
  }
}

export async function telegramRemoveAdminAction(id: number): Promise<ActionResult> {
  try {
    await requireAdmin();
    await telegram.removeAdmin(Number(id));
    return { ok: true, message: "Ўчирилди" };
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message : "Хатолик" };
  }
}

/* ---------- Эфирни ёзиб олиш ---------- */
export async function startRecordingAction(rubric: string): Promise<ActionResult> {
  try {
    await requireAdmin();
    await recorder.startRecording(str(rubric, 80));
    return { ok: true, message: "Ёзиш бошланди" };
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message : "Хатолик" };
  }
}

export async function stopRecordingAction(): Promise<ActionResult> {
  try {
    await requireAdmin();
    await recorder.stopRecording();
    return { ok: true, message: "Ёзиш тўхтатилди — архивга қоралама бўлиб тушди" };
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message : "Хатолик" };
  }
}

export async function autoRecAction(channel: recorder.ChannelId): Promise<autorec.AutoRecInfo | null> {
  try {
    await requireAdmin();
    return await autorec.getAutoRec(channel === "fm90" ? "fm90" : "sevinchim");
  } catch {
    return null;
  }
}

export async function setAutoRecAction(channel: recorder.ChannelId, enabled: boolean): Promise<ActionResult> {
  try {
    await requireAdmin();
    await autorec.setAutoRec(channel === "fm90" ? "fm90" : "sevinchim", Boolean(enabled));
    return { ok: true, message: enabled ? "Автоматик ёзиш ёқилди" : "Автоматик ёзиш ўчирилди" };
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message : "Хатолик" };
  }
}

export async function getRecordQualityAction() {
  await requireAdmin();
  return recorder.getRecordQuality();
}

export async function setRecordQualityAction(kbps: number, mono: boolean): Promise<ActionResult> {
  try {
    await requireAdmin();
    await recorder.setRecordQuality(Math.round(Number(kbps)), Boolean(mono));
    return { ok: true, message: "Сақланди — кейинги ёзувдан бошлаб шу сифатда ёзилади" };
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message : "Хатолик" };
  }
}

/** Соатлик ёзувлар номи: { "19:00": "FM дастур", … } */
export async function saveProgramNamesAction(names: Record<string, string>): Promise<ActionResult> {
  try {
    await requireAdmin();
    const clean: Record<string, string> = {};
    for (const [k, v] of Object.entries(names ?? {}).slice(0, 48)) {
      if (!/^([01]\d|2[0-3]):[0-5]\d$/.test(k)) continue;
      const name = str(v, 80);
      if (name) clean[k] = name;
    }
    await autorec.setProgramNames(clean);
    // Янги ном рукнлар рўйхатида ҳам бўлсин (саралаш тугмалари учун)
    await updateContent((c) => {
      for (const n of Object.values(clean)) if (!c.rubrics.includes(n)) c.rubrics.push(n);
    });
    return { ok: true, message: "Дастур номлари сақланди — кейинги ёзувлардан бошлаб ишлатилади" };
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message : "Хатолик" };
  }
}

export async function setRetentionAction(days: number): Promise<ActionResult> {
  try {
    await requireAdmin();
    const d = Math.round(Number(days));
    if (!(Number.isInteger(d) && d >= 0 && d <= 3650)) throw new Error("Кунлар сони 0–3650 (0 — ўчирилмайди)");
    if (d > 0 && d < 7) throw new Error("Камида 7 кун бўлсин (тасодифан ҳамма ёзувни ўчириб юбормаслик учун)");
    await autorec.setRetention(d);
    // Янги муддат бўйича дарҳол текширамиз
    const { purgeOldRecordings } = await import("@/lib/retention");
    const n = await purgeOldRecordings();
    return { ok: true, message: d ? `Сақланди: ${d} кундан эски ёзувлар ўзи ўчади${n ? ` (ҳозир ${n} та ўчирилди)` : ""}` : "Сақланди: эски ёзувлар ўчирилмайди" };
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message : "Хатолик" };
  }
}

export async function saveAutoScheduleAction(
  channel: recorder.ChannelId,
  v: { days: number[]; ranges: { start: string; end: string }[] },
): Promise<ActionResult> {
  try {
    await requireAdmin();
    const days = [...new Set((Array.isArray(v?.days) ? v.days : []).map(Number))]
      .filter((d) => Number.isInteger(d) && d >= 1 && d <= 7)
      .sort() as Weekday[];
    const list = (Array.isArray(v?.ranges) ? v.ranges : []).slice(0, 6).map((r) => ({ start: str(r?.start, 5), end: str(r?.end, 5) }));
    if (list.length === 0) throw new Error("Камида битта вақт оралиғини киритинг");
    const toMin = (t: string) => Number(t.slice(0, 2)) * 60 + Number(t.slice(3, 5));
    for (const r of list) {
      if (!isTime(r.start) || !isTime(r.end)) throw new Error("Вақтни ЧЧ:ДД кўринишида киритинг");
      if (r.start === r.end) throw new Error("Бошланиш ва тугаш вақти бир хил бўлмасин");
    }
    // Оралиқлар бир-бирига тўғри келмасин (ярим тундан ўтмайдиганлари учун)
    const sorted = [...list].sort((a, b) => toMin(a.start) - toMin(b.start));
    for (let i = 1; i < sorted.length; i++) {
      const prevEnd = toMin(sorted[i - 1].end) <= toMin(sorted[i - 1].start) ? 1440 : toMin(sorted[i - 1].end);
      if (toMin(sorted[i].start) < prevEnd) throw new Error(`Вақт оралиқлари устма-уст тушяпти: ${sorted[i - 1].start}–${sorted[i - 1].end} ва ${sorted[i].start}–${sorted[i].end}`);
    }
    await autorec.setSchedule(channel === "fm90" ? "fm90" : "sevinchim", { days, ranges: sorted });
    return { ok: true, message: "Жадвал сақланди" };
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message : "Хатолик" };
  }
}

export async function recordingStatusAction(): Promise<recorder.RecordingStatus | null> {
  try {
    await requireAdmin();
    return await recorder.recordingStatus();
  } catch {
    return null;
  }
}

export async function deleteEpisode(id: string): Promise<ActionResult> {
  return guard(async () => {
    let removed: Episode | undefined;
    const content = await updateContent((c) => {
      removed = c.episodes.find((x) => x.id === id);
      c.episodes = c.episodes.filter((x) => x.id !== id);
    });
    // Бошқа эшиттиришда ишлатилмаса — аудио файлни ҳам ўчирамиз (демо файллар қолади)
    const file = removed?.audio.startsWith("/api/audio/") ? removed.audio.slice("/api/audio/".length) : "";
    if (file && SAFE_NAME.test(file) && !file.startsWith("demo-") && !content.episodes.some((e) => e.audio === removed!.audio)) {
      await fs.unlink(path.join(AUDIO_DIR, file)).catch(() => undefined);
    }
  });
}

export async function saveRubrics(input: string[]): Promise<ActionResult> {
  return guard(async () => {
    const list = [...new Set((Array.isArray(input) ? input : []).map((r) => str(r, 80)).filter(Boolean))];
    await updateContent((c) => {
      // Ишлатилаётган рукнлар ўчиб кетмаслиги керак
      for (const e of c.episodes) if (!list.includes(e.rubric)) list.push(e.rubric);
      c.rubrics = list;
    });
  });
}

/* ---------- Анонслар ---------- */
export async function saveAnnouncements(input: Announcement[]): Promise<ActionResult> {
  return guard(async () => {
    const list = (Array.isArray(input) ? input : []).map((a) => {
      const item = { id: str(a.id, 40) || newId("a"), title: str(a.title, 200), date: str(a.date, 10), text: str(a.text, 1000) };
      if (!item.title) throw new Error("Анонс сарлавҳасини киритинг");
      if (!isDate(item.date)) throw new Error(`«${item.title}»: сана нотўғри`);
      return item;
    });
    list.sort((a, b) => b.date.localeCompare(a.date));
    await updateContent((c) => { c.announcements = list; });
  });
}
