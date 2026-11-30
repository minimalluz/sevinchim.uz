"use client";

import { useCallback, useEffect, useRef, useState, useTransition, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import type { Announcement, Episode, LiveFallback, ScheduleSlot, SiteContent, StreamQuality, Weekday } from "@/lib/types";
import { WEEKDAYS, formatDate, formatDuration, formatTime, onAir } from "@/lib/format";
import type { RecordingStatus } from "@/lib/recorder";
import { UPLOAD_CHUNK } from "@/lib/audio";
import { PaymentsAdmin, PremiumAdmin, UsersAdmin } from "./MembersAdmin";
import { ServerAdmin } from "./ServerAdmin";
import { FeedbackAdmin } from "./FeedbackAdmin";
import { adminCountsAction } from "@/app/admin/users-actions";
import {
  addEpisode, autoRecAction, deleteEpisode, getRecordQualityAction, saveAutoScheduleAction, saveProgramNamesAction, setAutoRecAction, setRecordQualityAction, setRetentionAction, logout, publishEpisode, recordingStatusAction, saveAnnouncements, saveSchedule,
  saveStreams, startRecordingAction, stopRecordingAction, updateEpisode,
  telegramConnectAction, telegramDisconnectAction, telegramInfoAction, telegramLinkCodeAction, telegramRemoveAdminAction,
  fm90ApiInfoAction, fm90ApiRevokeAction, fm90ApiRotateAction, fm90DeleteAction, fm90InfoAction, fm90ProbeAction, fm90SaveSettingsAction, fm90StartAction, fm90StatusAction, fm90StopAction,
  type ActionResult, type TelegramInfo, type Fm90Info,
} from "@/app/admin/actions";

/* ---------- Умумий элементлар ---------- */
const input =
  "min-h-11 w-full rounded-xl border border-line bg-bg px-3 text-[15px] text-ink placeholder:text-muted/60 focus:border-brand focus:outline-none";
const btn = "inline-flex min-h-11 items-center justify-center gap-2 rounded-full px-5 text-sm font-semibold transition disabled:opacity-50";
const btnPrimary = `${btn} bg-brand-gradient text-white`;
const btnGhost = `${btn} border border-line text-ink hover:bg-white/5`;
const btnDanger = `${btn} text-live hover:bg-live/10`;

const today = () => new Date(Date.now() + 5 * 3600e3).toISOString().slice(0, 10);
const tmpId = () => "new-" + Math.random().toString(36).slice(2, 8);

function Field({ label, children, className = "" }: { label: string; children: ReactNode; className?: string }) {
  return (
    <label className={`grid gap-1.5 ${className}`}>
      <span className="text-xs font-semibold text-muted">{label}</span>
      {children}
    </label>
  );
}

function useSaver() {
  const [pending, start] = useTransition();
  const [result, setResult] = useState<ActionResult | null>(null);
  const run = (fn: () => Promise<ActionResult>, after?: () => void) =>
    start(async () => {
      const r = await fn();
      setResult(r);
      if (r.ok) after?.();
      setTimeout(() => setResult(null), 4000);
    });
  const status = result && (
    <span role="status" className={`text-sm font-semibold ${result.ok ? "text-mint" : "text-live"}`}>
      {result.ok ? `✓ ${result.message ?? "Сақланди"}` : result.error}
    </span>
  );
  return { pending, run, status };
}

/* ---------- Асосий панел ---------- */
const TABS = [
  { id: "archive", label: "Архив" },
  { id: "schedule", label: "Эфир жадвали" },
  { id: "stream", label: "FM оқим" },
  { id: "news", label: "Анонслар" },
  { id: "fm90", label: "FM90.8" },
  { id: "telegram", label: "Telegram" },
  { id: "users", label: "Фойдаланувчилар" },
  { id: "payments", label: "Тўловлар" },
  { id: "feedback", label: "Мурожаатлар" },
  { id: "premium", label: "Premium" },
  { id: "server", label: "Сервер" },
] as const;
type Tab = (typeof TABS)[number]["id"];

export function AdminDashboard({ content, pendingPayments: initialPayments = 0, newFeedback: initialFeedback = 0 }: { content: SiteContent; pendingPayments?: number; newFeedback?: number }) {
  // Таблардаги рақамлар: амалдан кейин, таб алмашганда ва ҳар дақиқада янгиланади
  // (масалан, тўлов Telegram ботдан тасдиқланса ҳам)
  const [counts, setCounts] = useState({ payments: initialPayments, feedback: initialFeedback });
  const refreshCounts = useCallback(() => {
    adminCountsAction().then(setCounts).catch(() => undefined);
  }, []);
  useEffect(() => {
    const id = setInterval(refreshCounts, 60_000);
    return () => clearInterval(id);
  }, [refreshCounts]);
  const pendingPayments = counts.payments;
  const newFeedback = counts.feedback;
  // Текширилмаган тўлов бўлса — панел шу бўлимдан очилади
  const [tab, setTab] = useState<Tab>(initialPayments > 0 ? "payments" : "archive");
  useEffect(() => refreshCounts(), [tab, refreshCounts]);
  return (
    <div className="py-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="font-display text-2xl font-bold md:text-3xl">Бошқарув панели</h1>
        <form action={logout}><button className={btnGhost}>Чиқиш</button></form>
      </div>

      <div className="no-scrollbar -mx-4 mt-6 flex gap-2 overflow-x-auto px-4 md:mx-0 md:flex-wrap md:overflow-visible md:px-0" role="tablist">
        {TABS.map((t) => (
          <button
            key={t.id}
            role="tab"
            aria-selected={tab === t.id}
            onClick={() => setTab(t.id)}
            className={`min-h-11 shrink-0 rounded-full px-5 text-sm font-semibold ${tab === t.id ? "bg-ink text-bg" : "bg-surface text-muted"}`}
          >
            {t.label}
            {t.id === "payments" && pendingPayments > 0 && (
              <span className="ml-2 rounded-full bg-live px-2 py-0.5 text-xs font-bold text-white">{pendingPayments}</span>
            )}
            {t.id === "feedback" && newFeedback > 0 && (
              <span className="ml-2 rounded-full bg-live px-2 py-0.5 text-xs font-bold text-white">{newFeedback}</span>
            )}
          </button>
        ))}
      </div>

      <div className="mt-6">
        {tab === "archive" && (
          <ArchiveAdmin
            episodes={content.episodes}
            rubrics={content.rubrics}
            schedule={content.schedule}
            hasStream={content.streams.length > 0}
          />
        )}
        {tab === "schedule" && <ScheduleAdmin initial={content.schedule} />}
        {tab === "stream" && <StreamAdmin initial={content.streams} fallback={content.liveFallback ?? null} />}
        {tab === "news" && <NewsAdmin initial={content.announcements} />}
        {tab === "fm90" && <Fm90Admin />}
        {tab === "telegram" && <TelegramAdmin />}
        {tab === "users" && <UsersAdmin />}
        {tab === "payments" && <PaymentsAdmin onCount={refreshCounts} />}
        {tab === "feedback" && <FeedbackAdmin onChange={refreshCounts} />}
        {tab === "premium" && <PremiumAdmin />}
        {tab === "server" && <ServerAdmin />}
      </div>
    </div>
  );
}

/* ---------- Архив: янги аудио юклаш ва таҳрирлаш ---------- */
function readDuration(file: File) {
  return new Promise<number>((resolve) => {
    const url = URL.createObjectURL(file);
    const a = new Audio();
    a.preload = "metadata";
    a.onloadedmetadata = () => { resolve(Number.isFinite(a.duration) ? a.duration : 0); URL.revokeObjectURL(url); };
    a.onerror = () => { resolve(0); URL.revokeObjectURL(url); };
    a.src = url;
  });
}

type ChunkReply = { uploadId?: string; received?: number; url?: string; error?: string };

/** Битта бўлакни юбориш (юклаш жараёнини кўрсатиш учун XHR) */
function sendChunk(file: File, offset: number, uploadId: string, onLoaded: (n: number) => void) {
  return new Promise<ChunkReply>((resolve, reject) => {
    const blob = file.slice(offset, Math.min(offset + UPLOAD_CHUNK, file.size));
    const xhr = new XMLHttpRequest();
    xhr.open("PUT", "/api/admin/upload");
    xhr.setRequestHeader("X-File-Name", encodeURIComponent(file.name));
    xhr.setRequestHeader("X-File-Size", String(file.size));
    xhr.setRequestHeader("X-Upload-Offset", String(offset));
    if (uploadId) xhr.setRequestHeader("X-Upload-Id", uploadId);
    xhr.upload.onprogress = (e) => onLoaded(e.loaded);
    xhr.onload = () => {
      let data: ChunkReply = {};
      try { data = JSON.parse(xhr.responseText); } catch { /* бўш жавоб */ }
      if (xhr.status >= 200 && xhr.status < 300) resolve(data);
      else if (xhr.status === 409 && typeof data.received === "number") resolve(data);
      else reject(Object.assign(new Error(data.error || `Юклашда хатолик (${xhr.status})`), { fatal: xhr.status < 500 }));
    };
    xhr.onerror = () => reject(Object.assign(new Error("Тармоқ хатолиги"), { fatal: false }));
    xhr.send(blob);
  });
}

/**
 * Файлни 50 МБ лик бўлакларда юклаш. Тармоқ узилса, ўша бўлакдан
 * бошлаб 3 мартагача қайта уринади. Охирида аудио манзилини қайтаради.
 */
async function uploadFile(file: File, onProgress: (p: number) => void) {
  let offset = 0;
  let uploadId = "";
  let retries = 0;
  while (true) {
    try {
      const r = await sendChunk(file, offset, uploadId, (n) => onProgress((offset + n) / file.size));
      if (r.url) {
        onProgress(1);
        return r.url;
      }
      if (r.uploadId) uploadId = r.uploadId;
      if (typeof r.received !== "number") throw Object.assign(new Error("Сервер жавоби нотўғри"), { fatal: true });
      offset = r.received;
      retries = 0;
      onProgress(offset / file.size);
    } catch (e) {
      const fatal = (e as { fatal?: boolean }).fatal;
      if (fatal || retries >= 3 || offset === 0 && !uploadId) throw e;
      retries += 1;
      await new Promise((res) => setTimeout(res, 2000 * retries));
    }
  }
}

function EpisodeFields({ value, onChange, rubrics }: { value: Partial<Episode>; onChange: (v: Partial<Episode>) => void; rubrics: string[] }) {
  const [customRubric, setCustomRubric] = useState(false);
  return (
    <div className="grid gap-3 md:grid-cols-2">
      <Field label="Эшиттириш номи" className="md:col-span-2">
        <input className={input} value={value.title ?? ""} onChange={(e) => onChange({ ...value, title: e.target.value })} required maxLength={200} />
      </Field>
      <Field label="Рукн">
        {customRubric ? (
          <input className={input} value={value.rubric ?? ""} placeholder="Янги рукн номи" onChange={(e) => onChange({ ...value, rubric: e.target.value })} />
        ) : (
          <select
            className={input}
            value={value.rubric ?? ""}
            onChange={(e) => {
              if (e.target.value === "__new") { setCustomRubric(true); onChange({ ...value, rubric: "" }); }
              else onChange({ ...value, rubric: e.target.value });
            }}
          >
            <option value="" disabled>Танланг…</option>
            {rubrics.map((r) => <option key={r} value={r}>{r}</option>)}
            <option value="__new">+ Янги рукн</option>
          </select>
        )}
      </Field>
      <Field label="Эфир санаси">
        <input type="date" className={input} value={value.date ?? ""} onChange={(e) => onChange({ ...value, date: e.target.value })} />
      </Field>
      <Field label="Қисқача тавсиф" className="md:col-span-2">
        <textarea className={`${input} min-h-24 py-2`} value={value.description ?? ""} onChange={(e) => onChange({ ...value, description: e.target.value })} maxLength={2000} />
      </Field>
      <Field label="Қаерда туради">
        <select
          className={input}
          value={value.access === "premium" ? "premium" : "free"}
          onChange={(e) => onChange({ ...value, access: e.target.value === "premium" ? "premium" : undefined })}
        >
          <option value="free">Архив — ҳамма учун очиқ</option>
          <option value="premium">PREMIUM саҳифаси — FM 102.7 дастурлари (фақат обуначилар)</option>
        </select>
      </Field>
      <label className="flex min-h-11 items-center gap-2 self-end text-sm">
        <input
          type="checkbox"
          className="size-5 accent-[var(--color-brand)]"
          checked={value.download !== false}
          onChange={(e) => onChange({ ...value, download: e.target.checked ? undefined : false })}
        />
        Premium обуначилар юклаб ола олади
      </label>
    </div>
  );
}

/* ---------- Эфирни ёзиб олиш ---------- */
const clock = (ms: number) => new Date(ms + 5 * 3600e3).toISOString().slice(11, 16); // Тошкент вақти

type AutoInfo = Awaited<ReturnType<typeof autoRecAction>>;

/** Автоматик ёзиш маълумоти: панелни очиқ турганда ҳам янгилаб турамиз */
function useAutoRec(channel: "sevinchim" | "fm90", dep: unknown) {
  const [info, setInfo] = useState<AutoInfo>(null);
  const reload = useCallback(async () => setInfo(await autoRecAction(channel)), [channel]);
  useEffect(() => {
    void reload();
  }, [reload, dep]);
  return [info, reload] as const;
}

/** Вақт оралиқларидан соатлик бўлаклар: 19:00–22:00 → 19–20, 20–21, 21–22 */
function hoursOf(ranges: { start: string; end: string }[]) {
  const toMin = (t: string) => Number(t.slice(0, 2)) * 60 + Number(t.slice(3, 5));
  const fmt = (m: number) => `${String(Math.floor(m / 60) % 24).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}`;
  const out: { start: string; end: string }[] = [];
  for (const r of ranges) {
    if (!/^\d{2}:\d{2}$/.test(r.start) || !/^\d{2}:\d{2}$/.test(r.end)) continue;
    const a = toMin(r.start);
    let b = toMin(r.end);
    if (b <= a) b += 1440;
    for (let t = a; t < b && out.length < 48; ) {
      const next = Math.min(b, (Math.floor(t / 60) + 1) * 60);
      out.push({ start: fmt(t), end: fmt(next) });
      t = next;
    }
  }
  return out;
}

/** Жадвал бўйича автоматик ёзиш — ёқиш/ўчириш (FM90 учун кун ва вақт ҳам) */
function AutoRecToggle({ channel, canRecord, info, reload }: {
  channel: "sevinchim" | "fm90";
  canRecord: boolean;
  info: AutoInfo;
  reload: () => Promise<void>;
}) {
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<ActionResult | null>(null);
  const [sched, setSched] = useState<{ days: number[]; ranges: { start: string; end: string }[] } | null>(null);
  useEffect(() => {
    if (info?.schedule && !sched) setSched({ days: [...info.schedule.days], ranges: info.schedule.ranges.map((r) => ({ ...r })) });
  }, [info, sched]);
  const [names, setNames] = useState<Record<string, string> | null>(null);
  useEffect(() => {
    if (info && names === null) setNames({ ...info.programNames });
  }, [info, names]);
  const [quality, setQuality] = useState<{ kbps: number; mono: boolean } | null>(null);
  useEffect(() => {
    if (channel === "sevinchim") void getRecordQualityAction().then(setQuality).catch(() => undefined);
  }, [channel]);
  const [keep, setKeep] = useState<number | null>(null);
  useEffect(() => {
    if (info && keep === null) setKeep(info.retentionDays);
  }, [info, keep]);
  const setRange = (i: number, patch: Partial<{ start: string; end: string }>) =>
    sched && setSched({ ...sched, ranges: sched.ranges.map((r, j) => (j === i ? { ...r, ...patch } : r)) });

  const run = async (fn: () => Promise<ActionResult>) => {
    setBusy(true);
    setMsg(null);
    const r = await fn();
    setMsg(r.ok && fn === toggleFn ? null : r);
    await reload();
    setBusy(false);
  };
  const toggleFn = () => setAutoRecAction(channel, !info?.enabled);

  if (!info) return null;
  const days = ([1, 2, 3, 4, 5, 6, 7] as Weekday[]);
  return (
    <div className="mt-4 rounded-2xl border border-white/8 bg-bg/40 p-4">
      <label className="flex cursor-pointer items-start gap-3">
        <input
          type="checkbox"
          className="mt-1 size-5 shrink-0 accent-[var(--color-brand)]"
          checked={info.enabled}
          disabled={busy || (!canRecord && !info.enabled)}
          onChange={() => void run(toggleFn)}
        />
        <span>
          <span className="font-semibold">Жадвал бўйича автоматик ёзиш</span>
          <span className="mt-1 block text-sm text-muted">
            Пастда белгиланган кунлар ва вақтда ўзи ёзилади. Ёзув <b className="text-ink">соатма-соат</b> бўлинади: соат бошида
            бошланади, соат охирида тугайди (масалан, 19:00–22:00 — 3 та файл). Бир кунда бир нечта вақт оралиғи бўлиши мумкин.{" "}
            {channel === "sevinchim"
              ? <>Ҳар бир соат <b className="text-ink">дарҳол PREMIUM саҳифасига</b> чиқади — фақат PREMIUM обуначилар тинглайди. Номи пастдаги «Ҳар бир соатдаги дастур номи»дан олинади.</>
              : "Ҳар бир соат FM90 папкасига алоҳида файл бўлиб тушади."}{" "}
            Эфир пайтида тўхтатсангиз, шу эфирнинг қолган соатлари ёзилмайди.
          </span>
          {info.enabled && info.next && (
            <span className="mt-2 block text-sm font-semibold text-mint">
              Кейинги ёзув: {info.next.label}–{clock(info.next.endsAt)}
            </span>
          )}
          {info.enabled && !info.next && (
            <span className="mt-2 block text-sm text-gold">
              Ёзиш кунлари танланмаган.
            </span>
          )}
        </span>
      </label>

      {sched && (
        <div className="mt-4 grid gap-3 border-t border-white/8 pt-4">
          <div className="flex flex-wrap gap-2" role="group" aria-label="Ёзиш кунлари">
            {days.map((d) => {
              const on = sched.days.includes(d);
              return (
                <button
                  key={d}
                  type="button"
                  aria-pressed={on}
                  className={`min-h-11 min-w-12 rounded-xl border px-3 text-sm font-semibold transition ${on ? "border-brand bg-brand/20 text-ink" : "border-white/10 text-muted hover:bg-white/5"}`}
                  onClick={() => setSched({ ...sched, days: on ? sched.days.filter((x) => x !== d) : [...sched.days, d] })}
                >
                  {WEEKDAYS[d].slice(0, 2)}
                </button>
              );
            })}
          </div>
          <div className="grid gap-2" role="group" aria-label="Вақт оралиқлари">
            {sched.ranges.map((r, i) => (
              <div key={i} className="flex flex-wrap items-end gap-3">
                <Field label={`${i + 1}-оралиқ: бошланиши`}><input type="time" className={input} value={r.start} onChange={(e) => setRange(i, { start: e.target.value })} /></Field>
                <Field label="тугаши"><input type="time" className={input} value={r.end} onChange={(e) => setRange(i, { end: e.target.value })} /></Field>
                {sched.ranges.length > 1 && (
                  <button
                    type="button"
                    className={btnDanger}
                    aria-label={`${i + 1}-оралиқни ўчириш`}
                    onClick={() => setSched({ ...sched, ranges: sched.ranges.filter((_, j) => j !== i) })}
                  >
                    Ўчириш
                  </button>
                )}
              </div>
            ))}
          </div>
          <div className="flex flex-wrap gap-3">
            {sched.ranges.length < 6 && (
              <button type="button" className={btnGhost} onClick={() => setSched({ ...sched, ranges: [...sched.ranges, { start: "", end: "" }] })}>
                + Вақт оралиғи
              </button>
            )}
            <button className={btnPrimary} disabled={busy} onClick={() => void run(() => saveAutoScheduleAction(channel, sched))}>Сақлаш</button>
          </div>
        </div>
      )}
      {channel === "sevinchim" && sched && names && (
        <div className="mt-4 grid gap-3 border-t border-white/8 pt-4">
          <div>
            <p className="text-sm font-semibold">Ҳар бир соатдаги дастур номи</p>
            <p className="text-xs text-muted">
              Ёзувлар шу ном билан сақланади ва PREMIUM саҳифасида шу ном бўйича гуруҳланади. Бўш қолса — «Эфир жадвали»даги дастур номи
              ёки «Эфир ёзуви».
            </p>
          </div>
          <div className="grid gap-2 sm:grid-cols-2">
            {hoursOf(sched.ranges).map((h) => (
              <Field key={h.start} label={`${h.start}–${h.end}`}>
                <input
                  className={input}
                  value={names[h.start] ?? ""}
                  maxLength={80}
                  placeholder="Дастур номи"
                  onChange={(e) => setNames({ ...names, [h.start]: e.target.value })}
                />
              </Field>
            ))}
          </div>
          <div>
            <button className={btnGhost} disabled={busy} onClick={() => void run(() => saveProgramNamesAction(names))}>Номларни сақлаш</button>
          </div>
        </div>
      )}
      {channel === "sevinchim" && quality && sched && (() => {
        // Ҳажм: kbps × 3600 / 8 = КБ/соат; сақланадиган соатлар — жадвал × сақлаш муддати
        const mbHour = (quality.kbps * 3600) / 8 / 1024;
        const hoursPerWeek = hoursOf(sched.ranges).length * sched.days.length;
        const days = keep && keep > 0 ? keep : 90;
        const gb = (mbHour * hoursPerWeek * (days / 7)) / 1024;
        return (
          <div className="mt-4 grid gap-3 border-t border-white/8 pt-4">
            <div>
              <p className="text-sm font-semibold">Ёзув сифати (жойни тежаш)</p>
              <p className="text-xs text-muted">Ҳажмни сифат (kbps) белгилайди. Радио оқими моно — «Моно» билан шу ҳажмда овоз тиниқроқ бўлади. Янги сифат кейинги ёзувдан бошлаб ишлайди.</p>
            </div>
            <div className="flex flex-wrap items-end gap-3">
              <Field label="Сифат">
                <select className={`${input} w-auto`} value={quality.kbps} onChange={(e) => setQuality({ ...quality, kbps: Number(e.target.value) })}>
                  {[32, 40, 48, 64, 96, 128].map((k) => (
                    <option key={k} value={k}>
                      {k} kbps — соатига ~{Math.round((k * 3600) / 8 / 1024)} МБ{k === 48 ? " (тавсия)" : k === 32 ? " (энг кичик)" : ""}
                    </option>
                  ))}
                </select>
              </Field>
              <label className="flex min-h-11 items-center gap-2 text-sm">
                <input type="checkbox" className="size-5 accent-[var(--color-brand)]" checked={quality.mono} onChange={(e) => setQuality({ ...quality, mono: e.target.checked })} />
                Моно
              </label>
              <button className={btnGhost} disabled={busy} onClick={() => void run(() => setRecordQualityAction(quality.kbps, quality.mono))}>Сақлаш</button>
            </div>
            <p className="text-xs text-muted">
              Ҳафтасига {hoursPerWeek} соат ёзилади → {days} кунлик ёзувлар тахминан <b className="text-ink">{gb.toFixed(1)} ГБ</b> жой эгаллайди.
              {quality.kbps <= 32 ? " Мусиқа сифати сезиларли пасаяди." : ""}
            </p>
          </div>
        );
      })()}
      {channel === "sevinchim" && keep !== null && (
        <div className="mt-4 flex flex-wrap items-end gap-3 border-t border-white/8 pt-4">
          <Field label="Эски ёзувларни ўчириш (кун, 0 — ўчирилмайди)">
            <input type="number" min={0} max={3650} className={`${input} w-32`} value={keep} onChange={(e) => setKeep(Number(e.target.value))} />
          </Field>
          <button className={btnGhost} disabled={busy} onClick={() => void run(() => setRetentionAction(keep))}>Сақлаш</button>
          <p className="basis-full text-xs text-muted">
            Фақат жадвал бўйича автоматик ёзилган PREMIUM ёзувлар ўчади (диск тўлмаслиги учун). Қўлда юкланган ва «Архив»га ўтказилган
            дастурларга тегилмайди.
          </p>
        </div>
      )}
      {msg && (
        <p className={`mt-2 text-sm font-semibold ${msg.ok ? "text-mint" : "text-live"}`} role={msg.ok ? "status" : "alert"}>
          {msg.ok ? `✓ ${msg.message}` : msg.error}
        </p>
      )}
    </div>
  );
}

function RecorderPanel({ rubrics, schedule, hasStream }: { rubrics: string[]; schedule: ScheduleSlot[]; hasStream: boolean }) {
  const router = useRouter();
  const [status, setStatus] = useState<RecordingStatus | null>(null);
  const [rubric, setRubric] = useState(rubrics[0] ?? "");
  const [now, setNow] = useState(() => Date.now());
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<ActionResult | null>(null);
  const wasActive = useRef(false);
  const [auto, loadAuto] = useAutoRec("sevinchim", status?.active);

  const poll = useCallback(async () => {
    const st = await recordingStatusAction();
    if (!st) return;
    setStatus(st);
    // Ёзув тугаб, қоралама пайдо бўлса — рўйхатни янгилаймиз
    if (wasActive.current && !st.active && !st.finalizing) router.refresh();
    wasActive.current = st.active || st.finalizing;
  }, [router]);

  // Ҳозир эфирдаги муаллифлик дастури бўлса — рукнни ўзи танлаймиз
  useEffect(() => {
    const cur = onAir(schedule).current;
    if (cur?.own && rubrics.includes(cur.title)) setRubric(cur.title);
  }, [schedule, rubrics]);

  useEffect(() => {
    void poll();
    const active = status?.active || status?.finalizing;
    const id = setInterval(() => void poll(), active ? 3000 : 20000);
    return () => clearInterval(id);
  }, [poll, status?.active, status?.finalizing]);

  useEffect(() => {
    if (!status?.active) return;
    const id = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(id);
  }, [status?.active]);

  const start = async () => {
    setBusy(true);
    setMsg(null);
    const r = await startRecordingAction(rubric);
    setMsg(r.ok ? null : r);
    await poll();
    setBusy(false);
  };

  const stop = async () => {
    if (!confirm("Ёзишни тўхтатайми? Ёзув архивга қоралама бўлиб тушади.")) return;
    setBusy(true);
    const r = await stopRecordingAction();
    setMsg(r);
    await poll();
    router.refresh();
    setBusy(false);
  };

  const active = status?.active;
  const elapsed = active && status?.startedAt ? Math.max(0, (now - status.startedAt) / 1000) : 0;

  return (
    <section
      className={`rounded-[var(--radius-card)] border p-5 ${active ? "border-live/60 bg-live/[0.07]" : "border-white/8 bg-surface"}`}
      aria-label="Эфирни ёзиб олиш"
    >
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="font-display text-lg font-bold">Эфирни ёзиб олиш</h2>
        {active && (
          <span className="inline-flex items-center gap-2 rounded-full bg-live px-3 py-1 text-xs font-bold text-white">
            <span className="size-2 rounded-full bg-white animate-pulse-dot" /> ЁЗИЛМОҚДА
          </span>
        )}
      </div>

      {status === null ? (
        <div className="mt-4 h-24 animate-pulse rounded-2xl bg-white/5" />
      ) : status.finalizing ? (
        <p className="mt-4 text-muted" role="status">Ёзув сақланмоқда… (бир неча сония)</p>
      ) : active ? (
        <div className="mt-4 grid gap-4">
          <div className="flex flex-wrap items-end gap-x-8 gap-y-2">
            <p className="font-display text-5xl font-extrabold tabular-nums" aria-live="off">{formatTime(elapsed)}</p>
            <div className="text-sm text-muted">
              <p><b className="text-ink">{status.rubric}</b></p>
              <p>{((status.bytes ?? 0) / 1048576).toFixed(1)} МБ ёзилди</p>
              <p>
                {auto?.segEnd
                  ? <>Бу соат {clock(auto.segEnd)} да тугайди{auto.occEnd && auto.occEnd > auto.segEnd ? <>, кейинги соат ўзи бошланади (эфир {clock(auto.occEnd)} гача)</> : null}</>
                  : <>Автоматик тўхтайди: {clock((status.startedAt ?? 0) + status.maxSeconds * 1000)} да</>}
              </p>
            </div>
          </div>
          {!status.connected && <p className="text-sm text-gold" role="status">Оқимга қайта уланмоқда…</p>}
          {status.reconnects ? <p className="text-xs text-muted">Узилишлар: {status.reconnects} марта (ёзилган қисмлар бирлаштирилади)</p> : null}
          <button className={`${btn} min-h-14 bg-ink px-8 text-base text-bg`} disabled={busy} onClick={stop}>
            ■ Тўхтатиш ва сақлаш
          </button>
        </div>
      ) : (
        <div className="mt-3 grid gap-3">
          <p className="text-sm text-muted">
            Эфир бошланганда тугмани босинг. Ёзув архивга <b className="text-ink">қоралама</b> бўлиб тушади — тинглаб кўриб, кейин чоп этасиз.
            Тўхтатиш эсдан чиқса, {Math.round(status.maxSeconds / 60)} дақиқадан кейин ўзи тўхтайди.
          </p>
          {!hasStream ? (
            <p className="rounded-xl bg-gold/10 px-3 py-2 text-sm text-gold">
              Ёзиш учун аввал «FM оқим» бўлимига радионинг расмий оқим манзилини киритинг.
            </p>
          ) : (
            <div className="flex flex-wrap items-end gap-3">
              <Field label="Рукн (муаллифлик дастури)" className="min-w-56 flex-1">
                <select className={input} value={rubric} onChange={(e) => setRubric(e.target.value)}>
                  {rubrics.map((r) => <option key={r} value={r}>{r}</option>)}
                </select>
              </Field>
              <button className={`${btn} min-h-14 bg-live px-8 text-base text-white`} disabled={busy || !rubric} onClick={start}>
                ● Ёзишни бошлаш
              </button>
            </div>
          )}
        </div>
      )}

      {status?.lastDraft && !active && (
        <p className="mt-3 text-sm font-semibold text-mint" role="status">
          ✓ «{status.lastDraft.title}» архивга қоралама бўлиб тушди — пастда текшириб, чоп этинг.
        </p>
      )}
      {status?.lastError && <p className="mt-2 text-sm text-gold" role="status">{status.lastError}</p>}
      {msg && !msg.ok && <p className="mt-2 text-sm font-semibold text-live" role="alert">{msg.error}</p>}
      <AutoRecToggle channel="sevinchim" canRecord={hasStream} info={auto} reload={loadAuto} />
    </section>
  );
}

function ArchiveAdmin({
  episodes, rubrics, schedule, hasStream,
}: { episodes: Episode[]; rubrics: string[]; schedule: ScheduleSlot[]; hasStream: boolean }) {
  const [draft, setDraft] = useState<Partial<Episode>>({ date: today(), rubric: rubrics[0] ?? "" });
  const [file, setFile] = useState<File | null>(null);
  const [progress, setProgress] = useState<number | null>(null);
  const [uploadError, setUploadError] = useState<string | null>(null);
  const [editing, setEditing] = useState<string | null>(null);
  const [editDraft, setEditDraft] = useState<Partial<Episode>>({});
  const fileRef = useRef<HTMLInputElement>(null);
  const saver = useSaver();

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setUploadError(null);
    if (!file) { setUploadError("Аудио файлни танланг"); return; }
    try {
      const duration = await readDuration(file);
      setProgress(0);
      const audio = await uploadFile(file, setProgress);
      saver.run(() => addEpisode({ ...draft, audio, duration }), () => {
        setDraft({ date: today(), rubric: draft.rubric });
        setFile(null);
        if (fileRef.current) fileRef.current.value = "";
      });
    } catch (err) {
      setUploadError((err as Error).message);
    } finally {
      setProgress(null);
    }
  };

  return (
    <div className="grid gap-8">
      <RecorderPanel rubrics={rubrics} schedule={schedule} hasStream={hasStream} />
      <form onSubmit={submit} className="rounded-[var(--radius-card)] border border-white/8 bg-surface p-5">
        <h2 className="font-display text-lg font-bold">Янги эшиттириш қўшиш</h2>
        <div className="mt-4 grid gap-3">
          <Field label="Аудио файл (MP3, M4A, AAC, OGG — 1 ГБ гача)">
            <input
              ref={fileRef}
              type="file"
              accept="audio/*,.mp3,.m4a,.aac,.ogg,.opus,.wav"
              onChange={(e) => setFile(e.target.files?.[0] ?? null)}
              className="block w-full text-sm text-muted file:mr-3 file:min-h-11 file:rounded-full file:border-0 file:bg-ink file:px-4 file:font-semibold file:text-bg"
            />
          </Field>
          <EpisodeFields value={draft} onChange={setDraft} rubrics={rubrics} />
        </div>
        {progress !== null && (
          <div className="mt-4">
            <div className="h-2 overflow-hidden rounded-full bg-white/10">
              <div className="h-full bg-brand transition-[width]" style={{ width: `${Math.round(progress * 100)}%` }} />
            </div>
            <p className="mt-1 text-xs text-muted">Юкланмоқда: {Math.round(progress * 100)}%</p>
          </div>
        )}
        <div className="mt-4 flex flex-wrap items-center gap-3">
          <button className={btnPrimary} disabled={progress !== null || saver.pending}>
            {progress !== null ? "Юкланмоқда…" : "Юклаш ва чоп этиш"}
          </button>
          {uploadError && <span className="text-sm font-semibold text-live" role="alert">{uploadError}</span>}
          {saver.status}
        </div>
      </form>

      <section>
        <h2 className="mb-3 font-display text-lg font-bold">Барча эшиттиришлар ({episodes.length})</h2>
        <ul className="grid gap-2">
          {episodes.map((ep) => (
            <li key={ep.id} className="rounded-2xl border border-white/5 bg-surface p-4">
              {editing === ep.id ? (
                <div className="grid gap-3">
                  <EpisodeFields value={editDraft} onChange={setEditDraft} rubrics={rubrics} />
                  <div className="flex flex-wrap gap-2">
                    <button
                      className={btnPrimary}
                      disabled={saver.pending}
                      onClick={() => saver.run(() => updateEpisode(ep.id, editDraft), () => setEditing(null))}
                    >
                      Сақлаш
                    </button>
                    <button className={btnGhost} onClick={() => setEditing(null)}>Бекор қилиш</button>
                  </div>
                </div>
              ) : (
                <div className="flex flex-wrap items-center gap-3">
                  <div className="min-w-0 flex-1">
                    <p className="font-semibold">
                      {ep.draft && <span className="mr-2 rounded-full bg-gold/15 px-2 py-0.5 text-xs font-bold text-gold">Қоралама</span>}
                      {ep.access === "premium" && <span className="mr-2 rounded-full bg-gradient-to-r from-gold to-brand px-2 py-0.5 text-xs font-bold text-bg">PREMIUM</span>}
                      {ep.title}
                    </p>
                    <p className="text-xs text-muted">{ep.rubric} • {formatDate(ep.date)} • {formatDuration(ep.duration)}</p>
                  </div>
                  <audio controls preload="none" src={ep.audio} className="h-10 w-full max-w-xs" />
                  {ep.draft && (
                    <button className={btnPrimary} disabled={saver.pending} onClick={() => saver.run(() => publishEpisode(ep.id))}>
                      Чоп этиш
                    </button>
                  )}
                  <button className={btnGhost} onClick={() => { setEditing(ep.id); setEditDraft(ep); }}>Таҳрирлаш</button>
                  <button
                    className={btnDanger}
                    disabled={saver.pending}
                    onClick={() => confirm(`«${ep.title}» ўчирилсинми?`) && saver.run(() => deleteEpisode(ep.id))}
                  >
                    Ўчириш
                  </button>
                </div>
              )}
            </li>
          ))}
        </ul>
      </section>
    </div>
  );
}

/* ---------- Эфир жадвали ---------- */
function ScheduleAdmin({ initial }: { initial: ScheduleSlot[] }) {
  const [rows, setRows] = useState<ScheduleSlot[]>(() =>
    [...initial].sort((a, b) => a.day - b.day || a.start.localeCompare(b.start)),
  );
  const saver = useSaver();
  const set = (i: number, patch: Partial<ScheduleSlot>) => setRows((r) => r.map((x, j) => (j === i ? { ...x, ...patch } : x)));

  return (
    <section className="rounded-[var(--radius-card)] border border-white/8 bg-surface p-5">
      <h2 className="font-display text-lg font-bold">Ҳафталик эфир жадвали</h2>
      <p className="mt-1 text-sm text-muted">Вақтлар Тошкент вақти бўйича. «Муаллифлик» белгиси сайтда алоҳида ажратиб кўрсатилади.</p>
      <ul className="mt-4 grid gap-2">
        {rows.map((s, i) => (
          <li key={s.id} className="grid grid-cols-2 gap-2 rounded-2xl bg-bg/60 p-3 md:grid-cols-[9rem_6.5rem_6.5rem_1fr_auto_auto] md:items-end">
            <Field label="Кун">
              <select className={input} value={s.day} onChange={(e) => set(i, { day: Number(e.target.value) as Weekday })}>
                {([1, 2, 3, 4, 5, 6, 7] as Weekday[]).map((d) => <option key={d} value={d}>{WEEKDAYS[d]}</option>)}
              </select>
            </Field>
            <div className="grid grid-cols-2 gap-2 md:contents">
              <Field label="Бошланиши"><input type="time" className={input} value={s.start} onChange={(e) => set(i, { start: e.target.value })} /></Field>
              <Field label="Тугаши"><input type="time" className={input} value={s.end} onChange={(e) => set(i, { end: e.target.value })} /></Field>
            </div>
            <Field label="Дастур номи" className="col-span-2 md:col-span-1">
              <input className={input} value={s.title} onChange={(e) => set(i, { title: e.target.value })} />
            </Field>
            <label className="flex min-h-11 items-center gap-2 text-sm">
              <input type="checkbox" className="size-5 accent-[var(--color-brand)]" checked={s.own} onChange={(e) => set(i, { own: e.target.checked })} />
              Муаллифлик
            </label>
            <button className={btnDanger} onClick={() => setRows((r) => r.filter((_, j) => j !== i))}>Ўчириш</button>
          </li>
        ))}
      </ul>
      <div className="mt-4 flex flex-wrap items-center gap-3">
        <button className={btnGhost} onClick={() => setRows((r) => [...r, { id: tmpId(), day: 1, start: "09:00", end: "10:00", title: "", own: true }])}>
          + Дастур қўшиш
        </button>
        <button
          className={btnPrimary}
          disabled={saver.pending}
          onClick={() => saver.run(() => saveSchedule(rows.map((r) => (r.id.startsWith("new-") ? { ...r, id: "" } : r))))}
        >
          Жадвални сақлаш
        </button>
        {saver.status}
      </div>
    </section>
  );
}

/* ---------- FM радио оқими ---------- */
function StreamAdmin({ initial, fallback }: { initial: StreamQuality[]; fallback: LiveFallback | null }) {
  const [rows, setRows] = useState<StreamQuality[]>(initial);
  const [fb, setFb] = useState<LiveFallback>(fallback ?? { label: "", url: "" });
  const saver = useSaver();
  const set = (i: number, patch: Partial<StreamQuality>) => setRows((r) => r.map((x, j) => (j === i ? { ...x, ...patch } : x)));

  return (
    <section className="grid gap-6 rounded-[var(--radius-card)] border border-white/8 bg-surface p-5">
      <div>
        <h2 className="font-display text-lg font-bold">FM радио оқими ҳаволалари</h2>
        <p className="mt-1 text-sm text-muted">
          Радиостанциядан олинган расмий Icecast/Shoutcast (MP3/AAC) ёки HLS (.m3u8) манзилини киритинг. Биринчи қатор — асосий сифат.
          Сайт HTTPS'да бўлгани учун оқим манзили ҳам <b>https://</b> бўлиши керак.
        </p>
        {rows.length === 0 && (
          <p className="mt-3 rounded-xl bg-gold/10 px-3 py-2 text-sm text-gold">
            Оқим ҳали киритилмаган — жонли эфир тугмалари пастдаги муқобил платформага олиб боради.
          </p>
        )}
        <ul className="mt-4 grid gap-2">
          {rows.map((s, i) => (
            <li key={s.id} className="grid gap-2 rounded-2xl bg-bg/60 p-3 md:grid-cols-[10rem_7rem_1fr_auto] md:items-end">
              <Field label="Номи"><input className={input} value={s.label} onChange={(e) => set(i, { label: e.target.value })} placeholder="Юқори сифат" /></Field>
              <Field label="Битрейт"><input className={input} value={s.bitrate} onChange={(e) => set(i, { bitrate: e.target.value })} placeholder="128 kbps" /></Field>
              <Field label="Оқим манзили (URL)">
                <input className={input} type="url" inputMode="url" value={s.url} onChange={(e) => set(i, { url: e.target.value })} placeholder="https://…" />
              </Field>
              <button className={btnDanger} onClick={() => setRows((r) => r.filter((_, j) => j !== i))}>Ўчириш</button>
            </li>
          ))}
        </ul>
        <button className={`${btnGhost} mt-3`} onClick={() => setRows((r) => [...r, { id: tmpId(), label: "", bitrate: "", url: "" }])}>+ Оқим қўшиш</button>
      </div>

      <div className="border-t border-white/8 pt-5">
        <h3 className="font-semibold">Муқобил тинглаш саҳифаси</h3>
        <p className="mt-1 text-sm text-muted">Расмий оқим бўлмаганда «Жонли эфир» тугмалари шу саҳифани янги ойнада очади (масалан, Mediabay).</p>
        <div className="mt-3 grid gap-2 md:grid-cols-[10rem_1fr]">
          <Field label="Платформа номи"><input className={input} value={fb.label} onChange={(e) => setFb({ ...fb, label: e.target.value })} placeholder="Mediabay" /></Field>
          <Field label="Ҳавола (URL)">
            <input className={input} type="url" inputMode="url" value={fb.url} onChange={(e) => setFb({ ...fb, url: e.target.value })} placeholder="https://mediabay.uz/radio" />
          </Field>
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-3">
        <button className={btnPrimary} disabled={saver.pending} onClick={() => saver.run(() => saveStreams(rows, fb.url ? fb : null))}>Сақлаш</button>
        {saver.status}
      </div>
    </section>
  );
}

/* ---------- Анонслар ---------- */
function NewsAdmin({ initial }: { initial: Announcement[] }) {
  const [rows, setRows] = useState<Announcement[]>(initial);
  const saver = useSaver();
  const set = (i: number, patch: Partial<Announcement>) => setRows((r) => r.map((x, j) => (j === i ? { ...x, ...patch } : x)));

  return (
    <section className="rounded-[var(--radius-card)] border border-white/8 bg-surface p-5">
      <h2 className="font-display text-lg font-bold">Дастурлар анонси</h2>
      <ul className="mt-4 grid gap-2">
        {rows.map((a, i) => (
          <li key={a.id} className="grid gap-2 rounded-2xl bg-bg/60 p-3 md:grid-cols-[1fr_10rem]">
            <Field label="Сарлавҳа"><input className={input} value={a.title} onChange={(e) => set(i, { title: e.target.value })} /></Field>
            <Field label="Сана"><input type="date" className={input} value={a.date} onChange={(e) => set(i, { date: e.target.value })} /></Field>
            <Field label="Матн" className="md:col-span-2">
              <textarea className={`${input} min-h-20 py-2`} value={a.text} onChange={(e) => set(i, { text: e.target.value })} />
            </Field>
            <div><button className={btnDanger} onClick={() => setRows((r) => r.filter((_, j) => j !== i))}>Ўчириш</button></div>
          </li>
        ))}
      </ul>
      <div className="mt-4 flex flex-wrap items-center gap-3">
        <button className={btnGhost} onClick={() => setRows((r) => [{ id: tmpId(), title: "", date: today(), text: "" }, ...r])}>+ Анонс қўшиш</button>
        <button
          className={btnPrimary}
          disabled={saver.pending}
          onClick={() => saver.run(() => saveAnnouncements(rows.map((r) => (r.id.startsWith("new-") ? { ...r, id: "" } : r))))}
        >
          Сақлаш
        </button>
        {saver.status}
      </div>
    </section>
  );
}

/* ---------- Telegram бот ---------- */
function TelegramAdmin() {
  const [info, setInfo] = useState<TelegramInfo | null>(null);
  const [token, setToken] = useState("");
  const [code, setCode] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<ActionResult | null>(null);

  const load = useCallback(async () => setInfo(await telegramInfoAction()), []);
  useEffect(() => {
    void load();
  }, [load]);
  // Код кўрсатилаётганда — янги уланганларни кўриш учун рўйхатни янгилаб турамиз
  useEffect(() => {
    if (!code) return;
    const id = setInterval(() => void load(), 4000);
    return () => clearInterval(id);
  }, [code, load]);

  const run = async (fn: () => Promise<ActionResult>) => {
    setBusy(true);
    setMsg(null);
    const r = await fn();
    setMsg(r);
    await load();
    setBusy(false);
    return r;
  };

  if (!info) return <div className="h-40 animate-pulse rounded-[var(--radius-card)] bg-surface" />;

  return (
    <section className="grid gap-6 rounded-[var(--radius-card)] border border-white/8 bg-surface p-5">
      <div>
        <h2 className="font-display text-lg font-bold">Telegram бот</h2>
        <p className="mt-1 text-sm text-muted">
          Эфир ёзишни телефондан бир босишда бошқариш: «● Ёзишни бошлаш», «■ Тўхтатиш», «ℹ️ Ҳолат». Ёзув тугагач, бот хабар юборади ва «Чоп этиш» тугмасини беради.
        </p>
      </div>

      {!info.connected ? (
        <div className="grid gap-4">
          <ol className="grid list-decimal gap-1 pl-5 text-sm text-muted">
            <li>Telegram'да <a href="https://t.me/BotFather" target="_blank" rel="noopener noreferrer" className="font-semibold text-brand">@BotFather</a> ни очинг ва <b className="text-ink">/newbot</b> юборинг.</li>
            <li>Бот номини (масалан, «Севинчим ёзув») ва username'ини (охири <b className="text-ink">bot</b> билан тугасин) ёзинг.</li>
            <li>BotFather берган калитни (<code className="text-ink">123456789:AA…</code>) пастга қўйинг.</li>
          </ol>
          <div className="flex flex-wrap items-end gap-3">
            <Field label="Бот калити (token)" className="min-w-64 flex-1">
              <input className={input} value={token} onChange={(e) => setToken(e.target.value)} placeholder="123456789:AA…" autoComplete="off" spellCheck={false} />
            </Field>
            <button className={btnPrimary} disabled={busy || !token.trim()} onClick={async () => { const r = await run(() => telegramConnectAction(token)); if (r.ok) setToken(""); }}>
              {busy ? "Уланмоқда…" : "Улаш"}
            </button>
          </div>
        </div>
      ) : (
        <div className="grid gap-5">
          <p className="text-sm">
            ✅ Бот уланган:{" "}
            <a href={`https://t.me/${info.username}`} target="_blank" rel="noopener noreferrer" className="font-semibold text-brand">@{info.username}</a>
          </p>

          <div>
            <h3 className="font-semibold">Бошқарувчилар</h3>
            {info.admins.length === 0 ? (
              <p className="mt-1 text-sm text-gold">Ҳали ҳеч ким уланмаган — пастдаги тугма билан ўзингизни уланг.</p>
            ) : (
              <ul className="mt-2 grid gap-2">
                {info.admins.map((a) => (
                  <li key={a.id} className="flex items-center justify-between gap-3 rounded-xl bg-bg/60 px-4 py-2">
                    <span>{a.name} <span className="text-xs text-muted">({a.id})</span></span>
                    <button className={btnDanger} disabled={busy} onClick={() => confirm(`${a.name} бот бошқарувидан олиб ташлансинми?`) && run(() => telegramRemoveAdminAction(a.id))}>Ўчириш</button>
                  </li>
                ))}
              </ul>
            )}
          </div>

          <div className="rounded-2xl border border-white/8 bg-bg/60 p-4">
            {code ? (
              <div className="grid gap-3">
                <p className="text-sm text-muted">Телефонда шу тугмани босинг — бот очилади ва ўзи уланади. Ёки ботга кодни юборинг (10 дақиқа амал қилади):</p>
                <p className="font-display text-4xl font-extrabold tracking-[0.3em]">{code}</p>
                <a href={`https://t.me/${info.username}?start=${code}`} target="_blank" rel="noopener noreferrer" className={`${btnPrimary} justify-self-start`}>
                  Ботни очиш ва улаш
                </a>
              </div>
            ) : (
              <button className={btnGhost} disabled={busy} onClick={async () => { const r = await telegramLinkCodeAction(); if (r) setCode(r.code); }}>
                + Telegram аккаунтни улаш (код олиш)
              </button>
            )}
          </div>

          <button className={`${btnDanger} justify-self-start`} disabled={busy} onClick={() => confirm("Ботни узайми? Бошқарувчилар рўйхати ҳам ўчади.") && run(() => telegramDisconnectAction())}>
            Ботни узиш
          </button>
        </div>
      )}

      {msg && <p role="status" className={`text-sm font-semibold ${msg.ok ? "text-mint" : "text-live"}`}>{msg.ok ? `✓ ${msg.message}` : msg.error}</p>}
    </section>
  );
}

/* ---------- FM 90.8: алоҳида лойиҳа учун ёзувлар ---------- */
const mb = (b: number) => (b / 1048576).toFixed(1) + " МБ";
const gb = (b: number) => (b / 1024 ** 3).toFixed(1) + " ГБ";
const tashkentStamp = (ms: number) => new Date(ms + 5 * 3600e3).toISOString().slice(0, 16).replace("T", " ");

/** FM 90.8 ёзувларини бошқа лойиҳа HTTPS орқали олиши учун калит */
function Fm90ApiPanel() {
  const [info, setInfo] = useState<{ active: boolean; createdAt: number | null } | null>(null);
  const [token, setToken] = useState<string | null>(null);
  const [msg, setMsg] = useState<ActionResult | null>(null);
  const [busy, setBusy] = useState(false);
  const load = useCallback(async () => setInfo(await fm90ApiInfoAction().catch(() => null)), []);
  useEffect(() => void load(), [load]);
  const site = typeof window !== "undefined" ? window.location.origin : "https://sevinchim.uz";
  const t = token ?? "<КАЛИТ>";
  const lines = [
    `# 1) Рўйхат (JSON: name, size, durationSec, startedAt, url)`,
    `curl -H "Authorization: Bearer ${t}" ${site}/api/fm90/files`,
    ``,
    `# 2) Битта файлни юклаб олиш (узилса -C - билан давом этади)`,
    `curl -H "Authorization: Bearer ${t}" -C - -O ${site}/api/fm90/files/FM90_2026-12-01_07-00.mp3`,
    ``,
    `# 3) Юклаб олингач серверда ўчириш (ихтиёрий)`,
    `curl -X DELETE -H "Authorization: Bearer ${t}" ${site}/api/fm90/files/FM90_2026-12-01_07-00.mp3`,
  ].join("\n");

  const run = async (fn: () => Promise<ActionResult & { token?: string }>, ask?: string) => {
    if (ask && !confirm(ask)) return;
    setBusy(true);
    const r = await fn();
    setMsg(r);
    setToken(r.ok && r.token ? r.token : null);
    await load();
    setBusy(false);
  };

  if (!info) return null;
  return (
    <section className="rounded-[var(--radius-card)] border border-white/8 bg-surface p-5" aria-label="Бошқа лойиҳа учун API">
      <h2 className="font-display text-lg font-bold">Бошқа лойиҳа учун: HTTPS орқали олиш</h2>
      <p className="mt-1 text-sm text-muted">
        Ёзувлар серверда <code className="text-ink">/var/lib/sevinchim/FM90</code> папкасида. Бу папка интернетга очиқ эмас — бошқа лойиҳа
        файлларни фақат махфий <b className="text-ink">калит</b> билан HTTPS орқали олади. Фақат тугаган ёзувлар берилади.
      </p>
      <p className="mt-3 text-sm">
        Ҳолати:{" "}
        {info.active ? (
          <b className="text-mint">● Калит фаол{info.createdAt ? ` (${new Date(info.createdAt + 5 * 3600e3).toISOString().slice(0, 16).replace("T", " ")} да яратилган)` : ""}</b>
        ) : (
          <b className="text-muted">калит йўқ — API ёпиқ</b>
        )}
      </p>
      <div className="mt-3 flex flex-wrap gap-2">
        <button
          className={btnPrimary}
          disabled={busy}
          onClick={() => run(fm90ApiRotateAction, info.active ? "Янги калит яратайми? Эски калит дарҳол ишламай қолади — бошқа лойиҳада ҳам янгилаш керак бўлади." : undefined)}
        >
          {info.active ? "Янги калит яратиш" : "Калит яратиш"}
        </button>
        {info.active && (
          <button className={btnDanger} disabled={busy} onClick={() => run(fm90ApiRevokeAction, "Калитни ўчирайми? Бошқа лойиҳа файлларни ола олмай қолади.")}>
            Калитни ўчириш
          </button>
        )}
      </div>
      {token && (
        <div className="mt-3 rounded-2xl border border-gold/40 bg-gold/10 p-3 text-sm">
          <p className="font-semibold text-gold">Калит (фақат ҳозир кўринади — нусхалаб, бошқа лойиҳага махфий йўл билан беринг):</p>
          <p className="mt-1 break-all font-mono text-xs">{token}</p>
          <button className={`${btnGhost} mt-2`} onClick={() => navigator.clipboard?.writeText(token)}>Нусхалаш</button>
        </div>
      )}
      {msg && !msg.ok && <p className="mt-2 text-sm font-semibold text-live">{msg.error}</p>}
      <details className="mt-4 text-sm">
        <summary className="cursor-pointer font-semibold text-muted">Бошқа лойиҳа учун йўриқнома</summary>
        <pre className="mt-2 overflow-x-auto whitespace-pre rounded-xl bg-black/40 p-3 text-[11px] leading-relaxed text-muted">{lines}</pre>
        <button className={`${btnGhost} mt-2`} onClick={() => navigator.clipboard?.writeText(lines)}>Йўриқномани нусхалаш</button>
      </details>
    </section>
  );
}

function Fm90Admin() {
  const [info, setInfo] = useState<Fm90Info | null>(null);
  const [status, setStatus] = useState<RecordingStatus | null>(null);
  const [url, setUrl] = useState("");
  const [maxMin, setMaxMin] = useState(210);
  const [now, setNow] = useState(() => Date.now());
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<ActionResult | null>(null);
  // Хабар қайси бўлимда кўрсатилиши: ёзиш, созламалар ёки файллар
  const [msgAt, setMsgAt] = useState<"rec" | "settings" | "files">("rec");
  const wasActive = useRef(false);
  const [auto, loadAuto] = useAutoRec("fm90", status?.active);

  const load = useCallback(async () => {
    const i = await fm90InfoAction();
    if (i) setInfo(i);
    return i;
  }, []);

  useEffect(() => {
    void load().then((i) => {
      if (i) {
        setUrl(i.settings.streamUrl);
        setMaxMin(i.settings.maxMinutes);
      }
    });
  }, [load]);

  const poll = useCallback(async () => {
    const st = await fm90StatusAction();
    if (!st) return;
    setStatus(st);
    if (wasActive.current && !st.active && !st.finalizing) void load();
    wasActive.current = st.active || st.finalizing;
  }, [load]);

  useEffect(() => {
    void poll();
    const id = setInterval(() => void poll(), status?.active || status?.finalizing ? 3000 : 15000);
    return () => clearInterval(id);
  }, [poll, status?.active, status?.finalizing]);

  useEffect(() => {
    if (!status?.active) return;
    const id = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(id);
  }, [status?.active]);

  const act = async (fn: () => Promise<ActionResult>, at: "rec" | "settings" | "files" = "rec") => {
    setBusy(true);
    setMsg(null);
    setMsgAt(at);
    const r = await fn();
    setMsg(r);
    await Promise.all([poll(), load()]);
    setBusy(false);
  };

  if (!info) return <div className="h-40 animate-pulse rounded-[var(--radius-card)] bg-surface" />;
  const active = status?.active;
  const elapsed = active && status?.startedAt ? Math.max(0, (now - status.startedAt) / 1000) : 0;

  return (
    <div className="grid gap-6">
      <section className={`rounded-[var(--radius-card)] border p-5 ${active ? "border-live/60 bg-live/[0.07]" : "border-white/8 bg-surface"}`} aria-label="FM90.8 ёзиш">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 className="font-display text-lg font-bold">FM 90.8 — ёзиш</h2>
          {active && (
            <span className="inline-flex items-center gap-2 rounded-full bg-live px-3 py-1 text-xs font-bold text-white">
              <span className="size-2 rounded-full bg-white animate-pulse-dot" /> ЁЗИЛМОҚДА
            </span>
          )}
        </div>
        <p className="mt-1 text-sm text-muted">
          Ёзувлар серверда алоҳида <code className="text-ink">FM90</code> папкасига тушади, сайтда кўринмайди. Telegram ботда «● FM90.8 ёзиш» / «■ FM90.8 тўхтатиш» тугмалари билан ҳам бошқарилади.
        </p>

        {!status ? (
          <div className="mt-4 h-16 animate-pulse rounded-2xl bg-white/5" />
        ) : status.finalizing ? (
          <p className="mt-4 text-muted" role="status">Ёзув сақланмоқда…</p>
        ) : active ? (
          <div className="mt-4 grid gap-4">
            <div className="flex flex-wrap items-end gap-x-8 gap-y-2">
              <p className="font-display text-5xl font-extrabold tabular-nums">{formatTime(elapsed)}</p>
              <div className="text-sm text-muted">
                <p>{mb(status.bytes ?? 0)} ёзилди</p>
                <p>
                  {auto?.segEnd
                    ? <>Бу соат {clock(auto.segEnd)} да тугайди{auto.occEnd && auto.occEnd > auto.segEnd ? <>, кейинги соат ўзи бошланади ({clock(auto.occEnd)} гача)</> : null}</>
                    : <>Автоматик тўхтайди: {clock((status.startedAt ?? 0) + status.maxSeconds * 1000)} да</>}
                </p>
              </div>
            </div>
            {!status.connected && <p className="text-sm text-gold" role="status">Оқимга қайта уланмоқда…</p>}
            <button className={`${btn} min-h-14 bg-ink px-8 text-base text-bg`} disabled={busy} onClick={() => confirm("FM90.8 ёзувини тўхтатайми?") && act(fm90StopAction)}>
              ■ Тўхтатиш ва сақлаш
            </button>
          </div>
        ) : (
          <div className="mt-4">
            {!info.settings.streamUrl ? (
              <p className="rounded-xl bg-gold/10 px-3 py-2 text-sm text-gold">Ёзиш учун аввал пастда FM 90.8 оқим манзилини киритинг.</p>
            ) : (
              <button className={`${btn} min-h-14 bg-live px-8 text-base text-white`} disabled={busy} onClick={() => act(fm90StartAction)}>
                ● Ёзишни бошлаш
              </button>
            )}
          </div>
        )}
        {status?.lastDraft && !active && <p className="mt-3 text-sm font-semibold text-mint">✓ Сақланди: {status.lastDraft.title}</p>}
        {status?.lastError && <p className="mt-2 text-sm text-gold">{status.lastError}</p>}
        {msg && !msg.ok && msgAt === "rec" && <p className="mt-2 text-sm font-semibold text-live" role="alert">{msg.error}</p>}
        <AutoRecToggle channel="fm90" canRecord={Boolean(info.settings.streamUrl)} info={auto} reload={loadAuto} />
      </section>

      <Fm90ApiPanel />

      <section className="rounded-[var(--radius-card)] border border-white/8 bg-surface p-5">
        <h2 className="font-display text-lg font-bold">Созламалар</h2>
        <div className="mt-3 grid gap-3 md:grid-cols-[1fr_12rem_auto] md:items-end">
          <Field label="FM 90.8 оқим манзили (Icecast / HLS)">
            <input className={input} type="url" inputMode="url" value={url} onChange={(e) => setUrl(e.target.value)} placeholder="https://…" />
          </Field>
          <Field label="Энг кўп давомийлик (дақиқа)">
            <input className={input} type="number" min={1} max={720} value={maxMin} onChange={(e) => setMaxMin(Number(e.target.value))} />
          </Field>
          <button className={btnPrimary} disabled={busy} onClick={() => act(() => fm90SaveSettingsAction(url, maxMin), "settings")}>Сақлаш</button>
        </div>
        <p className="mt-2 text-xs text-muted">Тўхтатиш эсдан чиқса, ёзув шу вақтдан кейин ўзи тўхтайди.</p>
        <div className="mt-4 flex flex-wrap items-center gap-3 rounded-2xl bg-bg/50 p-3 text-sm">
          <span>
            Ёзув сифати: <b>{info.kbps} kbps</b>,{" "}
            <b>{info.channels === 1 ? "моно" : info.channels ? "стерео" : "оқимга қараб"}</b>
            <span className="block text-xs text-muted">
              {info.channels ? `Оқим ${info.channels === 1 ? "МОНО" : "СТЕРЕО"}.` : "Оқим ҳали текширилмаган."} Ҳар бир ёзув бошланганда сервер оқимни ўзи текширади:
              моно бўлса моно, стерео бўлса стерео ёзилади. Соатига ~{Math.round((info.kbps * 3600) / 8 / 1024)} МБ.
            </span>
          </span>
          <button className={btnGhost} disabled={busy || !info.settings.streamUrl} onClick={() => act(fm90ProbeAction, "settings")}>
            Оқимни текшириш
          </button>
        </div>
        {msg && msgAt === "settings" && (
          <p className={`mt-2 text-sm font-semibold ${msg.ok ? "text-mint" : "text-live"}`} role="status">{msg.ok ? `✓ ${msg.message}` : msg.error}</p>
        )}
      </section>

      <section className="rounded-[var(--radius-card)] border border-white/8 bg-surface p-5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="font-display text-lg font-bold">FM90 папкаси ({info.files.length})</h2>
          <span className="text-xs text-muted">Серверда бўш жой: {gb(info.disk.free)} / {gb(info.disk.total)}</span>
        </div>
        {msg && msgAt === "files" && (
          <p className={`mt-2 text-sm font-semibold ${msg.ok ? "text-mint" : "text-live"}`} role="status">{msg.ok ? `✓ ${msg.message}` : msg.error}</p>
        )}
        {info.files.length === 0 ? (
          <p className="mt-3 text-sm text-muted">Ҳали ёзув йўқ.</p>
        ) : (
          <ul className="mt-3 grid gap-2">
            {info.files.map((f) => (
              <li key={f.name} className="flex flex-wrap items-center gap-3 rounded-2xl bg-bg/60 p-3">
                <div className="min-w-0 flex-1">
                  <p className="truncate font-semibold">{f.name}</p>
                  <p className="text-xs text-muted">
                    {tashkentStamp(f.startedAt)} • {f.duration ? formatTime(f.duration) : "—"} • {mb(f.size)}
                    {f.note && <span className="text-gold"> • {f.note}</span>}
                  </p>
                </div>
                <audio controls preload="none" src={`/api/admin/fm90/${encodeURIComponent(f.name)}`} className="h-10 w-full max-w-xs" />
                <a className={btnGhost} href={`/api/admin/fm90/${encodeURIComponent(f.name)}?download=1`}>Юклаб олиш</a>
                <button className={btnDanger} disabled={busy} onClick={() => confirm(`${f.name} ўчирилсинми? Қайтариб бўлмайди.`) && act(() => fm90DeleteAction(f.name), "files")}>
                  Ўчириш
                </button>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
