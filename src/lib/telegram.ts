const TG_BASE = process.env.TG_BASE_URL || "https://api.telegram.org";

export class TelegramError extends Error {
  constructor(public code: number, message: string) {
    super(message);
  }
}

export async function tg<T>(token: string, method: string, body: object = {}, signal?: AbortSignal): Promise<T> {
  let res: Response;
  try {
    res = await fetch(`${TG_BASE}/bot${token}/${method}`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
      signal: signal ?? AbortSignal.timeout(20_000),
      cache: "no-store",
    });
  } catch (e) {
    if (signal?.aborted) throw e;
    // не пробрасываем исходную ошибку: в ней может оказаться URL с токеном
    throw new TelegramError(0, "Нет связи с Telegram");
  }
  const json = (await res.json()) as { ok: boolean; result: T; error_code?: number; description?: string };
  if (!json.ok) throw new TelegramError(json.error_code ?? res.status, json.description ?? "Ошибка Telegram");
  return json.result;
}
