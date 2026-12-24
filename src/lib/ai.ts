export const API_BASE = process.env.XC_BASE_URL || "https://api.xingchiapi.com/v1";
export const DEFAULT_MODEL = "gpt-6.1-sol";

export type Turn = { role: "user" | "assistant"; content: string };

class ApiError extends Error {
  constructor(public status: number, message: string) {
    super(message);
  }
}

const describe = (status: number, body: string) => {
  if (status === 403 && body.includes("client_not_allowed")) {
    return "Xingchiapi отклонил этот клиент: client_not_allowed. Это ограничение провайдера, а не обязательно неверный ключ. Прямые запросы из приложения сейчас не поддерживаются; нужно дождаться разрешения клиента или обратиться в поддержку Xingchiapi.";
  }
  if (status === 401) return `API ключ не принят (${status}). Проверьте ключ Xingchiapi. ${body.slice(0, 200)}`;
  if (status === 403) return `Доступ к API запрещён (${status}). Проверьте ключ и условия аккаунта. ${body.slice(0, 200)}`;
  if (status === 429) return `Лимит запросов или кончился баланс (429). ${body.slice(0, 200)}`;
  return `API ответил ${status}: ${body.slice(0, 300)}`;
};

export async function listModels(apiKey: string): Promise<string[]> {
  const res = await fetch(`${API_BASE}/models`, {
    headers: { Authorization: `Bearer ${apiKey}` },
    signal: AbortSignal.timeout(20_000),
    cache: "no-store",
  });
  if (!res.ok) throw new ApiError(res.status, describe(res.status, await res.text()));
  const json = (await res.json()) as { data?: { id: string }[] };
  return (json.data ?? []).map((m) => m.id).sort();
}

type ResponseJson = { output?: { content?: { type: string; text?: string }[] }[] };

const outputText = (r: ResponseJson) =>
  (r.output ?? [])
    .flatMap((o) => o.content ?? [])
    .filter((c) => c.type === "output_text")
    .map((c) => c.text ?? "")
    .join("");

async function request(apiKey: string, body: object): Promise<string> {
  const res = await fetch(`${API_BASE}/responses`, {
    method: "POST",
    headers: { Authorization: `Bearer ${apiKey}`, "Content-Type": "application/json", Accept: "text/event-stream" },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(180_000),
    cache: "no-store",
  });
  if (!res.ok) throw new ApiError(res.status, describe(res.status, await res.text()));
  const raw = await res.text();
  if (raw.trimStart().startsWith("{")) return outputText(JSON.parse(raw)).trim();

  // поток server-sent events
  let text = "";
  let final = "";
  for (const line of raw.split("\n")) {
    if (!line.startsWith("data:")) continue;
    const data = line.slice(5).trim();
    if (!data || data === "[DONE]") continue;
    const event = JSON.parse(data);
    if (event.type === "response.output_text.delta") text += event.delta;
    else if (event.type === "response.completed") final = outputText(event.response);
    else if (event.type === "response.failed" || event.type === "error") {
      throw new ApiError(502, `Ошибка модели: ${event.response?.error?.message ?? event.message ?? "неизвестно"}`);
    }
  }
  return (text || final).trim();
}

export async function ask(opts: {
  apiKey: string;
  model: string;
  instructions: string;
  input: Turn[];
  webSearch?: boolean;
}): Promise<string> {
  const base = {
    model: opts.model,
    instructions: opts.instructions,
    input: opts.input,
    stream: true,
    store: false,
    ...(opts.webSearch ? { tools: [{ type: "web_search" }] } : {}),
  };
  try {
    return await request(opts.apiKey, { ...base, reasoning: { effort: "low" } });
  } catch (e) {
    // не все модели понимают reasoning — повторяем без него
    if (e instanceof ApiError && e.status === 400) return request(opts.apiKey, base);
    throw e;
  }
}
