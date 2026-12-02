"use client";

import { useEffect, useState } from "react";

import css from "../shop.module.css";

type Wow = { name: string; after: number; used: number; left: number; open: boolean };

const num = (n: number) => n.toLocaleString("ru-RU");

/**
 * Сколько минут компании осталось до старшего тарифа (владелец, 02.12.2026:
 * «покажи сколько минут осталось до открытия тарифа»). Кука кабинета живёт на
 * /api/callhelper и уходит с этим запросом сама; не вошёл — строки нет.
 */
export function WowLeft() {
  const [wow, setWow] = useState<Wow | null>(null);
  useEffect(() => {
    const stop = new AbortController();
    fetch("/api/callhelper/v1/me", { credentials: "same-origin", signal: stop.signal })
      .then((r) => (r.ok ? r.json() : null))
      .then((d: { wow?: Wow | null } | null) => {
        if (d?.wow && Number.isFinite(d.wow.left)) setWow(d.wow);
      })
      .catch(() => {});
    return () => stop.abort();
  }, []);
  if (!wow) return null;
  return (
    <div className={css.wowLeft}>
      <p>
        {wow.open ? (
          <b>Вашей компании тариф уже открыт: напишите в поддержку, подключим.</b>
        ) : (
          <>
            Вашей компании осталось <b>{num(wow.left)} мин</b>
          </>
        )}
      </p>
      <div className={css.wowBar} aria-hidden>
        <span style={{ transform: `scaleX(${Math.min(1, wow.used / wow.after)})` }} />
      </div>
      <p className={css.lockNote}>
        Наговорено {num(wow.used)} из {num(wow.after)} минут
      </p>
    </div>
  );
}
