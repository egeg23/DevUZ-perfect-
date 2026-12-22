"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect } from "react";

import { LinkPending } from "@/components/admin/link-pending";
import { usePanelDict } from "@/components/admin/panel-locale";
import { callhelperClientsDict } from "@/content/admin-panel/callhelper-clients";
import { OWNER_TABS, tabOfHash, type OwnerTab } from "@/lib/callhelper/owner-tabs";

/**
 * Вкладки раздела CallHelper владельца. Якорь до сервера не доходит, поэтому
 * старую ссылку «/admin/callhelper#box» на свою вкладку переводит браузер.
 */
export function CallHelperTabs({ tab }: { tab: OwnerTab }) {
  const t = usePanelDict(callhelperClientsDict);
  const router = useRouter();

  useEffect(() => {
    const follow = () => {
      const want = tabOfHash(window.location.hash);
      if (want && want !== tab) router.replace(`/admin/callhelper?tab=${want}${window.location.hash}`);
    };
    follow();
    window.addEventListener("hashchange", follow);
    return () => window.removeEventListener("hashchange", follow);
  }, [tab, router]);

  return (
    <nav aria-label={t.tabs} className="no-scrollbar overflow-x-auto">
      <div className="flex w-max gap-2 pb-1">
        {OWNER_TABS.map((key) => (
          <Link
            key={key}
            href={`/admin/callhelper?tab=${key}`}
            aria-current={key === tab ? "page" : undefined}
            className={`whitespace-nowrap rounded-full border px-4 py-2 text-sm transition-colors ${key === tab ? "border-green/60 bg-green/10 font-medium text-green" : "border-line text-muted hover:text-text"}`}
          >
            {t[`tab_${key}`]}
            <LinkPending />
          </Link>
        ))}
      </div>
    </nav>
  );
}
