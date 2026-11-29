"use client";

import { useEffect, useState } from "react";
import type { PublicStats } from "@/lib/hosting";

/** FM Радио саҳифаси: сервер ҳақида очиқ ва шаффоф маълумот */

const GB = 1024 ** 3;
const hours = (sec: number) => {
  const h = sec / 3600;
  return h >= 10 ? `${Math.round(h).toLocaleString("ru-RU").replace(/ /g, " ")} соат` : `${h.toFixed(1)} соат`;
};
const date = (iso: string) => iso.split("-").reverse().join(".");
const sum = (n: number) => `${n.toLocaleString("ru-RU").replace(/ /g, " ")} сўм`;
const daysBetween = (a: number, b: number) => Math.floor((b - a) / 86400e3);

function Stat({ label, value, hint }: { label: string; value: string; hint?: string }) {
  return (
    <div className="rounded-2xl border border-white/8 bg-surface p-4">
      <p className="text-xs text-muted">{label}</p>
      <p className="mt-1 font-display text-xl font-extrabold tabular-nums md:text-2xl">{value}</p>
      {hint && <p className="mt-0.5 text-xs text-muted">{hint}</p>}
    </div>
  );
}

export function ServerTransparency() {
  const [s, setS] = useState<PublicStats | null>(null);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    fetch("/api/stats")
      .then((r) => (r.ok ? r.json() : Promise.reject()))
      .then(setS)
      .catch(() => setFailed(true));
  }, []);

  if (failed) return null;
  if (!s) return <div className="h-48 animate-pulse rounded-[var(--radius-card)] bg-surface" aria-hidden />;

  const now = s.updatedAt;
  const h = s.hosting;
  const paidMs = h.paidUntil ? Date.parse(h.paidUntil + "T23:59:59+05:00") : 0;
  const paidLeft = paidMs ? daysBetween(now, paidMs) : null;
  const sinceDays = h.since ? daysBetween(Date.parse(h.since + "T00:00:00+05:00"), now) : null;
  const diskPct = s.disk ? (s.disk.total - s.disk.free) / s.disk.total : 0;

  return (
    <section className="mt-14" aria-labelledby="tr-h">
      <h2 id="tr-h" className="font-display text-xl font-bold md:text-2xl">Сервер ва шаффофлик</h2>
      <p className="mt-1 max-w-2xl text-sm text-muted">
        Сайт қандай шароитда ишлаётганини очиқ кўрсатамиз: сервер ҳолати, ёзиб олинган дастурлар ва ҳостинг харажатлари.
      </p>

      <div className="mt-4 grid grid-cols-2 gap-3 lg:grid-cols-4">
        {s.disk && (
          <Stat
            label="Серверда бўш жой"
            value={`${(s.disk.free / GB).toFixed(1)} ГБ`}
            hint={`${(s.disk.total / GB).toFixed(0)} ГБ дан • ${Math.round(diskPct * 100)}% банд`}
          />
        )}
        <Stat
          label="Сайт ишлаяпти"
          value={sinceDays !== null ? `${sinceDays} кун` : `${Math.floor(s.uptime / 86400)} кун`}
          hint={sinceDays !== null ? `${date(h.since)} дан бери • узлуксиз: ${Math.floor(s.uptime / 86400)} кун` : "сервер охирги қайта юкланишдан бери"}
        />
        <Stat label="Жами ёзиб олинган" value={hours(s.recorded.totalSec)} hint={`${s.recorded.totalCount} та ёзув`} />
        <Stat label="Сўнгги 30 кунда" value={hours(s.recorded.last30Sec)} hint={`ҳозир сақланган: ${hours(s.recorded.storedSec)}`} />
      </div>

      {s.disk && (
        <div className="mt-3 h-2 overflow-hidden rounded-full bg-white/10" role="meter" aria-label="Диск бандлиги" aria-valuenow={Math.round(diskPct * 100)} aria-valuemin={0} aria-valuemax={100}>
          <div className={`h-full rounded-full ${diskPct > 0.9 ? "bg-live" : diskPct > 0.7 ? "bg-gold" : "bg-mint"}`} style={{ width: `${diskPct * 100}%` }} />
        </div>
      )}

      {(h.provider || h.plan || h.paidUntil) && (
        <div className="mt-5 grid gap-4 md:grid-cols-2">
          <div className="rounded-[var(--radius-card)] border border-white/8 bg-surface p-5">
            <h3 className="font-semibold">Ҳостинг</h3>
            <dl className="mt-3 grid gap-2 text-sm">
              {h.provider && <div className="flex justify-between gap-4"><dt className="text-muted">Провайдер</dt><dd className="text-right font-semibold">{h.provider}</dd></div>}
              {h.plan && <div className="flex justify-between gap-4"><dt className="text-muted">Тариф</dt><dd className="text-right font-semibold">{h.plan}</dd></div>}
              {h.specs && <div className="flex justify-between gap-4"><dt className="text-muted">Имкониятлари</dt><dd className="text-right font-semibold">{h.specs}</dd></div>}
              {h.price > 0 && <div className="flex justify-between gap-4"><dt className="text-muted">Ойлик тўлов</dt><dd className="text-right font-semibold">{sum(h.price)}</dd></div>}
              {h.paidUntil && (
                <div className="flex justify-between gap-4">
                  <dt className="text-muted">Тўланган</dt>
                  <dd className={`text-right font-semibold ${paidLeft !== null && paidLeft < 7 ? "text-live" : "text-mint"}`}>
                    {date(h.paidUntil)} гача
                    <span className="block text-xs font-normal text-muted">
                      {paidLeft !== null && paidLeft >= 0 ? `${paidLeft} кун қолди` : "муддати ўтган"}
                    </span>
                  </dd>
                </div>
              )}
            </dl>
            <p className="mt-4 text-xs text-muted">
              Сервер харажатлари <a href="/premium" className="font-semibold text-gold underline underline-offset-2">PREMIUM</a> обуналар ҳисобидан
              қопланади. Қўллаб-қувватлаганингиз учун раҳмат!
            </p>
          </div>

          {h.changes.length > 0 && (
            <div className="rounded-[var(--radius-card)] border border-white/8 bg-surface p-5">
              <h3 className="font-semibold">Ўзгаришлар тарихи</h3>
              <ol className="mt-3 grid gap-3 border-l border-white/10 pl-4 text-sm">
                {h.changes.map((c) => (
                  <li key={c.date + c.text} className="relative">
                    <span className="absolute -left-[21px] top-1.5 size-2.5 rounded-full bg-brand" aria-hidden />
                    <time dateTime={c.date} className="text-xs font-semibold text-gold">{date(c.date)}</time>
                    <p className="mt-0.5">{c.text}</p>
                  </li>
                ))}
              </ol>
            </div>
          )}
        </div>
      )}
      <p className="mt-3 text-xs text-muted">Маълумотлар ҳар 5 дақиқада янгиланади.</p>
    </section>
  );
}
