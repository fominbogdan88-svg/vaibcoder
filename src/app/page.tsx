"use client";

import { FormEvent, useCallback, useEffect, useRef, useState } from "react";

type Status = {
  configured: boolean;
  locked?: boolean;
  botUsername: string;
  model: string;
  running: boolean;
  alive: boolean;
  error: string;
  persona: string;
  randomChance: number;
  silenceHours: number;
  chats: number;
  news: { text: string; updatedAt: string; source: string } | null;
};
type Turn = { role: "user" | "assistant"; content: string };

const card = "rounded-2xl border border-white/10 bg-[#1b1d28] p-5 sm:p-6";
const input =
  "w-full rounded-xl border border-white/10 bg-[#0f1017] px-4 py-3 text-sm outline-none placeholder:text-slate-500 focus:border-violet-500";
const primary =
  "rounded-xl bg-violet-600 px-5 py-3 text-sm font-semibold text-white hover:bg-violet-500 disabled:cursor-wait disabled:opacity-50";
const ghost = "rounded-xl border border-white/10 px-4 py-2 text-sm hover:bg-white/5 disabled:opacity-50";

let session = "";

async function api<T = Record<string, unknown>>(body?: object): Promise<T> {
  const res = await fetch("/api/bot", {
    method: body ? "POST" : "GET",
    headers: { "Content-Type": "application/json", "x-session": session },
    body: body ? JSON.stringify(body) : undefined,
    cache: "no-store",
  });
  const json = await res.json().catch(() => ({ error: `Сервер ответил ${res.status}` }));
  if (!res.ok) throw new Error(json.error);
  return json as T;
}

function remember(value: string) {
  session = value;
  try {
    localStorage.setItem("sb-session", value);
  } catch {
    // в приватном режиме сессия живёт до перезагрузки
  }
}

export default function Home() {
  const [status, setStatus] = useState<Status | null>(null);
  const [busy, setBusy] = useState("");
  const [error, setError] = useState("");

  const load = useCallback(async () => {
    try {
      setStatus(await api<Status>());
    } catch (e) {
      setError((e as Error).message);
    }
  }, []);

  useEffect(() => {
    try {
      session = localStorage.getItem("sb-session") ?? "";
    } catch {}
    const first = setTimeout(load, 0);
    const timer = setInterval(load, 8000);
    return () => {
      clearTimeout(first);
      clearInterval(timer);
    };
  }, [load]);

  async function run(label: string, body: object) {
    setBusy(label);
    setError("");
    try {
      const result = await api<{ session?: string }>(body);
      if (result.session) remember(result.session);
      await load();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy("");
    }
  }

  return (
    <main className="mx-auto max-w-3xl space-y-4 px-4 py-10">
      <header className="mb-8">
        <p className="text-sm font-semibold uppercase tracking-widest text-violet-400">Telegram фан-бот</p>
        <h1 className="mt-1 text-4xl font-black">Старый Бог 💪</h1>
        <p className="mt-2 text-slate-400">Отвечает в чате в образе, следит за новостями и уважает Огр-мага.</p>
      </header>

      {error && <p role="alert" className="rounded-xl bg-red-500/15 p-4 text-sm text-red-300">{error}</p>}

      {!status ? (
        <p className="text-slate-400">Загрузка…</p>
      ) : !status.configured ? (
        <Setup busy={!!busy} onSubmit={(apiKey, botToken) => run("setup", { action: "setup", apiKey, botToken })} />
      ) : status.locked ? (
        <Login busy={!!busy} onSubmit={(botToken) => run("login", { action: "login", botToken })} />
      ) : (
        <Panel status={status} busy={busy} run={run} />
      )}
    </main>
  );
}

function Setup({ busy, onSubmit }: { busy: boolean; onSubmit: (apiKey: string, botToken: string) => void }) {
  const [apiKey, setApiKey] = useState("");
  const [botToken, setBotToken] = useState("");
  const submit = (e: FormEvent) => {
    e.preventDefault();
    onSubmit(apiKey, botToken);
  };
  return (
    <form onSubmit={submit} className={`${card} space-y-4`}>
      <label className="block space-y-2">
        <span className="text-sm font-semibold">API ключ (xingchiapi)</span>
        <input type="password" autoComplete="off" required className={input} placeholder="sk-…" value={apiKey} onChange={(e) => setApiKey(e.target.value)} />
      </label>
      <label className="block space-y-2">
        <span className="text-sm font-semibold">Ключ бота (от @BotFather)</span>
        <input type="password" autoComplete="off" required className={input} placeholder="123456789:AAH…" value={botToken} onChange={(e) => setBotToken(e.target.value)} />
      </label>
      <button className={`${primary} w-full`} disabled={busy}>{busy ? "Проверяю ключи…" : "✨ Запустить"}</button>
      <ol className="list-inside list-decimal space-y-1 text-sm text-slate-400">
        <li>В Telegram открой @BotFather → /newbot → скопируй токен.</li>
        <li>Для групп: /setprivacy → выбери бота → Disable, потом добавь его в чат.</li>
        <li>Если запущена старая программа бота с этим токеном, закрой её.</li>
      </ol>
    </form>
  );
}

function Login({ busy, onSubmit }: { busy: boolean; onSubmit: (botToken: string) => void }) {
  const [token, setToken] = useState("");
  return (
    <form
      className={`${card} space-y-4`}
      onSubmit={(e) => {
        e.preventDefault();
        onSubmit(token);
      }}
    >
      <p className="text-sm text-slate-300">Бот уже настроен. Чтобы управлять им, вставь его токен.</p>
      <input type="password" required className={input} placeholder="Токен бота" value={token} onChange={(e) => setToken(e.target.value)} />
      <button className={primary} disabled={busy}>Войти</button>
    </form>
  );
}

function Panel({ status, busy, run }: { status: Status; busy: string; run: (label: string, body: object) => Promise<void> }) {
  const online = status.running && status.alive && !status.error;
  const [persona, setPersona] = useState(status.persona);
  const [model, setModel] = useState(status.model);
  const [chance, setChance] = useState(status.randomChance);
  const [hours, setHours] = useState(status.silenceHours);
  const [models, setModels] = useState<string[]>([]);
  const [apiKey, setApiKey] = useState("");
  const [botToken, setBotToken] = useState("");

  useEffect(() => {
    api<{ models: string[] }>({ action: "models" })
      .then((r) => setModels(r.models))
      .catch(() => {});
  }, []);

  return (
    <>
      <section className={`${card} flex flex-wrap items-center justify-between gap-4`}>
        <div>
          <p className="flex items-center gap-2 font-bold">
            <span className={`h-3 w-3 rounded-full ${online ? "bg-emerald-400" : status.running ? "bg-amber-400" : "bg-slate-500"}`} />
            {online ? "Бот в сети" : status.running ? "Есть проблема" : "Бот остановлен"}
          </p>
          <a className="text-sm text-violet-300 underline" href={`https://t.me/${status.botUsername}`} target="_blank" rel="noreferrer">
            @{status.botUsername}
          </a>
          <span className="text-sm text-slate-400"> · чатов: {status.chats}</span>
        </div>
        <button className={ghost} disabled={!!busy} onClick={() => run("toggle", { action: status.running && status.alive ? "stop" : "start" })}>
          {status.running && status.alive ? "Остановить" : "Запустить"}
        </button>
        {status.error && <p className="w-full text-sm text-amber-300">{status.error}</p>}
      </section>

      <TestChat />

      <details className={card}>
        <summary className="cursor-pointer font-semibold">
          📰 Что он сейчас знает
          <span className="ml-2 text-sm font-normal text-slate-400">
            {status.news ? `обновлено ${new Date(status.news.updatedAt).toLocaleString("ru-RU")}` : "собирает новости…"}
          </span>
        </summary>
        <p className="mt-3 text-sm text-slate-400">
          Это фон в голове, в чат сводкой не отправляется. Обновляется каждые 3 часа.
          {status.news?.source === "rss" && " Веб-поиск API не сработал, поэтому здесь только заголовки из ленты."}
        </p>
        {status.news && <p className="mt-3 max-h-72 overflow-auto whitespace-pre-wrap break-words text-sm">{status.news.text}</p>}
        <button className={`${ghost} mt-3`} disabled={!!busy} onClick={() => run("news", { action: "news" })}>
          {busy === "news" ? "Читает…" : "Обновить сейчас"}
        </button>
      </details>

      <details className={card}>
        <summary className="cursor-pointer font-semibold">⚙️ Характер и поведение</summary>
        <div className="mt-4 space-y-4">
          <label className="block space-y-2 text-sm">
            <span>Характер</span>
            <textarea className={`${input} h-64`} value={persona} onChange={(e) => setPersona(e.target.value)} />
          </label>
          <label className="block space-y-2 text-sm">
            <span>Модель</span>
            <input list="models" className={input} value={model} onChange={(e) => setModel(e.target.value)} />
            <datalist id="models">{models.map((m) => <option key={m} value={m} />)}</datalist>
          </label>
          <label className="block space-y-2 text-sm">
            <span>В группе сам влезает в разговор: {chance}% сообщений</span>
            <input type="range" min={0} max={100} className="w-full accent-violet-500" value={chance} onChange={(e) => setChance(Number(e.target.value))} />
          </label>
          <label className="block space-y-2 text-sm">
            <span>Пишет первым после тишины, часов (0 = никогда; только 11:00–01:00 МСК)</span>
            <input type="number" min={0} max={72} className={input} value={hours} onChange={(e) => setHours(Number(e.target.value))} />
          </label>
          <div className="flex flex-wrap gap-2">
            <button className={primary} disabled={!!busy} onClick={() => run("save", { action: "save", persona, model, randomChance: chance, silenceHours: hours })}>
              {busy === "save" ? "Сохраняю…" : "Сохранить"}
            </button>
            <button
              className={ghost}
              disabled={!!busy}
              onClick={async () => {
                await run("reset", { action: "resetPersona" });
                const fresh = await api<Status>();
                setPersona(fresh.persona);
              }}
            >
              Вернуть стандартный характер
            </button>
          </div>
        </div>
      </details>

      <details className={card}>
        <summary className="cursor-pointer font-semibold">🔑 Заменить ключи</summary>
        <form
          className="mt-4 space-y-3"
          onSubmit={(e) => {
            e.preventDefault();
            run("setup", { action: "setup", apiKey, botToken }).then(() => {
              setApiKey("");
              setBotToken("");
            });
          }}
        >
          <input type="password" autoComplete="off" className={input} placeholder="Новый API ключ (пусто = оставить)" value={apiKey} onChange={(e) => setApiKey(e.target.value)} />
          <input type="password" autoComplete="off" className={input} placeholder="Новый токен бота (пусто = оставить)" value={botToken} onChange={(e) => setBotToken(e.target.value)} />
          <button className={primary} disabled={!!busy || (!apiKey && !botToken)}>{busy === "setup" ? "Проверяю…" : "Заменить"}</button>
        </form>
      </details>
    </>
  );
}

function TestChat() {
  const [history, setHistory] = useState<Turn[]>([]);
  const [text, setText] = useState("");
  const [waiting, setWaiting] = useState(false);
  const [error, setError] = useState("");
  const box = useRef<HTMLDivElement>(null);

  useEffect(() => {
    box.current?.scrollTo({ top: box.current.scrollHeight });
  }, [history, waiting]);

  async function send(e: FormEvent) {
    e.preventDefault();
    const content = text.trim();
    if (!content || waiting) return;
    const next: Turn[] = [...history, { role: "user", content }];
    setHistory(next);
    setText("");
    setError("");
    setWaiting(true);
    try {
      const { reply } = await api<{ reply: string }>({ action: "chat", history: next });
      setHistory([...next, { role: "assistant", content: reply }]);
    } catch (err) {
      setError((err as Error).message);
      setHistory(history);
      setText(content);
    } finally {
      setWaiting(false);
    }
  }

  return (
    <section className={card}>
      <h2 className="font-semibold">💬 Проверить прямо здесь</h2>
      <div ref={box} className="my-3 flex max-h-80 min-h-32 flex-col gap-2 overflow-auto">
        {!history.length && <p className="m-auto text-sm text-slate-500">Напиши что-нибудь, например «что думаешь про Огра?»</p>}
        {history.map((m, i) => (
          <p key={i} className={`max-w-[85%] whitespace-pre-wrap break-words rounded-2xl px-4 py-2 text-sm ${m.role === "user" ? "self-end bg-violet-600" : "self-start bg-white/10"}`}>
            {m.content}
          </p>
        ))}
        {waiting && <p className="text-sm text-slate-400">Старый Бог печатает…</p>}
      </div>
      {error && <p role="alert" className="mb-2 text-sm text-red-300">{error}</p>}
      <form onSubmit={send} className="flex gap-2">
        <input className={input} placeholder="Сообщение" value={text} onChange={(e) => setText(e.target.value)} />
        <button className={primary} disabled={waiting}>➤</button>
      </form>
    </section>
  );
}
