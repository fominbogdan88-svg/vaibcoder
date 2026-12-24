/** Запускает бота вместе с сервером, если ключи уже сохранены. */
export async function register() {
  if (process.env.NEXT_RUNTIME === "nodejs") {
    const { startBot } = await import("./lib/bot");
    void startBot().catch((e) => console.error("[bot] автозапуск не удался:", (e as Error).message));
  }
}
