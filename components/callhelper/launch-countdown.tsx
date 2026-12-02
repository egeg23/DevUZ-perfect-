"use client";

import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";

/**
 * Обратный отсчёт до запуска CallHelper (владелец, 02.12.2026: «сделай таймер
 * обратного отчета а и после таймера все должно заработал. Само»). Минута
 * запуска приходит с сервера (CALLHELPER_LAUNCH_AT). Дошёл до нуля — страница
 * перечитывается с сервера, и там уже форма регистрации; на главной вместо
 * отсчёта встаёт ссылка `after`. До первого тика цифр нет: время сервера и
 * браузера разное, а разметка должна совпасть.
 */

const UNITS = [
  { key: "d", label: "дн", ms: 86_400_000 },
  { key: "h", label: "ч", ms: 3_600_000 },
  { key: "m", label: "мин", ms: 60_000 },
  { key: "s", label: "с", ms: 1_000 },
] as const;

export function partsOf(left: number): number[] {
  let rest = Math.max(0, left);
  return UNITS.map((u) => {
    const n = Math.floor(rest / u.ms);
    rest -= n * u.ms;
    return n;
  });
}

export function LaunchCountdown({ at, refresh = false, compact = false, after }: { at: string; refresh?: boolean; compact?: boolean; after?: { href: string; label: string } }) {
  const router = useRouter();
  const target = Date.parse(at);
  const [left, setLeft] = useState<number | null>(null);

  useEffect(() => {
    const tick = () => setLeft(target - Date.now());
    tick();
    const id = window.setInterval(tick, 1000);
    return () => window.clearInterval(id);
  }, [target]);

  const done = left !== null && left <= 0;
  useEffect(() => {
    if (done && refresh) router.refresh();
  }, [done, refresh, router]);

  if (done) {
    return after ? (
      <a href={after.href} className="box-cta inline-flex items-center rounded-full px-5 py-2.5 text-[0.92rem] font-semibold text-ink">
        {after.label}
      </a>
    ) : null;
  }

  const parts = left === null ? null : partsOf(left);
  const text = parts ? parts.map((n, i) => `${n} ${UNITS[i].label}`).join(" ") : "";
  return (
    <div role="timer" aria-label={text ? `До запуска ${text}` : "До запуска"} className={compact ? "flex gap-2" : "grid max-w-[26rem] grid-cols-4 gap-2 sm:gap-3"}>
      {UNITS.map((u, i) => (
        <span
          key={u.key}
          aria-hidden="true"
          className={
            compact
              ? "grid min-w-[3.1rem] place-items-center rounded-xl border border-white/15 bg-white/5 px-2 py-1.5"
              : "grid min-w-0 place-items-center rounded-2xl border border-green/30 bg-white/5 px-2 py-3"
          }
        >
          <b className={compact ? "font-display text-[1.15rem] font-bold tabular-nums text-white" : "font-display text-[clamp(1.6rem,4vw,2.4rem)] font-extrabold tabular-nums text-white"}>
            {parts ? String(parts[i]).padStart(2, "0") : "··"}
          </b>
          <small className="text-[0.72rem] text-white/60">{u.label}</small>
        </span>
      ))}
    </div>
  );
}
