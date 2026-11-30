import { directDispatcher, roadFetch } from "@/lib/egress.mjs";

/**
 * Дорога звука в Яндекс SpeechKit: напрямую, мимо прокси.
 *
 * 30.11.2026: распознавание шло общей дорогой сервера, а она начинает с
 * прокси (он за границей и нужен для модели). Голос клиента делал крюк
 * «сервер → прокси за рубежом → Яндекс в России»: лишние доли секунды на
 * каждой реплике и звук разговора на чужом узле, хоть и шифром. Яндекс с
 * нашего сервера открыт напрямую, как Platega. Прокси остаётся запасной
 * дорогой, только если прямая оборвалась до ответа.
 */
type Fetch = (url: string, init?: RequestInit & { dispatcher?: unknown }) => Promise<Response>;

export function makeSttFetch(deps: { direct?: () => unknown; fetchImpl?: Fetch; fallback?: Fetch; log?: (line: string) => void } = {}) {
  const direct = deps.direct ?? directDispatcher;
  const fetchImpl = deps.fetchImpl ?? ((url, init) => fetch(url, init as RequestInit));
  const fallback = deps.fallback ?? ((url, init) => roadFetch(url, init));
  const log = deps.log ?? ((line) => console.error(line));
  let told = false;
  return async function sttFetch(url: string, init: RequestInit = {}): Promise<Response> {
    const agent = direct();
    // Прокси не задан: обычный fetch и так идёт напрямую.
    if (!agent) return fetchImpl(url, init);
    try {
      return await fetchImpl(url, { ...init, dispatcher: agent });
    } catch (error) {
      if (init.signal?.aborted || !(error instanceof TypeError)) throw error;
      if (!told) log("callhelper: Яндекс напрямую не ответил, распознавание идёт запасной дорогой");
      told = true;
      return fallback(url, init);
    }
  };
}

export const sttFetch = makeSttFetch();
