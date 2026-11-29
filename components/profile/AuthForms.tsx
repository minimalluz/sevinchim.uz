"use client";

import { useUser } from "../UserProvider";
import Link from "next/link";
import { useActionState, useEffect, useState } from "react";
import { loginAction, registerAction } from "@/app/profil/actions";
import { Field, FormMessage, PasswordInput, btnPrimary, card, inputCls } from "./ui";

type Tab = "login" | "register";

export function AuthForms({ initialTab, next }: { initialTab: Tab; next: string }) {
  const [tab, setTab] = useState<Tab>(initialTab);
  // Кириш/чиқишдан кейин сарлавҳадаги профил тугмаси янгилансин (манзил ўзгармайди)
  const { refresh } = useUser();
  useEffect(() => refresh(), [refresh]);
  const tabCls = (on: boolean) =>
    `min-h-12 flex-1 rounded-full text-sm font-semibold transition ${on ? "bg-ink text-bg" : "text-muted hover:text-ink"}`;

  return (
    <div className={`${card} mx-auto max-w-md`}>
      <div className="flex gap-1 rounded-full bg-bg p-1" role="tablist" aria-label="Кириш ёки рўйхатдан ўтиш">
        <button type="button" role="tab" aria-selected={tab === "login"} className={tabCls(tab === "login")} onClick={() => setTab("login")}>
          Кириш
        </button>
        <button type="button" role="tab" aria-selected={tab === "register"} className={tabCls(tab === "register")} onClick={() => setTab("register")}>
          Рўйхатдан ўтиш
        </button>
      </div>
      <div className="mt-5">{tab === "login" ? <LoginForm next={next} /> : <RegisterForm next={next} />}</div>
    </div>
  );
}

function LoginForm({ next }: { next: string }) {
  const [state, action, pending] = useActionState(loginAction, null);
  return (
    <form action={action} className="grid gap-4">
      <input type="hidden" name="next" value={next} />
      <Field label="Телефон рақами ёки логин">
        <input name="identifier" defaultValue={state?.values?.identifier} className={inputCls} required autoComplete="username" inputMode="text" placeholder="90 123 45 67" />
      </Field>
      <Field label="Пароль">
        <PasswordInput name="password" required autoComplete="current-password" />
      </Field>
      <FormMessage state={state} />
      <button className={btnPrimary} disabled={pending}>{pending ? "Текширилмоқда…" : "Кириш"}</button>
      <Link href="/profil/tiklash" className="justify-self-center py-2 text-sm font-semibold text-brand hover:underline">
        Паролни унутдингизми?
      </Link>
    </form>
  );
}

function RegisterForm({ next }: { next: string }) {
  const [state, action, pending] = useActionState(registerAction, null);
  // Телефон ёки логин билан — бири мажбурий, иккинчиси ихтиёрий
  const [by, setBy] = useState<"phone" | "login">("phone");
  useEffect(() => {
    if (state?.values?.login && !state.values.phone) setBy("login");
  }, [state]);
  const seg = (on: boolean) => `min-h-11 flex-1 rounded-full text-sm font-semibold transition ${on ? "bg-white/12 text-ink" : "text-muted hover:text-ink"}`;
  const phoneField = (required: boolean) => (
    <Field label={required ? "Телефон рақами" : "Телефон рақами (ихтиёрий)"} hint={required ? "Шу рақам ва пароль билан кирасиз. SMS юборилмайди." : undefined}>
      <input name="phone" defaultValue={state?.values?.phone} className={inputCls} required={required} type="tel" inputMode="tel" autoComplete="tel" placeholder="+998 90 123 45 67" />
    </Field>
  );
  const loginField = (required: boolean) => (
    <Field label={required ? "Логин" : "Логин (ихтиёрий)"} hint="Лотин ҳарфидан бошлансин: ҳарф, рақам, «_» ёки «.» (3–32 белги)">
      <input name="login" defaultValue={state?.values?.login} className={inputCls} required={required} minLength={3} maxLength={32} pattern="[A-Za-z][A-Za-z0-9_.]{2,31}" autoComplete="username" autoCapitalize="none" spellCheck={false} placeholder="dilnoza_k" />
    </Field>
  );
  return (
    <form action={action} className="grid gap-4">
      <input type="hidden" name="next" value={next} />
      <Field label="Исм ва фамилия">
        <input name="name" defaultValue={state?.values?.name} className={inputCls} required minLength={3} maxLength={80} autoComplete="name" placeholder="Масалан: Дилноза Каримова" />
      </Field>
      <div>
        <p className="mb-1.5 text-sm font-semibold">Нима билан рўйхатдан ўтасиз?</p>
        <div className="flex gap-1 rounded-full border border-white/10 p-1" role="radiogroup" aria-label="Рўйхатдан ўтиш усули">
          <button type="button" role="radio" aria-checked={by === "phone"} className={seg(by === "phone")} onClick={() => setBy("phone")}>Телефон билан</button>
          <button type="button" role="radio" aria-checked={by === "login"} className={seg(by === "login")} onClick={() => setBy("login")}>Логин билан</button>
        </div>
      </div>
      {by === "phone" ? phoneField(true) : loginField(true)}
      <Field label="Пароль" hint="Камида 8 белги">
        <PasswordInput name="password" required minLength={8} autoComplete="new-password" />
      </Field>
      <Field label="Паролни такрорланг">
        <PasswordInput name="password2" required minLength={8} autoComplete="new-password" />
      </Field>

      <details className="rounded-2xl border border-white/8 px-4 py-3" open={Boolean((by === "phone" ? state?.values?.login : state?.values?.phone) || state?.values?.email) || undefined}>
        <summary className="min-h-8 cursor-pointer text-sm font-semibold text-muted">
          {by === "phone" ? "Логин" : "Телефон"} ва электрон почта (ихтиёрий)
        </summary>
        <div className="mt-3 grid gap-4">
          {by === "phone" ? loginField(false) : phoneField(false)}
          <Field label="Электрон почта">
            <input name="email" defaultValue={state?.values?.email} type="email" className={inputCls} maxLength={200} autoComplete="email" placeholder="name@example.com" />
          </Field>
        </div>
      </details>

      <label className="flex items-start gap-3 text-sm">
        <input type="checkbox" name="agree" required className="mt-0.5 size-5 shrink-0 accent-[var(--color-brand)]" />
        <span className="text-muted">
          <Link href="/shartlar" target="_blank" className="font-semibold text-ink underline underline-offset-2">Фойдаланиш шартлари</Link> билан
          танишдим ва шахсий маълумотларим қайта ишланишига розиман
        </span>
      </label>
      <FormMessage state={state} />
      <button className={btnPrimary} disabled={pending}>{pending ? "Аккаунт очилмоқда…" : "Рўйхатдан ўтиш"}</button>
    </form>
  );
}
