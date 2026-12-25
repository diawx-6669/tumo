/* Модуль Telegram. На экраны сайта подключается одной строкой: TelegramStrip, TelegramCard, TelegramGo */
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { TelegramCategory, TelegramLink, TelegramStatus } from '@shared/contracts';
import { api, type ApiFail } from '../api';
import { useApp } from '../context';
import { qrMatrix, qrPath } from '../next/qr';
import { errorText, fmtMoment } from '../i18n';
import { Button, Chip, copyText, Dialog, Icon, Note, Switch, toast } from '../ui';
import { refresh, setStatus, useTelegram } from './state';
import './telegram.css';

/** Экран бота. Только название раздела: чей он, бот знает из привязки */
export type Target = 'home' | 'schedule' | 'attendance' | 'risk' | 'workshops' | 'step' | `map_${string}` | `task_${string}`;
const goUrl = (bot: string, target: Target) => `https://t.me/${bot}?start=${target === 'home' ? '' : `go_${target}`}`.replace(/\?start=$/, '');
const External = ({ href, main, children }: { href: string; main?: boolean; children: React.ReactNode }) => (
  <a className={`btn ${main ? 'btn--main' : ''}`} href={href} target="_blank" rel="noopener noreferrer"><Icon name="send" />{children}</a>
);

/** Кнопка с контекстом: подключённому открывает нужный раздел бота, остальным сначала предлагает подключиться */
export function TelegramGo({ target, children }: { target: Target; children: React.ReactNode }) {
  const s = useTelegram();
  const [open, setOpen] = useState(false);
  if (!s?.bot || (!s.linkedAt && !s.online)) return null;
  return s.linkedAt
    ? <External href={goUrl(s.bot, target)}>{children}</External>
    : <><Button icon="send" onClick={() => setOpen(true)}>{children}</Button>{open && <Connect target={target} onClose={() => setOpen(false)} />}</>;
}

const BOT = 'Tumo_ast_ai_bot';
/** Просто открывает бота. Если он на связи с сайтом, ссылка сразу подключает этого ученика */
function OpenBot({ main }: { main?: boolean }) {
  const { t } = useApp();
  const s = useTelegram();
  const label = t('Открыть Telegram-бота', 'Telegram-ботты ашу');
  const open = async (e: React.MouseEvent) => {
    if (!s?.online || s.linkedAt) return;
    e.preventDefault();
    const tab = window.open('', '_blank'); // вкладку открываем сразу: после ответа сервера браузер её заблокирует
    const url = await api.telegram.link('home').then((l) => l.url, () => null) ?? goUrl(BOT, 'home');
    if (tab) tab.location.href = url; else location.href = url;
  };
  return <a className={`btn ${main ? 'btn--main' : ''}`} href={goUrl(s?.bot ?? BOT, 'home')} target="_blank" rel="noopener noreferrer" onClick={open}><Icon name="send" />{label}</a>;
}

/** Личный код для бота. Кнопка видна всегда: и без связи с ботом, и после привязки, чтобы подключить другой телефон */
function GetCode() {
  const { t } = useApp();
  const [open, setOpen] = useState(false);
  return <><Button icon="key" onClick={() => setOpen(true)}>{t('Получить код', 'Код алу')}</Button>{open && <Connect target="home" onClose={() => setOpen(false)} />}</>;
}

/** Полоса у ближайшего занятия на главной */
export function TelegramStrip() {
  const { me } = useApp();
  const s = useTelegram();
  return <div className="tg-strip">{s?.linkedAt && s.bot && me.dashboard.nextSession && <Take />}<OpenBot /><GetCode /></div>;
}

/** «Взять с собой»: карточка ближайшего занятия в личный Telegram. «Отправлено» пишем только после ответа Telegram */
function Take() {
  const { t, lang } = useApp();
  const [state, setState] = useState<'idle' | 'busy' | 'sent'>('idle');
  const alive = useRef(true);
  useEffect(() => { alive.current = true; return () => { alive.current = false; }; }, []);
  const send = async () => {
    setState('busy');
    try {
      let r = await api.telegram.take();
      while (r.state === 'queued' && r.id && alive.current) { await new Promise((ok) => setTimeout(ok, 1500)); r = await api.telegram.taken(r.id); }
      if (!alive.current) return;
      if (r.state === 'sent') { setState('sent'); toast(t('Карточка занятия уже в Telegram', 'Сабақ карточкасы Telegram-да')); setTimeout(() => alive.current && setState('idle'), 15_000); return; }
      if (r.state === 'unlinked') refresh().catch(() => {});
      toast(r.state === 'offline' ? t('Бот сейчас не запущен. Попробуй позже.', 'Бот қазір іске қосылмаған. Кейінірек көр.') : r.state === 'unlinked' ? t('Telegram отключён. Подключи его снова.', 'Telegram ажыратылған. Қайта қос.') : t('Не получилось отправить. Попробуй ещё раз.', 'Жіберілмеді. Қайталап көр.'));
    } catch (e) { toast(errorText(e as ApiFail, lang)); }
    if (alive.current) setState('idle');
  };
  return <Button icon={state === 'sent' ? 'check' : 'phone'} busy={state === 'busy'} disabled={state === 'sent'} onClick={send}>{state === 'sent' ? t('Отправлено', 'Жіберілді') : state === 'busy' ? t('Отправляем…', 'Жіберілуде…') : t('Взять с собой', 'Өзіңмен ала кет')}</Button>;
}

const NAMES: Record<TelegramCategory, [string, string]> = {
  today: ['Сегодня есть занятие', 'Бүгін сабақ бар'], hour: ['За час до занятия', 'Сабаққа бір сағат қалғанда'], freeze: ['Риск Freeze', 'Freeze қаупі'],
  feedback: ['Замечание или отклонённое задание', 'Ескертпе немесе қабылданбаған тапсырма'], award: ['Задание принято', 'Тапсырма қабылданды'],
  prerequisites: ['Что осталось сдать до воркшопа', 'Воркшопқа дейін не тапсыру керек'], weekly: ['Сводка за неделю', 'Апталық қорытынды'],
};

/** Блок в «Профиле»: статус, уведомления, отключение */
export function TelegramCard() {
  const { t, lang } = useApp();
  const s = useTelegram();
  const [fail, setFail] = useState('');
  const [busy, setBusy] = useState(false);
  const i = lang === 'kk' ? 1 : 0;
  const run = async (job: () => ReturnType<typeof api.telegram.status>, done?: string) => {
    setBusy(true); setFail('');
    try { setStatus(await job()); if (done) toast(done); } catch (e) { setFail(errorText(e as ApiFail, lang)); } finally { setBusy(false); }
  };
  if (!s) return null;
  return (
    <section className="open stack tg-card">
      <div className="row row--between"><h2 className="tg-title"><Icon name="send" />{t('Telegram-ассистент', 'Telegram-көмекші')}</h2>{s.linkedAt ? <Chip tone="ok" icon="check">{t('Подключён', 'Қосылған')}</Chip> : <Chip icon="circle">{t('Не подключён', 'Қосылмаған')}</Chip>}</div>
      <p className="muted">{t('Занятие, кабинет на карте и следующий шаг прямо в Telegram. Данные те же, что здесь.', 'Сабақ, картадағы кабинет және келесі қадам тікелей Telegram-да. Деректер осындағымен бірдей.')}</p>
      {s.linkedAt && (
        <fieldset className="tg-notify" disabled={busy}>
          <legend>{t('Уведомления', 'Хабарламалар')}</legend>
          <p className="small muted">{t('Те же настройки видны в боте.', 'Дәл осы баптаулар ботта да көрінеді.')}</p>
          {(Object.keys(NAMES) as TelegramCategory[]).map((c) => <Switch key={c} label={NAMES[c][i]!} checked={s.notify.includes(c)} onChange={(on) => run(() => api.telegram.notify({ [c]: on }))} />)}
          <p className="small muted">{t('Учебная дата в данных не меняется, поэтому новых замечаний и сводки за неделю сейчас не будет. Пример каждого уведомления есть в боте.', 'Деректердегі оқу күні өзгермейді, сондықтан жаңа ескертпелер мен апталық қорытынды әзірге келмейді. Әр хабарламаның үлгісі ботта бар.')}</p>
        </fieldset>
      )}
      {fail && <Note tone="bad" role="alert">{fail}</Note>}
      <div className="row">
        {s.linkedAt && s.bot
          ? <><External main href={goUrl(s.bot, 'home')}>{t('Открыть бота', 'Ботты ашу')}</External><Button variant="bad" busy={busy} onClick={() => run(api.telegram.unlink, t('Telegram отключён', 'Telegram ажыратылды'))}>{t('Отключить', 'Ажырату')}</Button></>
          : <OpenBot main />}
        <GetCode />
      </div>
      {s.linkedAt && <p className="small muted">{t(`Подключён ${fmtMoment(s.linkedAt, lang)}. Смена пароля отключает Telegram.`, `Қосылған уақыты: ${fmtMoment(s.linkedAt, lang)}. Құпиясөз ауысса, Telegram ажыратылады.`)}</p>}
    </section>
  );
}

/** Окно подключения: личный код, кнопка в Telegram и QR на компьютере */
function Connect({ target, onClose }: { target: Target; onClose: () => void }) {
  const { t, lang } = useApp();
  const [was, setWas] = useState<TelegramStatus | null>(null); // статус до привязки: по нему видно, что подключился именно новый код
  const [link, setLink] = useState<TelegramLink | null>(null);
  const [left, setLeft] = useState(0);
  const [done, setDone] = useState(false);
  const [fail, setFail] = useState('');
  const asked = useRef(false);
  const make = useCallback(async () => {
    setFail(''); setLink(null);
    try { const before = await api.telegram.status(), l = await api.telegram.link(target); setWas(before); setLink(l); setLeft(Math.ceil((Date.parse(l.expiresAt) - Date.now()) / 1000)); } catch (e) { setFail(errorText(e as ApiFail, lang)); }
  }, [target, lang]);
  useEffect(() => { if (!asked.current) { asked.current = true; void make(); } }, [make]);
  useEffect(() => {
    if (!link || done) return;
    const clock = setInterval(() => setLeft(Math.max(0, Math.ceil((Date.parse(link.expiresAt) - Date.now()) / 1000))), 1000);
    const poll = setInterval(() => { if (Date.parse(link.expiresAt) > Date.now()) api.telegram.status().then((s) => { if (s.linkedAt && s.linkedAt !== was?.linkedAt) { setDone(true); toast(t('Telegram подключён', 'Telegram қосылды')); } }, () => {}); }, 2500);
    return () => { clearInterval(clock); clearInterval(poll); };
  }, [link, was, done, t]);
  // общее состояние меняем при закрытии: иначе кнопка, открывшая окно, исчезла бы вместе с ним
  const close = () => { onClose(); refresh().catch(() => {}); };
  const over = !!link && left <= 0;
  return (
    <Dialog title={t('Подключить Telegram', 'Telegram-ды қосу')} onClose={close}>
      {done ? (
        <div className="stack">
          <Note tone="ok" role="status" title={t('Готово, Telegram подключён', 'Дайын, Telegram қосылды')}>{t('Напоминания можно включить в «Профиле» или в самом боте.', 'Еске салуды «Профильде» немесе боттың өзінде қосуға болады.')}</Note>
          <Button variant="main" onClick={close}>{t('Вернуться в кабинет', 'Кабинетке оралу')}</Button>
        </div>
      ) : (
        <div className="stack">
          {fail && <><Note tone="bad" role="alert">{fail}</Note><Button icon="redo" onClick={make}>{t('Попробовать снова', 'Қайталау')}</Button></>}
          {!link && !fail && <p role="status" className="muted">{t('Готовим код…', 'Код дайындалуда…')}</p>}
          {over && <><Note tone="wait" title={t('Код истёк', 'Кодтың мерзімі өтті')}>{t('Он действует 5 минут, чтобы им не воспользовался кто-то другой.', 'Басқа біреу пайдаланып кетпеуі үшін ол 5 минут жарамды.')}</Note><Button variant="main" icon="redo" onClick={make}>{t('Получить новый код', 'Жаңа код алу')}</Button></>}
          {link && !over && (
            <>
              {was?.linkedAt && <Note title={t('Telegram уже подключён', 'Telegram қосылып тұр')}>{t('С новым кодом бот перейдёт в другой Telegram, а в прежнем отключится.', 'Жаңа кодпен бот басқа Telegram-ға ауысады, бұрынғысында ажыратылады.')}</Note>}
              {!was?.online && <Note tone="wait" title={t('Бот сейчас не на связи', 'Бот қазір байланыста емес')}>{t('Код сработает, только когда бот снова включится.', 'Код бот қайта қосылғанда ғана жұмыс істейді.')}</Note>}
              <div className="row"><b className="sign num tg-code">{link.code}</b><Button icon="copy" onClick={async () => toast(await copyText(link.code) ? t('Код скопирован', 'Код көшірілді') : t('Скопируй код вручную', 'Кодты қолмен көшір'))}>{t('Скопировать', 'Көшіру')}</Button></div>
              <p className="small muted">{t('Это твой личный код, никому его не показывай. Действует ещё', 'Бұл сенің жеке кодың, оны ешкімге көрсетпе. Қалған уақыты:')} <span className="num">{Math.floor(left / 60)}:{String(left % 60).padStart(2, '0')}</span></p>
              <ol className="tg-steps">
                <li>{t('Открой бота', 'Ботты аш:')} <b>@{link.url ? new URL(link.url).pathname.slice(1) : BOT}</b><span className="tg-wide">{t(' кнопкой или камерой телефона по QR', ' батырмамен немесе телефон камерасымен QR арқылы')}</span>.</li>
                <li>{t('Нажми Start. Если бот попросит код, отправь его сообщением.', 'Start батырмасын бас. Бот код сұраса, оны хабарлама етіп жібер.')}</li>
                <li>{t('Подтверди, что профиль твой.', 'Профиль сенікі екенін раста.')}</li>
              </ol>
              {link.url && <Qr text={link.url} label={t('QR-код для подключения Telegram', 'Telegram-ды қосуға арналған QR-код')} />}
              <div className="row">
                <External main href={link.url ?? goUrl(BOT, 'home')}>{t('Открыть Telegram', 'Telegram-ды ашу')}</External>
                {link.webUrl && <a className="btn" href={link.webUrl} target="_blank" rel="noopener noreferrer">Telegram Web</a>}
                <Button variant="quiet" icon="redo" onClick={make}>{t('Новый код', 'Жаңа код')}</Button>
              </div>
              <p className="small muted" role="status">{t('Ждём подтверждения в Telegram.', 'Telegram-дағы растауды күтеміз.')}</p>
            </>
          )}
        </div>
      )}
    </Dialog>
  );
}

function Qr({ text, label }: { text: string; label: string }) {
  const m = useMemo(() => qrMatrix(text), [text]);
  if (!m) return null;
  return <svg className="tg-qr" viewBox={`0 0 ${m.length + 8} ${m.length + 8}`} role="img" aria-label={label} shapeRendering="crispEdges"><rect width="100%" height="100%" fill="#fff" /><path fill="#000" d={qrPath(m)} /></svg>;
}
