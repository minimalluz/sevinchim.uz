"use client";

import { useCallback, useEffect, useState } from "react";
import { feedbackStatsAction, feedbackStatusAction, listFeedbackAction, replyFeedbackAction } from "@/app/admin/users-actions";
import type { ActionResult } from "@/app/admin/actions";

type Data = Awaited<ReturnType<typeof listFeedbackAction>>;
type Stats = Awaited<ReturnType<typeof feedbackStatsAction>>;

const box = "rounded-[var(--radius-card)] border border-white/8 bg-surface p-5";
const btn = "inline-flex min-h-11 items-center justify-center gap-2 rounded-full px-4 text-sm font-semibold transition disabled:opacity-50";
const TZ = 5 * 3600e3;
const p2 = (n: number) => String(n).padStart(2, "0");
const dt = (ms: number | null) => {
  if (!ms) return "—";
  const d = new Date(ms + TZ);
  return `${p2(d.getUTCDate())}.${p2(d.getUTCMonth() + 1)}.${d.getUTCFullYear()} ${p2(d.getUTCHours())}:${p2(d.getUTCMinutes())}`;
};

const KINDS: Record<string, { label: string; cls: string }> = {
  taklif: { label: "Таклиф", cls: "bg-mint/15 text-mint" },
  talab: { label: "Талаб", cls: "bg-brand/15 text-brand" },
  shikoyat: { label: "Шикоят", cls: "bg-live/15 text-live" },
  savol: { label: "Савол", cls: "bg-gold/15 text-gold" },
};
const STATUS: Record<string, { label: string; cls: string }> = {
  new: { label: "Янги", cls: "bg-live text-white" },
  progress: { label: "Кўрилмоқда", cls: "bg-gold/15 text-gold" },
  answered: { label: "Жавоб берилди", cls: "bg-mint/15 text-mint" },
  closed: { label: "Ёпилган", cls: "bg-white/10 text-muted" },
};

export function FeedbackAdmin({ onChange }: { onChange?: () => void }) {
  const [status, setStatus] = useState("open");
  const [kind, setKind] = useState("all");
  const [page, setPage] = useState(1);
  const [data, setData] = useState<Data | null>(null);
  const [stats, setStats] = useState<Stats | null>(null);
  const [open, setOpen] = useState<number | null>(null);
  // Жавобдан кейин мурожаат «Жавобсиз» рўйхатидан чиқади — хабар тепада қолади
  const [notice, setNotice] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      setData(await listFeedbackAction(status, kind, page));
    } catch {
      setData({ total: 0, rows: [] });
    }
  }, [status, kind, page]);
  useEffect(() => void load(), [load]);
  useEffect(() => void feedbackStatsAction().then(setStats).catch(() => undefined), []);

  const chip = (on: boolean) => `min-h-11 shrink-0 rounded-full px-4 text-sm font-semibold ${on ? "bg-ink text-bg" : "bg-surface text-muted"}`;

  return (
    <div className="grid gap-4">
      <div className="no-scrollbar flex gap-2 overflow-x-auto">
        {[["open", "Жавобсиз"], ["answered", "Жавоб берилган"], ["closed", "Ёпилган"], ["all", "Барчаси"]].map(([v, l]) => (
          <button key={v} className={chip(status === v)} aria-pressed={status === v} onClick={() => { setStatus(v); setPage(1); }}>{l}</button>
        ))}
      </div>
      <div className="no-scrollbar flex gap-2 overflow-x-auto">
        <button className={chip(kind === "all")} aria-pressed={kind === "all"} onClick={() => { setKind("all"); setPage(1); }}>Барча турлар</button>
        {Object.entries(KINDS).map(([k, v]) => (
          <button key={k} className={chip(kind === k)} aria-pressed={kind === k} onClick={() => { setKind(k); setPage(1); }}>{v.label}</button>
        ))}
      </div>

      {notice && <p className="rounded-2xl bg-mint/10 px-4 py-3 text-sm font-semibold text-mint" role="status">✓ {notice}</p>}
      {!data ? (
        <div className={`${box} h-40 animate-pulse`} />
      ) : data.rows.length === 0 ? (
        <p className={`${box} text-center text-muted`}>{status === "open" ? "Жавоб кутаётган мурожаат йўқ 🎉" : "Мурожаат йўқ"}</p>
      ) : (
        <ul className="grid gap-3">
          {data.rows.map((f) => (
            <li key={f.id} className={box + " p-0"}>
              <button type="button" className="flex w-full flex-wrap items-start justify-between gap-3 p-4 text-left" aria-expanded={open === f.id} onClick={() => setOpen(open === f.id ? null : f.id)}>
                <span className="min-w-0 flex-1">
                  <span className="flex flex-wrap items-center gap-2 text-xs">
                    <span className={`rounded-full px-2 py-0.5 font-bold ${KINDS[f.kind]?.cls}`}>{KINDS[f.kind]?.label ?? f.kind}</span>
                    <span className="text-muted">#{f.id} • {dt(f.created_at)}</span>
                    {f.hasAttachment && <span className="text-muted">📎</span>}
                  </span>
                  <span className="mt-1 block font-semibold break-words">{f.subject}</span>
                  <span className="block text-sm text-muted">
                    {f.user_name} • {f.user_contact}{f.user_premium ? " • ★ PREMIUM" : ""}
                  </span>
                </span>
                <span className={`rounded-full px-3 py-1 text-xs font-bold ${STATUS[f.status].cls}`}>{STATUS[f.status].label}</span>
              </button>
              {open === f.id && <Detail f={f} onDone={(m) => { setNotice(`#${f.id}: ${m}`); setOpen(null); void load(); onChange?.(); }} />}
            </li>
          ))}
        </ul>
      )}
      {data && data.total > 30 && (
        <div className="flex items-center justify-center gap-3 text-sm">
          <button className={`${btn} border border-white/15`} disabled={page <= 1} onClick={() => setPage(page - 1)}>← Олдинги</button>
          <span className="text-muted">{page} / {Math.ceil(data.total / 30)}</span>
          <button className={`${btn} border border-white/15`} disabled={page * 30 >= data.total} onClick={() => setPage(page + 1)}>Кейинги →</button>
        </div>
      )}

      {stats && stats.length > 0 && (
        <section className={box} aria-label="Мурожаатлар статистикаси">
          <h2 className="font-display text-lg font-bold">Ойлар бўйича</h2>
          <div className="mt-3 overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="text-left text-muted">
                  <th className="py-1 pr-4 font-semibold">Ой</th>
                  {Object.values(KINDS).map((k) => <th key={k.label} className="px-2 py-1 text-center font-semibold">{k.label}</th>)}
                </tr>
              </thead>
              <tbody>
                {stats.map((r) => (
                  <tr key={r.month} className="border-t border-white/5">
                    <td className="py-1.5 pr-4 tabular-nums">{r.month.split("-").reverse().join(".")}</td>
                    {Object.keys(KINDS).map((k) => <td key={k} className="px-2 py-1.5 text-center tabular-nums">{(r.counts as Record<string, number>)[k] ?? 0}</td>)}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      )}
    </div>
  );
}

function Detail({ f, onDone }: { f: Data["rows"][number]; onDone: (message: string) => void }) {
  const [text, setText] = useState(f.reply ?? "");
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<ActionResult | null>(null);
  const act = async (fn: () => Promise<ActionResult>) => {
    setBusy(true);
    setMsg(null);
    const r = await fn();
    setBusy(false);
    if (r.ok) onDone(r.message ?? "Тайёр");
    else setMsg(r);
  };
  return (
    <div className="grid gap-3 border-t border-white/8 p-4">
      <p className="whitespace-pre-line break-words">{f.body}</p>
      {f.hasAttachment && (
        <a href={`/api/admin/feedback/${f.id}`} target="_blank" rel="noopener" className="inline-flex min-h-11 items-center text-sm font-semibold text-brand hover:underline">📎 Иловани очиш ↗</a>
      )}
      {f.reply && <p className="text-xs text-muted">Олдинги жавоб: {dt(f.replied_at)}</p>}
      <label className="grid gap-1.5">
        <span className="text-xs font-semibold text-muted">Жавоб (тингловчининг кабинетида ва Telegram'ида кўринади)</span>
        <textarea className="min-h-28 w-full rounded-xl border border-line bg-bg px-3 py-2 text-[15px] text-ink focus:border-brand focus:outline-none" value={text} maxLength={3000} onChange={(e) => setText(e.target.value)} />
      </label>
      <div className="flex flex-wrap gap-2">
        <button className={`${btn} bg-brand text-white`} disabled={busy || text.trim().length < 2} onClick={() => act(() => replyFeedbackAction(f.id, text))}>
          {f.reply ? "Жавобни янгилаш" : "Жавоб юбориш"}
        </button>
        {f.status === "new" && (
          <button className={`${btn} border border-white/15`} disabled={busy} onClick={() => act(() => feedbackStatusAction(f.id, "progress"))}>Кўрилмоқда деб белгилаш</button>
        )}
        {f.status !== "closed" ? (
          <button className={`${btn} border border-white/15`} disabled={busy} onClick={() => act(() => feedbackStatusAction(f.id, "closed"))}>Ёпиш</button>
        ) : (
          <button className={`${btn} border border-white/15`} disabled={busy} onClick={() => act(() => feedbackStatusAction(f.id, "progress"))}>Қайта очиш</button>
        )}
      </div>
      {msg && <p className={`text-sm font-semibold ${msg.ok ? "text-mint" : "text-live"}`}>{msg.ok ? `✓ ${msg.message}` : msg.error}</p>}
    </div>
  );
}
