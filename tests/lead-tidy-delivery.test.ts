import assert from "node:assert/strict";
import { test } from "node:test";

import { requireFullRead, sentInSlot } from "@/lib/admin/lead-tidy-delivery";

test("повтор после неполной доставки пропускает только полученные порции того же захода", () => {
  const morning = new Date("2026-12-21T05:05Z");
  const delivered = "2026-12-21T05:00Z";
  const entries = [...Array(8).fill(delivered), null, "2026-12-18T05:00Z"];
  assert.equal(entries.filter(at => !sentInSlot(at, morning)).length, 2);
  assert.equal(sentInSlot(delivered, new Date("2026-12-21T11:00Z")), false);
  assert.equal(sentInSlot(delivered, new Date("2026-12-22T05:01Z")), false);
  assert.equal(sentInSlot("?", morning), false);
});

test("нет активности и нет данных о ней — разные результаты", () => {
  const ok = { data: [], count: 0, error: null };
  assert.doesNotThrow(() => requireFullRead(ok));
  for (const failure of [{ count: 1 }, { count: null }, { data: null }, { error: "503" }]) {
    assert.throws(() => requireFullRead({ ...ok, ...failure }));
  }
});
