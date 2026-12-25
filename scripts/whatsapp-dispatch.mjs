/** Run from a private scheduler with WA_SITE_ORIGIN and WA_CRON_SECRET in the environment. */
const origin = process.env.WA_SITE_ORIGIN?.trim();
const secret = process.env.WA_CRON_SECRET?.trim();
try {
  if (!origin || new URL(origin).origin !== origin || !origin.startsWith('https://') || !secret || secret.length < 20)
    throw Error();
  const r = await fetch(origin + '/api/whatsapp/dispatch', {
    method: 'POST',
    redirect: 'error',
    signal: AbortSignal.timeout(20000),
    headers: { Authorization: 'Bearer ' + secret },
  });
  if (!r.ok) throw Error();
  const { accepted, failed } = await r.json();
  if (!Number.isSafeInteger(accepted) || !Number.isSafeInteger(failed)) throw Error();
  console.log(JSON.stringify({ accepted, failed }));
  if (failed) process.exitCode = 1;
} catch {
  console.error('Не удалось проверить отправку WhatsApp. Проверьте адрес сайта, режим live и ключ планировщика.');
  process.exitCode = 1;
}
