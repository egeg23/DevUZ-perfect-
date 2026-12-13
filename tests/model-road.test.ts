/**
 * Дорога к модели: прокси или ProxyAPI (lib/model-road.ts).
 *
 * 25–26 сентября у proxy6 лёг дата-центр, и сутки молчали ассистент на
 * сайте, разбор чатов скаутом и касания. Владелец: «как только прокси
 * вернётся — возвращаем его без моей команды; случится снова — снова на
 * ProxyAPI».
 */
import assert from "node:assert/strict";
import { readFileSync, readdirSync, statSync } from "node:fs";
import { test } from "node:test";

import Anthropic from "@anthropic-ai/sdk";

import {
  PROXYAPI_BASE,
  RETRY_PROXY_MS,
  createModelFetch,
  gatewayRefused,
  planRoads,
  usageFromJson,
  usageFromSse,
  type GatewayEvent,
  type ModelRoad,
} from "@/lib/model-road";

const ANTHROPIC_URL = "https://api.anthropic.com/v1/messages?beta=true";
const DIRECT = { direct: true };
const HOUR = 60 * 60_000;

type Seen = { url: string; road: ModelRoad; headers: Headers; dispatcher: unknown; body: unknown };

type Behaviour = { proxy: "ok" | "dead" | number; proxyapi?: "ok" | "dead" | number };

function rig(behaviour: Behaviour, key: string | null = "pa-key", first: string | null = null) {
  let clock = 1_000_000;
  const seen: Seen[] = [];
  const switches: ModelRoad[] = [];
  const settles: ModelRoad[] = [];
  const gateway: GatewayEvent[] = [];
  const fetchImpl = async (url: string, init: RequestInit & { dispatcher?: unknown } = {}) => {
    const road: ModelRoad = url.startsWith(PROXYAPI_BASE) ? "proxyapi" : "proxy";
    seen.push({ url, road, headers: new Headers(init.headers), dispatcher: init.dispatcher, body: init.body });
    const how = behaviour[road] ?? "ok";
    if (how === "dead") throw new TypeError("fetch failed");
    return new Response(JSON.stringify({ ok: true }), { status: how === "ok" ? 200 : how });
  };
  const road = createModelFetch({
    fetchImpl,
    key: async () => key,
    roadFirst: async () => first,
    direct: () => DIRECT,
    now: () => clock,
    onSwitch: (to) => {
      switches.push(to);
    },
    onSettle: (road) => {
      settles.push(road);
    },
    onGateway: (event) => {
      gateway.push(event);
    },
  });
  const call = () =>
    road.modelFetch(ANTHROPIC_URL, {
      method: "POST",
      headers: { "x-api-key": "sk-ant-secret", "anthropic-version": "2023-06-01", "content-type": "application/json" },
      body: JSON.stringify({ model: "claude-sonnet-5", max_tokens: 1 }),
    });
  return { road, call, seen, switches, settles, gateway, advance: (ms: number) => (clock += ms) };
}

test("порядок дорог: без ключа — только прокси; на ProxyAPI до срока — только шлюз", () => {
  assert.deepEqual(planRoads({ road: "proxy", retryAt: 0 }, 0, false), ["proxy"]);
  assert.deepEqual(planRoads({ road: "proxy", retryAt: 0 }, 0, true), ["proxy", "proxyapi"]);
  assert.deepEqual(planRoads({ road: "proxyapi", retryAt: 100 }, 50, true), ["proxyapi"]);
  assert.deepEqual(planRoads({ road: "proxyapi", retryAt: 100 }, 100, true), ["proxy", "proxyapi"]);
});

test("MODEL_ROAD=proxyapi: шлюз первым, Anthropic не трогаем; шлюз отказал — прямая дорога", async () => {
  assert.deepEqual(planRoads({ road: "proxy", retryAt: 0 }, 0, true, true), ["proxyapi", "proxy"]);
  assert.deepEqual(planRoads({ road: "proxy", retryAt: 0 }, 0, false, true), ["proxy"], "без ключа шлюза — как раньше");

  const r = rig({ proxy: "ok", proxyapi: "ok" }, "pa-key", " ProxyAPI ");
  assert.equal((await r.call()).status, 200);
  assert.deepEqual(r.seen.map((s) => s.road), ["proxyapi"], "запрос ушёл в Anthropic мимо шлюза");

  const down = rig({ proxy: "ok", proxyapi: "dead" }, "pa-key", "proxyapi");
  assert.equal((await down.call()).status, 200);
  assert.deepEqual(down.seen.map((s) => s.road), ["proxyapi", "proxy"]);

  const refused = rig({ proxy: "ok", proxyapi: 402 }, "pa-key", "proxyapi");
  assert.equal((await refused.call()).status, 200, "шлюз без денег — ответ должен прийти прямой дорогой");

  const off = rig({ proxy: "ok", proxyapi: "ok" }, "pa-key", "anthropic");
  await off.call();
  assert.deepEqual(off.seen.map((s) => s.road), ["proxy"], "другое значение — прежний порядок");
});

test("прокси умер — тот же запрос уходит через ProxyAPI: Bearer, без ключа Anthropic, мимо прокси", async () => {
  const r = rig({ proxy: "dead", proxyapi: "ok" });
  const response = await r.call();
  assert.equal(response.status, 200);
  assert.deepEqual(r.seen.map((s) => s.road), ["proxy", "proxyapi"]);

  const gateway = r.seen[1];
  assert.equal(gateway.url, `${PROXYAPI_BASE}/v1/messages?beta=true`);
  assert.equal(gateway.headers.get("authorization"), "Bearer pa-key");
  assert.equal(gateway.headers.get("x-api-key"), null, "ключ Anthropic ушёл на чужой сервер");
  assert.equal(gateway.headers.get("anthropic-version"), "2023-06-01");
  assert.equal(gateway.dispatcher, DIRECT, "к шлюзу пошли через мёртвый прокси");
  assert.equal(gateway.body, r.seen[0].body, "тело запроса потерялось по дороге");

  assert.equal(r.road.state().road, "proxyapi");
  assert.deepEqual(r.switches, ["proxyapi"], "владелец не узнал о смене дороги");
});

test("три часа ходим через шлюз, не тратя время на мёртвый прокси", async () => {
  const r = rig({ proxy: "dead", proxyapi: "ok" });
  await r.call();
  r.seen.length = 0;
  r.advance(RETRY_PROXY_MS - 1);
  await r.call();
  assert.deepEqual(r.seen.map((s) => s.road), ["proxyapi"]);
});

test("через три часа прокси ожил — возвращаемся сами, без команды", async () => {
  const behaviour: { proxy: "ok" | "dead"; proxyapi: "ok" } = { proxy: "dead", proxyapi: "ok" };
  const r = rig(behaviour);
  await r.call();
  behaviour.proxy = "ok";
  r.advance(RETRY_PROXY_MS);
  r.seen.length = 0;
  await r.call();
  assert.deepEqual(r.seen.map((s) => s.road), ["proxy"]);
  assert.equal(r.road.state().road, "proxy");
  assert.deepEqual(r.switches, ["proxyapi", "proxy"]);

  // И снова упал — снова на шлюз.
  behaviour.proxy = "dead";
  await r.call();
  assert.equal(r.road.state().road, "proxyapi");
  assert.deepEqual(r.switches, ["proxyapi", "proxy", "proxyapi"]);
});

test("через три часа прокси всё ещё мёртв — ещё три часа на шлюзе, без повторного сообщения", async () => {
  const r = rig({ proxy: "dead", proxyapi: "ok" });
  await r.call();
  r.advance(RETRY_PROXY_MS + HOUR);
  await r.call();
  assert.equal(r.road.state().road, "proxyapi");
  assert.ok(r.road.state().retryAt > RETRY_PROXY_MS, "срок следующей пробы не сдвинулся");
  assert.deepEqual(r.switches, ["proxyapi"]);
});

test("первая дорога процесса сверяется с объявленной — один раз, смена её не дублирует", async () => {
  // Процесс начинает «на прокси» и смены на прокси не видит: без сверки в
  // базе навсегда оставалось «объявлен ProxyAPI», и следующий уход на шлюз
  // владельцу не объявлялся (26.10.2026).
  const alive = rig({ proxy: "ok" });
  await alive.call();
  await alive.call();
  assert.deepEqual(alive.settles, ["proxy"]);
  assert.deepEqual(alive.switches, []);

  const dead = rig({ proxy: "dead", proxyapi: "ok" });
  await dead.call();
  assert.deepEqual(dead.switches, ["proxyapi"]);
  assert.deepEqual(dead.settles, [], "смена уже объявлена — сверять нечего");
});

test("ответ с ошибкой — дорога рабочая: через шлюз не повторяем и не переключаемся", async () => {
  // 529 «перегружено» по другой дороге будет тем же 529, а 400 спишет деньги дважды.
  for (const status of [400, 429, 529]) {
    const r = rig({ proxy: status, proxyapi: "ok" });
    const response = await r.call();
    assert.equal(response.status, status);
    assert.deepEqual(r.seen.map((s) => s.road), ["proxy"]);
    assert.deepEqual(r.switches, []);
  }
});

test("отказ шлюза — это 402, 401 и 403, а не любая ошибка", () => {
  for (const status of [401, 402, 403]) assert.equal(gatewayRefused(status), true);
  for (const status of [200, 400, 404, 429, 500, 529]) assert.equal(gatewayRefused(status), false);
});

test("28.09: у ProxyAPI кончился баланс, прокси лежит — владелец узнаёт сразу, один раз", async () => {
  const behaviour: Behaviour = { proxy: "dead", proxyapi: "ok" };
  const r = rig(behaviour);
  await r.call(); // прокси умер — ушли на шлюз
  behaviour.proxyapi = 402;
  r.seen.length = 0;

  const response = await r.call();
  assert.equal(response.status, 402, "вызывающий должен увидеть честный ответ шлюза");
  // Шлюз отказал — тут же пробуем прокси: вдруг ожил.
  assert.deepEqual(r.seen.map((s) => s.road), ["proxyapi", "proxy"]);
  assert.equal(r.gateway.length, 1);
  assert.deepEqual(r.gateway[0], { state: "refused", status: 402, detail: '{"ok":true}', proxyAlive: false });

  // Следующий запрос — сначала прокси, не ждём трёх часов; сообщение не повторяется.
  r.seen.length = 0;
  await r.call();
  assert.deepEqual(r.seen.map((s) => s.road), ["proxy", "proxyapi"]);
  assert.equal(r.gateway.length, 1);
});

test("баланс кончился, а прокси как раз ожил — запрос уходит через прокси, модель работает", async () => {
  const behaviour: Behaviour = { proxy: "dead", proxyapi: "ok" };
  const r = rig(behaviour);
  await r.call();
  behaviour.proxy = "ok";
  behaviour.proxyapi = 402;
  r.seen.length = 0;

  const response = await r.call();
  assert.equal(response.status, 200);
  assert.deepEqual(r.seen.map((s) => s.road), ["proxyapi", "proxy"]);
  assert.equal(r.road.state().road, "proxy");
  assert.deepEqual(r.switches, ["proxyapi", "proxy"]);
  assert.equal(r.gateway[0].state === "refused" && r.gateway[0].proxyAlive, true);
});

test("баланс пополнили — шлюз снова отвечает, владелец узнаёт и об этом", async () => {
  const behaviour: Behaviour = { proxy: "dead", proxyapi: 402 };
  const r = rig(behaviour);
  await r.call();
  behaviour.proxyapi = "ok";
  const response = await r.call();
  assert.equal(response.status, 200);
  assert.equal(r.road.state().road, "proxyapi");
  assert.deepEqual(r.gateway.map((g) => g.state), ["refused", "ok"]);
  // Дальше снова три часа через шлюз, без проб мёртвого прокси.
  r.seen.length = 0;
  await r.call();
  assert.deepEqual(r.seen.map((s) => s.road), ["proxyapi"]);
});

test("ответ модели с ошибкой через шлюз (429, 529) — не отказ шлюза: без проб прокси и без сообщений", async () => {
  for (const status of [429, 529]) {
    const behaviour: Behaviour = { proxy: "dead", proxyapi: "ok" };
    const r = rig(behaviour);
    await r.call();
    behaviour.proxyapi = status;
    r.seen.length = 0;
    const response = await r.call();
    assert.equal(response.status, status);
    assert.deepEqual(r.seen.map((s) => s.road), ["proxyapi"]);
    assert.deepEqual(r.gateway, []);
  }
});

test("ключа ProxyAPI нет — как раньше: только прокси, ошибка сети доходит до вызывающего", async () => {
  const r = rig({ proxy: "dead" }, null);
  await assert.rejects(r.call(), TypeError);
  assert.deepEqual(r.seen.map((s) => s.road), ["proxy"]);
});

test("посетитель закрыл чат — это не повод уходить на шлюз", async () => {
  const controller = new AbortController();
  const switches: ModelRoad[] = [];
  const road = createModelFetch({
    fetchImpl: async () => {
      controller.abort();
      throw new DOMException("aborted", "AbortError");
    },
    key: async () => "pa-key",
    direct: () => DIRECT,
    onSwitch: (to) => {
      switches.push(to);
    },
  });
  await assert.rejects(road.modelFetch(ANTHROPIC_URL, { signal: controller.signal }));
  assert.equal(road.state().road, "proxy");
  assert.deepEqual(switches, []);
});

test("настоящий SDK: запрос доходит до шлюза с ключом шлюза и тем же телом", async () => {
  const seen: { url: string; headers: Headers; body: string }[] = [];
  const road = createModelFetch({
    fetchImpl: async (url, init = {}) => {
      if (!url.startsWith(PROXYAPI_BASE)) throw new TypeError("fetch failed");
      seen.push({ url, headers: new Headers(init.headers), body: String(init.body) });
      return new Response(
        JSON.stringify({
          id: "msg_1",
          type: "message",
          role: "assistant",
          model: "claude-sonnet-5",
          content: [{ type: "text", text: "ок" }],
          stop_reason: "end_turn",
          stop_sequence: null,
          usage: { input_tokens: 1, output_tokens: 1 },
        }),
        { status: 200, headers: { "content-type": "application/json" } },
      );
    },
    key: async () => "pa-key",
    direct: () => DIRECT,
    onSwitch: () => undefined,
  });
  const client = new Anthropic({ apiKey: "sk-ant-secret", fetch: road.modelFetch, maxRetries: 0 });
  const message = await client.messages.create({
    model: "claude-sonnet-5",
    max_tokens: 5,
    messages: [{ role: "user", content: "привет" }],
  });
  assert.equal(message.content[0].type === "text" && message.content[0].text, "ок");
  assert.equal(seen.length, 1);
  assert.equal(seen[0].url, `${PROXYAPI_BASE}/v1/messages`);
  assert.equal(seen[0].headers.get("authorization"), "Bearer pa-key");
  assert.equal(seen[0].headers.get("x-api-key"), null);
  assert.equal(JSON.parse(seen[0].body).messages[0].content, "привет");
});

test("все клиенты модели создаются через anthropic() — с запасной дорогой", () => {
  const root = new URL("../", import.meta.url);
  const offenders: string[] = [];
  const walk = (dir: string) => {
    for (const name of readdirSync(new URL(dir, root))) {
      const path = `${dir}${name}`;
      if (statSync(new URL(path, root)).isDirectory()) walk(`${path}/`);
      else if (/\.(ts|tsx|mjs)$/.test(name) && path !== "lib/model-road.ts") {
        if (/new Anthropic\(/.test(readFileSync(new URL(path, root), "utf8"))) offenders.push(path);
      }
    }
  };
  walk("lib/");
  walk("app/");
  assert.deepEqual(offenders, [], "клиент без запасной дороги: при мёртвом прокси эти места замолчат");
});

/* ── Учёт расхода ─────────────────────────────────────────────────────── */

test("расход вызова: из обычного ответа и из потока чата", () => {
  assert.deepEqual(
    usageFromJson({
      model: "claude-sonnet-5",
      usage: { input_tokens: 1200, output_tokens: 340, cache_creation_input_tokens: 0, cache_read_input_tokens: 900 },
    }),
    { model: "claude-sonnet-5", input: 1200, output: 340, cacheWrite: 0, cacheRead: 900 },
  );
  assert.equal(usageFromJson({ error: { type: "overloaded" } }), null);

  const sse = [
    "event: message_start",
    `data: ${JSON.stringify({ type: "message_start", message: { model: "claude-opus-5", usage: { input_tokens: 40, output_tokens: 1, cache_creation_input_tokens: 9500, cache_read_input_tokens: 0 } } })}`,
    "",
    "event: content_block_delta",
    `data: ${JSON.stringify({ type: "content_block_delta", delta: { type: "text_delta", text: "Здравствуйте" } })}`,
    "",
    "event: message_delta",
    `data: ${JSON.stringify({ type: "message_delta", usage: { output_tokens: 120 } })}`,
    "",
    "event: message_delta",
    `data: ${JSON.stringify({ type: "message_delta", usage: { output_tokens: 310 } })}`,
    "",
  ].join("\n");
  assert.deepEqual(usageFromSse(sse), { model: "claude-opus-5", input: 40, output: 310, cacheWrite: 9500, cacheRead: 0 });
  assert.equal(usageFromSse("data: not json\n"), null);
});

test("у каждого вызова модели своя метка — по ней видно, какой узел сколько стоит", () => {
  const root = new URL("../", import.meta.url);
  const unlabeled: string[] = [];
  const walk = (dir: string) => {
    for (const name of readdirSync(new URL(dir, root))) {
      const path = `${dir}${name}`;
      if (statSync(new URL(path, root)).isDirectory()) walk(`${path}/`);
      else if (/\.(ts|tsx|mjs)$/.test(name) && path !== "lib/model-road.ts") {
        if (/\banthropic\(\s*\)/.test(readFileSync(new URL(path, root), "utf8"))) unlabeled.push(path);
      }
    }
  };
  walk("lib/");
  walk("app/");
  assert.deepEqual(unlabeled, [], "вызов без метки — его расход не с чем сравнить");
  const road = readFileSync(new URL("lib/model-road.ts", root), "utf8");
  assert.match(road, /from\("model_usage"\)\.insert/);
  assert.match(road, /meter\(site, url, response\.clone\(\)[^)]*\)\.catch/, "учёт не должен ронять ответ");
});

test("Anthropic закрыт (организация отключена, ключ, деньги) — тот же запрос через ProxyAPI, три часа там", async () => {
  // 10.12.2026 Anthropic отключил организацию студии, ProxyAPI с теми же моделями работал.
  const disabled = JSON.stringify({ type: "error", error: { type: "invalid_request_error", message: "This organization has been disabled." } });
  for (const [status, body] of [[400, disabled], [401, "{}"], [402, "{}"], [403, "{}"]] as const) {
    let clock = 1_000_000;
    const seen: ModelRoad[] = [];
    const road = createModelFetch({
      fetchImpl: async (url) => {
        const r: ModelRoad = url.startsWith(PROXYAPI_BASE) ? "proxyapi" : "proxy";
        seen.push(r);
        return r === "proxy" ? new Response(body, { status }) : new Response(JSON.stringify({ ok: true }), { status: 200 });
      },
      key: async () => "pa-key",
      direct: () => DIRECT,
      now: () => clock,
      onSwitch: () => {},
      onSettle: () => {},
      onGateway: () => {},
    });
    const call = () => road.modelFetch(ANTHROPIC_URL, { method: "POST", headers: { "x-api-key": "k" }, body: "{}" });
    assert.equal((await call()).status, 200, `${status}: клиент получил отказ Anthropic`);
    assert.deepEqual(seen, ["proxy", "proxyapi"], `${status}`);
    assert.equal(road.state().road, "proxyapi");
    seen.length = 0;
    clock += RETRY_PROXY_MS - 1;
    await call();
    assert.deepEqual(seen, ["proxyapi"], `${status}: три часа не ходим в закрытый Anthropic`);
  }
});

test("400 без слов об организации или балансе — дефект запроса: на ProxyAPI не уходим", async () => {
  const seen: ModelRoad[] = [];
  const road = createModelFetch({
    fetchImpl: async (url) => {
      const r: ModelRoad = url.startsWith(PROXYAPI_BASE) ? "proxyapi" : "proxy";
      seen.push(r);
      return new Response(JSON.stringify({ error: { message: "max_tokens: field required" } }), { status: 400 });
    },
    key: async () => "pa-key",
    direct: () => DIRECT,
    onSwitch: () => {},
    onSettle: () => {},
    onGateway: () => {},
  });
  assert.equal((await road.modelFetch(ANTHROPIC_URL, { method: "POST", body: "{}" })).status, 400);
  assert.deepEqual(seen, ["proxy"]);
});
