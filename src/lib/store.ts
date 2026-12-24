import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";

export type Config = {
  apiKey: string;
  botToken: string;
  model: string;
  botId: number;
  botUsername: string;
  running: boolean;
  persona: string;
  /** Шанс (в %) влезть в разговор группы без обращения. */
  randomChance: number;
  /** Через сколько часов тишины написать первым, 0 = никогда. */
  silenceHours: number;
};

export type News = { text: string; updatedAt: string; source: "web_search" | "rss" };

export type ChatRow = {
  chatId: number;
  type: string;
  title: string;
  lastUserAt: string;
  lastBotAt: string | null;
};

export type MessageRow = {
  id: number;
  chatId: number;
  role: "user" | "assistant";
  name: string;
  text: string;
  createdAt: string;
};

type DbFile = {
  settings: Record<string, unknown>;
  chats: Record<string, ChatRow>;
  messages: Record<string, MessageRow[]>;
  nextMessageId: number;
};

const DATA_FILE = process.env.BOT_DATA_FILE || join(process.cwd(), "data", "bot-data.json");
const globalStore = globalThis as typeof globalThis & { __stariyBogData?: DbFile };

function emptyDb(): DbFile {
  return { settings: {}, chats: {}, messages: {}, nextMessageId: 1 };
}

function load(): DbFile {
  if (globalStore.__stariyBogData) return globalStore.__stariyBogData;

  let db = emptyDb();
  if (existsSync(/* turbopackIgnore: true */ DATA_FILE)) {
    const raw = readFileSync(/* turbopackIgnore: true */ DATA_FILE, "utf8");
    const parsed = JSON.parse(raw) as Partial<DbFile>;
    db = {
      settings: parsed.settings ?? {},
      chats: parsed.chats ?? {},
      messages: parsed.messages ?? {},
      nextMessageId: parsed.nextMessageId ?? 1,
    };
  }
  globalStore.__stariyBogData = db;
  return db;
}

function save() {
  const db = load();
  mkdirSync(dirname(DATA_FILE), { recursive: true });
  const tmp = `${DATA_FILE}.tmp`;
  writeFileSync(tmp, JSON.stringify(db, null, 2), "utf8");
  renameSync(tmp, DATA_FILE);
}

export async function getValue<T>(key: string): Promise<T | null> {
  const db = load();
  return (db.settings[key] as T | undefined) ?? null;
}

export async function setValue(key: string, value: unknown) {
  const db = load();
  db.settings[key] = value;
  save();
}

export const getConfig = () => getValue<Config>("config");

export async function updateConfig(patch: Partial<Config>) {
  const current = await getConfig();
  if (!current) throw new Error("Сначала вставь ключи");
  const next = { ...current, ...patch };
  await setValue("config", next);
  return next;
}

/* ---------- Чаты и сообщения (локальное хранилище вместо PostgreSQL) ---------- */

export async function countChats(): Promise<number> {
  return Object.keys(load().chats).length;
}

export async function upsertChat(chatId: number, type: string, title: string) {
  const db = load();
  const key = String(chatId);
  const now = new Date().toISOString();
  const existing = db.chats[key];
  db.chats[key] = {
    chatId,
    type,
    title,
    lastUserAt: now,
    lastBotAt: existing?.lastBotAt ?? null,
  };
  save();
}

export async function touchChatBot(chatId: number) {
  const db = load();
  const key = String(chatId);
  const existing = db.chats[key];
  if (existing) {
    existing.lastBotAt = new Date().toISOString();
    save();
  }
}

export async function addMessage(chatId: number, role: "user" | "assistant", name: string, text: string) {
  const db = load();
  const key = String(chatId);
  const list = db.messages[key] ?? [];
  list.push({
    id: db.nextMessageId++,
    chatId,
    role,
    name,
    text,
    createdAt: new Date().toISOString(),
  });
  // держим в памяти только последние 200 сообщений чата
  while (list.length > 200) list.shift();
  db.messages[key] = list;
  save();
}

export async function getMessages(chatId: number, limit = 30): Promise<MessageRow[]> {
  const list = load().messages[String(chatId)] ?? [];
  return list.slice(-limit);
}

export async function clearMessages(chatId: number) {
  const db = load();
  delete db.messages[String(chatId)];
  save();
}

export async function getQuietChats(silenceHours: number): Promise<ChatRow[]> {
  const now = Date.now();
  const silenceMs = silenceHours * 60 * 60 * 1000;
  const weekMs = 7 * 24 * 60 * 60 * 1000;
  return Object.values(load().chats).filter((c) => {
    if (c.type === "private") return false;
    const lastUser = Date.parse(c.lastUserAt);
    if (Number.isNaN(lastUser)) return false;
    if (now - lastUser < silenceMs) return false;
    if (now - lastUser > weekMs) return false;
    if (c.lastBotAt) {
      const lastBot = Date.parse(c.lastBotAt);
      if (!Number.isNaN(lastBot) && lastBot > lastUser + 10 * 60 * 1000) return false;
    }
    return true;
  });
}
