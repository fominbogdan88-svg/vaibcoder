import { createHmac, timingSafeEqual } from "node:crypto";
import { ask, DEFAULT_MODEL, listModels, type Turn } from "@/lib/ai";
import { botState, startBot, stopBot } from "@/lib/bot";
import { refreshNews } from "@/lib/news";
import { DEFAULT_PERSONA } from "@/lib/persona";
import { generateReply } from "@/lib/reply";
import { countChats, getConfig, getValue, setValue, updateConfig, type Config, type News } from "@/lib/store";
import { tg, TelegramError } from "@/lib/telegram";

export const dynamic = "force-dynamic";

const sessionFor = (token: string) => createHmac("sha256", token).update("panel").digest("hex");

function authorized(req: Request, config: Config) {
  const given = Buffer.from(req.headers.get("x-session") ?? "");
  const expected = Buffer.from(sessionFor(config.botToken));
  return given.length === expected.length && timingSafeEqual(given, expected);
}

const fail = (error: string, status = 400) => Response.json({ error }, { status });

export async function GET(req: Request) {
  try {
    const config = await getConfig();
    if (!config) return Response.json({ configured: false });
    if (!authorized(req, config)) return Response.json({ configured: true, locked: true });
    const news = await getValue<News>("news");
    const chats = await countChats();
    return Response.json({
      configured: true,
      locked: false,
      botUsername: config.botUsername,
      model: config.model,
      running: config.running,
      persona: config.persona,
      randomChance: config.randomChance,
      silenceHours: config.silenceHours,
      chats,
      news,
      ...botState(),
    });
  } catch (e) {
    console.error(e);
    return fail("Локальное хранилище недоступно", 500);
  }
}

type Body = {
  action: string;
  apiKey?: string;
  botToken?: string;
  model?: string;
  persona?: string;
  randomChance?: number;
  silenceHours?: number;
  history?: Turn[];
};

const clamp = (v: unknown, max: number) => Math.min(max, Math.max(0, Math.round(Number(v) || 0)));

async function setup(body: Body, previous: Config | null) {
  const apiKey = body.apiKey?.trim() || previous?.apiKey;
  const botToken = body.botToken?.trim() || previous?.botToken;
  if (!apiKey || !botToken) return fail("Нужны оба ключа");
  if (!/^\d+:[\w-]{20,}$/.test(botToken)) return fail("Это не похоже на токен бота. Он выглядит так: 123456789:AAH…");

  const me = await tg<{ id: number; username: string }>(botToken, "getMe").catch((e: Error) => {
    if (e instanceof TelegramError && e.code === 0) {
      throw new Error("Не удалось связаться с Telegram. Проверьте интернет-соединение и попробуйте ещё раз.");
    }
    throw new Error(`Токен бота не принят: ${e.message}`);
  });
  const models = await listModels(apiKey);
  let model = previous?.model ?? DEFAULT_MODEL;
  if (models.length && !models.includes(model)) model = models.find((m) => m.startsWith("gpt")) ?? models[0];
  // пробный запрос: сразу видно, работают ли ключ и модель
  await ask({ apiKey, model, instructions: "Ответь одним словом.", input: [{ role: "user", content: "ку" }] });

  const config: Config = {
    persona: DEFAULT_PERSONA,
    randomChance: 10,
    silenceHours: 4,
    ...previous,
    apiKey,
    botToken,
    model,
    botId: me.id,
    botUsername: me.username,
    running: true,
  };
  stopBot();
  if (previous?.botId !== me.id) await setValue("offset", 0);
  await setValue("config", config);
  await startBot();
  return Response.json({ ok: true, session: sessionFor(botToken), models });
}

export async function POST(req: Request) {
  try {
    const body = (await req.json()) as Body;
    const config = await getConfig();

    if (body.action === "login") {
      if (!config || body.botToken?.trim() !== config.botToken) return fail("Токен не подходит", 401);
      return Response.json({ ok: true, session: sessionFor(config.botToken) });
    }
    if (config && !authorized(req, config)) return fail("Нет доступа", 401);
    if (body.action === "setup") return await setup(body, config);
    if (!config) return fail("Сначала вставь ключи");

    switch (body.action) {
      case "start":
        await updateConfig({ running: true });
        await startBot();
        break;
      case "stop":
        await updateConfig({ running: false });
        stopBot();
        break;
      case "save":
        await updateConfig({
          persona: body.persona?.trim().slice(0, 8000) || DEFAULT_PERSONA,
          model: body.model?.trim() || config.model,
          randomChance: clamp(body.randomChance, 100),
          silenceHours: clamp(body.silenceHours, 72),
        });
        break;
      case "resetPersona":
        await updateConfig({ persona: DEFAULT_PERSONA });
        break;
      case "news":
        if (!(await refreshNews(config))) return fail("Новости пока не достались, попробуй позже", 502);
        break;
      case "models":
        return Response.json({ models: await listModels(config.apiKey) });
      case "chat": {
        const history = (body.history ?? []).slice(-20).map((t) => ({
          role: t.role === "assistant" ? ("assistant" as const) : ("user" as const),
          content: String(t.content).slice(0, 2000),
        }));
        return Response.json({ reply: await generateReply(config, history) });
      }
      default:
        return fail("Неизвестное действие");
    }
    return Response.json({ ok: true });
  } catch (e) {
    console.error(e);
    return fail((e as Error).message.slice(0, 400), 502);
  }
}
