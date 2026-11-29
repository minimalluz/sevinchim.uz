"use client";

import { useRouter } from "next/navigation";
import { useRef, useState } from "react";
import type { FeedbackView } from "@/lib/feedback";
import { FormMessage, btnGhost, btnPrimary, card, fmtDateTime, inputCls } from "./ui";

const KINDS = [
  { id: "taklif", label: "Таклиф", hint: "Сайт ёки эфир ҳақида ғоянгиз" },
  { id: "talab", label: "Талаб", hint: "Нимадир қўшилиши ёки ўзгариши керак" },
  { id: "shikoyat", label: "Шикоят", hint: "Нимадир ишламаяпти ёки ёқмади" },
  { id: "savol", label: "Савол", hint: "Сайт, обуна ёки эфир ҳақида" },
] as const;
const KIND_LABEL: Record<string, string> = Object.fromEntries(KINDS.map((k) => [k.id, k.label]));

const STATUS: Record<FeedbackView["status"], { label: string; cls: string }> = {
  new: { label: "Юборилди", cls: "bg-white/10 text-muted" },
  progress: { label: "Кўрилмоқда", cls: "bg-gold/15 text-gold" },
  answered: { label: "Жавоб берилди", cls: "bg-mint/15 text-mint" },
  closed: { label: "Ёпилган", cls: "bg-white/10 text-muted" },
};

export function Feedback({ items, newReplies }: { items: FeedbackView[]; newReplies: number[] }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [kind, setKind] = useState<string>("taklif");
  const [file, setFile] = useState<File | null>(null);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ error?: string; message?: string } | null>(null);
  const formRef = useRef<HTMLFormElement>(null);
  const fileRef = useRef<HTMLInputElement>(null);

  const submit = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    setMsg(null);
    if (file && file.size > 5 * 1024 * 1024) return setMsg({ error: "Расм 5 МБ дан катта бўлмасин" });
    setBusy(true);
    try {
      const fd = new FormData(e.currentTarget);
      fd.set("kind", kind);
      const r = await fetch("/api/profil/feedback", { method: "POST", body: fd });
      const d = (await r.json().catch(() => ({}))) as { ok?: boolean; error?: string };
      if (!r.ok || !d.ok) throw new Error(d.error || "Юбориб бўлмади. Қайта уриниб кўринг.");
      formRef.current?.reset();
      setFile(null);
      setOpen(false);
      setMsg({ message: "✓ Мурожаатингиз юборилди. Жавоб шу ерда кўринади." });
      router.refresh();
    } catch (err) {
      setMsg({ error: (err as Error).message });
    } finally {
      setBusy(false);
    }
  };

  return (
    <section id="murojaat" className={`${card} scroll-mt-20`} aria-labelledby="fb-h">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 id="fb-h" className="font-display text-lg font-bold">Мурожаатлар</h2>
        {!open && <button type="button" className={btnPrimary} onClick={() => { setOpen(true); setMsg(null); }}>+ Мурожаат юбориш</button>}
      </div>
      <p className="mt-1 text-sm text-muted">Таклиф, талаб, шикоят ёки саволингизни ёзинг — администратор жавоб беради.</p>

      {open && (
        <form ref={formRef} onSubmit={submit} className="mt-4 grid gap-4 rounded-2xl border border-white/8 bg-bg/40 p-4">
          <div>
            <p className="mb-2 text-sm font-semibold">Мурожаат тури</p>
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-4" role="radiogroup" aria-label="Мурожаат тури">
              {KINDS.map((k) => (
                <button
                  key={k.id}
                  type="button"
                  role="radio"
                  aria-checked={kind === k.id}
                  onClick={() => setKind(k.id)}
                  className={`min-h-12 rounded-2xl border px-3 text-sm font-semibold transition ${kind === k.id ? "border-brand bg-brand/15 text-ink" : "border-white/10 text-muted hover:bg-white/5"}`}
                >
                  {k.label}
                </button>
              ))}
            </div>
            <p className="mt-1.5 text-xs text-muted">{KINDS.find((k) => k.id === kind)?.hint}</p>
          </div>
          <label className="grid gap-1.5">
            <span className="text-sm font-semibold">Мавзу</span>
            <input name="subject" className={inputCls} required minLength={3} maxLength={120} placeholder="Қисқача: нима ҳақида?" />
          </label>
          <label className="grid gap-1.5">
            <span className="text-sm font-semibold">Матн</span>
            <textarea name="body" className={`${inputCls} min-h-32 py-3`} required minLength={10} maxLength={3000} placeholder="Батафсил ёзинг…" />
          </label>
          <div>
            <input
              ref={fileRef}
              type="file"
              name="file"
              accept="image/jpeg,image/png,image/webp,image/heic,application/pdf"
              className="sr-only"
              onChange={(e) => setFile(e.target.files?.[0] ?? null)}
            />
            <button type="button" className={btnGhost} onClick={() => fileRef.current?.click()}>
              📎 {file ? `${file.name.slice(0, 30)} (${(file.size / 1048576).toFixed(1)} МБ)` : "Расм ёки скриншот илова қилиш (ихтиёрий)"}
            </button>
          </div>
          <div className="flex flex-wrap gap-2">
            <button className={btnPrimary} disabled={busy}>{busy ? "Юборилмоқда…" : "Юбориш"}</button>
            <button type="button" className={btnGhost} onClick={() => setOpen(false)}>Бекор қилиш</button>
          </div>
        </form>
      )}
      {msg && <div className="mt-3"><FormMessage state={msg} /></div>}

      {items.length > 0 && (
        <ul className="mt-4 grid gap-3">
          {items.map((f) => {
            const fresh = newReplies.includes(f.id);
            return (
              <li key={f.id} className={`rounded-2xl border p-4 ${fresh ? "border-mint/50 bg-mint/5" : "border-white/8 bg-bg/40"}`}>
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div className="min-w-0">
                    <p className="text-xs font-semibold text-brand">{KIND_LABEL[f.kind] ?? f.kind} • #{f.id}</p>
                    <p className="font-semibold break-words">{f.subject}</p>
                    <p className="text-xs text-muted">{fmtDateTime(f.created_at)}</p>
                  </div>
                  <span className={`rounded-full px-3 py-1 text-xs font-bold ${STATUS[f.status].cls}`}>{fresh ? "Янги жавоб" : STATUS[f.status].label}</span>
                </div>
                <p className="mt-2 whitespace-pre-line text-sm text-muted break-words">{f.body}</p>
                {f.reply && (
                  <div className="mt-3 rounded-xl border-l-4 border-mint bg-mint/10 px-3 py-2 text-sm">
                    <p className="text-xs font-semibold text-mint">Администратор жавоби • {f.replied_at ? fmtDateTime(f.replied_at) : ""}</p>
                    <p className="mt-1 whitespace-pre-line break-words">{f.reply}</p>
                  </div>
                )}
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}
