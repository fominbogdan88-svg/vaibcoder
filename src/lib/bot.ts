import type { Turn } from "./ai";
import { isNewsStale, refreshNews } from "./news";
import { generateReply } from "./reply";
import {
  addMessage,
  clearMessages,
  getConfig,
  getMessages,
  getQuietChats,
  getValue,
  setValue,
  touchChatBot,
  upsertChat,
  type Config,
} from "./store";
import { tg, TelegramError } from "./telegram";

type User = { id: number; first_name: string; username?: string; is_bot: boolean };
type Message = {
  message_id: number;
  date: number;
  chat: { id: number; type: string; title?: string; first_name?: string };
  from?: User;
  text?: string;
  caption?: string;
  reply_to_message?: { from?: User };
};
type Update = { update_id: number; message?: Message };

type Runtime = {
  abort: AbortController | null;
  timer: ReturnType<typeof setInterval> | null;
  queues: Map<number, { tail: Promise<void>; size: number }>;
  error: string;
  ticking: boolean;
};

const globalBot = globalThis as typeof globalThis & { __bot?: Runtime };
const runtime: Runtime = (globalBot.__bot ??= {
  abort: null,
  timer: null,
  queues: new Map(),
  error: "",
  ticking: false,
});

export const botState = () => ({ alive: !!runtime.abort, error: runtime.error });

const CALLS_HIM = /стар(ый|ого|ому|ым|ичок)\s*бог|stari[yi][\s_]*bog|^\s*бог[,!?]/i;

export async function loadHistory(chatId: number, limit = 30): Promise<Turn[]> {
  const rows = await getMessages(chatId, limit);
  return rows.map((m) => ({
    role: m.role,
    content: m.role === "user" ? `${m.name}: ${m.text}` : m.text,
  }));
}

async function sendAsBot(config: Config, chatId: number, text: string, replyTo?: number) {
  for (let i = 0; i < text.length; i += 4000) {
    await tg(config.botToken, "sendMessage", {
      chat_id: chatId,
      text: text.slice(i, i + 4000),
      ...(replyTo && i === 0 ? { reply_parameters: { message_id: replyTo, allow_sending_without_reply: true } } : {}),
    });
  }
  await addMessage(chatId, "assistant", "Старый Бог", text);
  await touchChatBot(chatId);
}

async function handle(config: Config, msg: Message) {
  const text = (msg.text ?? msg.caption ?? "").trim();
  const from = msg.from;
  if (!text || !from || from.is_bot) return;
  const chatId = msg.chat.id;
  const isPrivate = msg.chat.type === "private";
  const command = text.startsWith("/") ? text.split(/[\s@]/)[0].toLowerCase() : "";

  if (command === "/reset") {
    await clearMessages(chatId);
    await tg(config.botToken, "sendMessage", { chat_id: chatId, text: "Всё, забыл. Заново." });
    return;
  }

  const title = msg.chat.title ?? msg.chat.first_name ?? String(chatId);
  await upsertChat(chatId, msg.chat.type, title);
  await addMessage(chatId, "user", from.first_name, text.slice(0, 2000));

  // не отвечаем на то, что накопилось, пока бот был выключен
  if (Date.now() / 1000 - msg.date > 300) return;

  const addressed =
    isPrivate ||
    command === "/start" ||
    msg.reply_to_message?.from?.id === config.botId ||
    text.toLowerCase().includes(`@${config.botUsername.toLowerCase()}`) ||
    CALLS_HIM.test(text);
  if (!addressed && Math.random() * 100 >= config.randomChance) return;

  await tg(config.botToken, "sendChatAction", { chat_id: chatId, action: "typing" }).catch(() => {});
  try {
    const reply = await generateReply(
      config,
      await loadHistory(chatId),
      addressed ? "" : "К тебе не обращались: вкинь короткую реплику в разговор по теме.",
    );
    if (reply) await sendAsBot(config, chatId, reply, isPrivate ? undefined : msg.message_id);
    runtime.error = "";
  } catch (e) {
    runtime.error = (e as Error).message;
    console.error("[bot] ответ не получился:", runtime.error);
    if (addressed) {
      await tg(config.botToken, "sendMessage", { chat_id: chatId, text: "тиш тиш, у меня лагает. Напиши чуть позже" }).catch(
        () => {},
      );
    }
  }
}

/** Сообщения одного чата обрабатываются по очереди, разные чаты — параллельно. */
function enqueue(config: Config, msg: Message) {
  const id = msg.chat.id;
  const queue = runtime.queues.get(id) ?? { tail: Promise.resolve(), size: 0 };
  if (queue.size >= 5) return; // защита от флуда и расхода баланса
  queue.size++;
  queue.tail = queue.tail
    .then(() => handle(config, msg))
    .catch((e) => console.error("[bot]", (e as Error).message))
    .finally(() => {
      queue.size--;
    });
  runtime.queues.set(id, queue);
}

async function poll(abort: AbortController) {
  let offset = (await getValue<number>("offset")) ?? 0;
  while (!abort.signal.aborted) {
    try {
      const config = await getConfig();
      if (!config?.running) break;
      const updates = await tg<Update[]>(
        config.botToken,
        "getUpdates",
        { offset, timeout: 25, allowed_updates: ["message"] },
        AbortSignal.any([abort.signal, AbortSignal.timeout(40_000)]),
      );
      if (abort.signal.aborted) break;
      if (runtime.error.startsWith("Telegram:")) runtime.error = "";
      for (const u of updates) {
        offset = u.update_id + 1;
        if (u.message) enqueue(config, u.message);
      }
      if (updates.length) await setValue("offset", offset);
    } catch (e) {
      if (abort.signal.aborted) break;
      const code = e instanceof TelegramError ? e.code : 0;
      runtime.error =
        code === 409
          ? "Telegram: этим токеном уже пользуется другая программа. Закрой старого бота."
          : code === 401
            ? "Telegram: токен отозван или неверный."
            : `Telegram: ${(e as Error).message}`;
      await new Promise((r) => setTimeout(r, 5000));
    }
  }
}

/** Раз в 10 минут: освежить новости и, если чат давно молчит, написать первым. */
async function tick() {
  if (runtime.ticking) return;
  runtime.ticking = true;
  try {
    const config = await getConfig();
    if (!config?.running) return;
    if (await isNewsStale()) await refreshNews(config);
    if (!config.silenceHours) return;
    const hour = Number(new Date().toLocaleString("en-GB", { timeZone: "Europe/Moscow", hour: "2-digit", hourCycle: "h23" }));
    if (hour >= 1 && hour < 11) return;

    const quiet = await getQuietChats(config.silenceHours);
    for (const chat of quiet) {
      try {
        const history = await loadHistory(chat.chatId, 15);
        history.push({ role: "user", content: "(в чате давно тихо)" });
        const text = await generateReply(
          config,
          history,
          "Напиши первым одно короткое живое сообщение, чтобы расшевелить чат. Не как сводку новостей.",
        );
        if (text) await sendAsBot(config, chat.chatId, text);
      } catch (e) {
        console.error("[bot] не смог написать первым:", (e as Error).message);
      }
    }
  } catch (e) {
    console.error("[bot] tick:", (e as Error).message);
  } finally {
    runtime.ticking = false;
  }
}

export function stopBot() {
  runtime.abort?.abort();
  runtime.abort = null;
  if (runtime.timer) clearInterval(runtime.timer);
  runtime.timer = null;
  runtime.error = "";
}

export async function startBot() {
  stopBot();
  const config = await getConfig();
  if (!config?.running) return;
  const abort = new AbortController();
  runtime.abort = abort;
  runtime.timer = setInterval(() => void tick(), 10 * 60 * 1000);
  await tg(config.botToken, "deleteWebhook").catch(() => {});
  if (abort.signal.aborted) return;
  void poll(abort).catch((e) => {
    runtime.error = (e as Error).message;
    if (runtime.abort === abort) stopBot();
  });
  void tick();
}
