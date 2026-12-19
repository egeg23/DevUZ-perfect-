import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";

import { currentOffice, staffOffice, withOffice, type Office } from "@/lib/admin/office-context";
import { OFFICE_TABLES, officeFetch } from "@/lib/admin/office-fetch";
import { forget, memo } from "@/lib/memo";

const base = "https://db.invalid/rest/v1/";

async function query(office: Office, path: string, method = "GET") {
  let sent: { url: URL; header: string | null } | undefined;
  const client = officeFetch(async (input, init) => {
    sent = {
      url: new URL(String(input)),
      header: new Headers(init?.headers).get("x-devuz-office"),
    };
    return new Response(null);
  });
  const result = await withOffice(office, () => client(base + path, { method, headers: { "x-devuz-office": "all" } }));
  return { sent, status: result.status };
}

test("граница офиса одинакова для карточек, поиска, подсчётов, обновления и удаления", async () => {
  for (const office of ["pl", "uz_ge"] as const) {
    for (const method of ["GET", "HEAD", "PATCH", "DELETE", "POST"]) {
      for (const table of ["staff", "staff_tasks", "staff_task_events", "leads", "scout_signals", "scout_tenders", "projects"]) {
        const { sent } = await query(office, table + "?id=eq.123&office=eq.private&office=eq.all", method);
        assert.equal(sent?.header, office);
        assert.equal(sent?.url.searchParams.get("id"), "eq.123");
        if (method === "POST") continue;
        const shared = table === "staff" && (method === "GET" || method === "HEAD");
        assert.deepEqual(sent?.url.searchParams.getAll("office"), [shared ? "in.(" + office + ",all)" : "eq." + office]);
      }
    }
  }
  assert.equal((await query("all", "staff_tasks")).sent?.url.searchParams.has("office"), false);
  assert.equal((await query("pl", "lead_messages?select=staff!fk(display_name)")).sent?.url.searchParams.get("staff.office"), "in.(pl,all)");
});

test("новые общие таблицы и процедуры для PL закрыты по умолчанию", async () => {
  for (const path of ["future_data", "audit_events", "rpc/future_data"]) {
    assert.equal((await query("pl", path)).status, 403);
  }
  assert.equal((await query("pl", "audit_events", "POST")).status, 200);
  assert.equal((await query("pl", "help_videos", "DELETE")).status, 403);
  assert.throws(() => staffOffice({ role: "head", office: "all" }));
  assert.throws(() => staffOffice({ role: "manager" }));
  assert.equal(staffOffice({ role: "admin", office: "all" }), "all");
});

test("параллельные запросы и повторное чтение с главной не делят кэш", async () => {
  const values = await Promise.all((["pl", "uz_ge", "all", "uz_ge", "pl"] as const).map((tag) =>
    withOffice(tag, async () => {
      await Promise.resolve();
      const resolved = await memo("office-test", 60000, currentOffice);
      assert.equal(resolved, tag);
      return resolved;
    })));
  assert.deepEqual(values, ["pl", "uz_ge", "all", "uz_ge", "pl"]);
  forget("office-test");
});

test("каждой разделённой таблице соответствуют колонка и проверка записи в БД", () => {
  const sql = readFileSync(new URL("../supabase/migrations/0214_office_scope.sql", import.meta.url), "utf8");
  assert.equal(sql.match(/create trigger guard_office /g)?.length, OFFICE_TABLES.size);
  assert.equal(sql.match(/notify pgrst/g)?.length, 1);
  for (const table of OFFICE_TABLES) {
    assert.ok(sql.includes("alter table public." + table + " add column office "), table);
    assert.ok(sql.includes("on public." + table + "\n  for each row execute function public.check_devuz_office("), table);
  }
});
