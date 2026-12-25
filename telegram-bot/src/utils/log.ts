/** Логи без секретов: токен бота, ключ API и коды подключения вырезаются. */
export function redact(input: unknown): string {
  const text = input instanceof Error ? `${input.name}: ${input.message}` : String(input);
  let out = text
    .replace(/\d{6,}:[A-Za-z0-9_-]{30,}/g, "<token>")
    .replace(/Bearer\s+\S+/gi, "Bearer <key>")
    .replace(/\b[A-HJ-NP-Z2-9]{4}-[A-HJ-NP-Z2-9]{4}\b/g, "<code>");
  for (const secret of [process.env.TELEGRAM_BOT_TOKEN, process.env.API_SERVICE_KEY]) {
    if (secret && secret.length > 5) out = out.split(secret).join("<secret>");
  }
  return out;
}

const stamp = () => new Date().toLocaleTimeString("ru-RU", { hour12: false });

export const log = {
  info: (message: string) => console.log(`${stamp()}  ${redact(message)}`),
  warn: (message: string) => console.warn(`${stamp()}  ⚠️  ${redact(message)}`),
  error: (message: string, error?: unknown) =>
    console.error(`${stamp()}  ❌ ${redact(message)}${error === undefined ? "" : ` — ${redact(error)}`}`),
};
