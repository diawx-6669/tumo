import { useEffect, useId, useRef, useState } from 'react';
import type { Language } from '@shared/contracts';
import { fmtMoment, makeT } from '../i18n';
import { Button, Chip, Icon, Note, Switch } from '../ui';
import './whatsapp.css';

type Sub = { lang: Language; day: number; hour: number; until: number };
type Reply = {
  mode: 'demo' | 'live';
  subscription: Sub | null;
  chatNumber?: string;
  link?: string;
  deadline?: number;
  message?: string;
};
type Props = { childRef: string; language: Language; expires: string };
const days = {
  ru: ['Воскресенье', 'Понедельник', 'Вторник', 'Среда', 'Четверг', 'Пятница', 'Суббота'],
  kk: ['Жексенбі', 'Дүйсенбі', 'Сейсенбі', 'Сәрсенбі', 'Бейсенбі', 'Жұма', 'Сенбі'],
};
const at = (hour: number) => String(hour).padStart(2, '0') + ':00';
function nextRun(day: number, hour: number) {
  const local = new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Asia/Almaty',
    weekday: 'short',
    hour: 'numeric',
    minute: 'numeric',
    hourCycle: 'h23',
  });
  const d = Object.fromEntries(local.formatToParts(new Date()).map((p) => [p.type, p.value]));
  const weekday = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].indexOf(d.weekday);
  if (day === weekday && hour === Number(d.hour)) return Date.now();
  const delta = ((day - weekday + 7) % 7) * 1440 + (hour - Number(d.hour)) * 60 - Number(d.minute);
  return Date.now() + (delta < 0 ? delta + 10080 : delta) * 60000;
}

export function WhatsApp({ childRef, language, expires }: Props) {
  const t = makeT(language),
    id = useId();
  const [status, setStatus] = useState<Reply | null>(null);
  const [hidden, setHidden] = useState(false),
    [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false),
    [failed, setFailed] = useState(false);
  const [day, setDay] = useState(0),
    [hour, setHour] = useState(18),
    [consent, setConsent] = useState(false);
  const [invite, setInvite] = useState<{ link: string; deadline: number } | null>(null);
  const [answer, setAnswer] = useState(''),
    [expired, setExpired] = useState(false);
  const seq = useRef(0);
  const path = '/api/parent/whatsapp/' + encodeURIComponent(childRef);
  const sub = status?.subscription,
    demo = status?.mode === 'demo';
  const m = sub?.lang ?? language;
  const chat = makeT(m);
  const tooLate = nextRun(day, hour) >= Date.parse(expires);
  useEffect(() => {
    let active = true;
    const refresh = async () => {
      const n = seq.current;
      if (document.visibilityState === 'hidden') return;
      try {
        const res = await fetch(path, { cache: 'no-store', credentials: 'same-origin' });
        if (!active || n !== seq.current) return;
        if (res.status === 403 || res.status === 404) return setHidden(true);
        if (!res.ok) throw Error();
        const value: Reply = await res.json();
        if (!active || n !== seq.current) return;
        setStatus(value);
        setFailed(false);
        if (!value.subscription) setAnswer('');
        if (value.subscription) {
          setInvite(null);
          setExpired(false);
        }
      } catch {
        if (active && n === seq.current) setFailed(true);
      }
    };
    void refresh();
    const interval = invite
      ? window.setInterval(() => {
          if (invite.deadline <= Date.now()) {
            setInvite(null);
            setExpired(true);
          } else void refresh();
        }, 3000)
      : undefined;
    window.addEventListener('focus', refresh);
    document.addEventListener('visibilitychange', refresh);
    return () => {
      active = false;
      window.clearInterval(interval);
      window.removeEventListener('focus', refresh);
      document.removeEventListener('visibilitychange', refresh);
    };
  }, [path, invite, open]);

  async function act(action: 'start' | 'preview' | 'stop', command?: string) {
    if (busy) return;
    seq.current++;
    setBusy(true);
    setFailed(false);
    try {
      const res = await fetch(path, {
        method: 'POST',
        credentials: 'same-origin',
        headers: { 'content-type': 'application/json', 'X-Qadam-Action': 'whatsapp' },
        body: JSON.stringify({ action, command, consent: demo || consent, day, hour, lang: language }),
      });
      if (res.status === 403 || res.status === 404) return setHidden(true);
      if (!res.ok) throw Error();
      const value: Reply = await res.json();
      seq.current++;
      setStatus(value);
      setExpired(false);
      setInvite(value.link && value.deadline ? { link: value.link, deadline: value.deadline } : null);
      setAnswer(value.message ?? (action === 'stop' ? t('Напоминание отключено.', 'Еске салу өшірілді.') : ''));
      setConsent(false);
    } catch {
      setFailed(true);
    } finally {
      setBusy(false);
    }
  }
  if (hidden) return null;
  if (!status)
    return failed ? (
      <Note tone="wait">{t('WhatsApp временно недоступен.', 'WhatsApp уақытша қолжетімсіз.')}</Note>
    ) : null;
  const draft = demo
    ? t('Здравствуйте! Хочу узнать, как пользоваться семейным кабинетом TUMO Qadam.',
        'Сәлеметсіз бе! TUMO Qadam отбасы кабинетін қалай қолдануға болады?')
    : chat('Сводка', 'Қорытынды');
  const directChat = status.chatNumber && /^[1-9]\d{6,14}$/.test(status.chatNumber)
    ? 'https://wa.me/' + status.chatNumber + '?text=' + encodeURIComponent(draft)
    : null;
  const label = demo ? t('Демо', 'Демо') : sub ? t('Подключено', 'Қосылды') : t('Настроить', 'Баптау');
  return (
    <section className="qwa no-print">
      <button
        type="button"
        className="qwa-head"
        aria-controls={id}
        aria-expanded={open}
        onClick={() => setOpen(!open)}
      >
        <span className="qwa-mark">
          <Icon name="chat" />
        </span>
        <span>
          <b>WhatsApp</b>
          <span className="small muted">
            {sub
              ? days[language][sub.day] + ' · ' + at(sub.hour) + ' · ' + t('Астана', 'Астана')
              : t('Напоминание о сводке раз в неделю', 'Аптасына бір рет қорытындыны еске салу')}
          </span>
        </span>
        <Chip tone={sub ? 'ok' : 'none'}>{label}</Chip>
        <Icon name="down" className="qwa-caret" />
      </button>
      <div hidden={!open} id={id}>
        <div className="qwa-panel">
          <div className="stack stack--s">
            {directChat && (demo || sub) && !invite && (
              <>
                <a className="btn btn--main" target="_blank" rel="noopener noreferrer" href={directChat}>
                  <Icon name="chat" />
                  {t('Открыть WhatsApp', 'WhatsApp ашу')}
                </a>
                <p className="small muted">
                  {demo
                    ? t('Откроется чат с командой Qadam. Проверьте текст и отправьте его сами.',
                        'Qadam командасымен чат ашылады. Мәтінді тексеріп, өзіңіз жіберіңіз.')
                    : t('Отправьте команду, чтобы получить ссылку на кабинет.',
                        'Кабинет сілтемесін алу үшін пәрменді жіберіңіз.')}
                </p>
              </>
            )}
            {demo && (
              <Note tone="none" title={t('Пробный режим', 'Сынақ режимі')}>
                {t(
                  'Попробуйте команды на сайте без отправки в WhatsApp.',
                  'Пәрмендерді WhatsApp-қа жібермей, сайтта сынап көріңіз.',
                )}
              </Note>
            )}
            {!sub && !invite && (
              <>
                <div className="qwa-fields">
                  <label>
                    {t('День недели', 'Апта күні')}
                    <select value={day} onChange={(e) => setDay(Number(e.target.value))}>
                      {days[language].map((name, i) => (
                        <option value={i} key={i}>
                          {name}
                        </option>
                      ))}
                    </select>
                  </label>
                  <label>
                    {t('Время Астаны', 'Астана уақыты')}
                    <select value={hour} onChange={(e) => setHour(Number(e.target.value))}>
                      {[9, 18, 20].map((h) => (
                        <option value={h} key={h}>
                          {at(h)}
                        </option>
                      ))}
                    </select>
                  </label>
                </div>
                {!demo && tooLate && (
                  <p className="small muted">
                    {t(
                      'Срок ссылки истечёт до выбранного времени. Выберите более ранний день или попросите продлить доступ.',
                      'Сілтеменің мерзімі таңдалған уақытқа дейін аяқталады. Ертерек күнді таңдаңыз немесе мерзімін ұзартуды сұраңыз.',
                    )}
                  </p>
                )}
                {!demo && (
                  <Switch
                    checked={consent}
                    onChange={setConsent}
                    label={t(
                      'Согласен получать напоминания Qadam в WhatsApp раз в неделю',
                      'WhatsApp-та Qadam еске салуларын апта сайын алуға келісемін',
                    )}
                    hint={t(
                      'Для доставки сохраним защищённый идентификатор WhatsApp. Отмена в любой момент командой «Стоп».',
                      'Жеткізу үшін қорғалған WhatsApp идентификаторын сақтаймыз. «Тоқта» пәрменімен кез келген уақытта өшіре аласыз.',
                    )}
                  />
                )}
                <Button
                  variant={demo && directChat ? 'plain' : 'main'}
                  icon="chat"
                  busy={busy}
                  disabled={!demo && (!consent || tooLate)}
                  onClick={() => act('start')}
                >
                  {demo ? t('Запустить демо', 'Демоны бастау') : t('Подключить WhatsApp', 'WhatsApp қосу')}
                </Button>
              </>
            )}
            {expired && (
              <p role="status">{t('Срок кода истёк. Начните ещё раз.', 'Кодтың мерзімі өтті. Қайталап көріңіз.')}</p>
            )}
            {invite && (
              <>
                <b>{t('Остался один шаг', 'Бір қадам қалды')}</b>
                <p>
                  {t(
                    'Отправьте готовое сообщение в WhatsApp в течение 5 минут. Не пересылайте ссылку другим людям.',
                    'Дайын хабарламаны 5 минут ішінде WhatsApp арқылы жіберіңіз. Сілтемені ешкімге жібермеңіз.',
                  )}
                </p>
                <a className="btn btn--main" target="_blank" rel="noreferrer noopener" href={invite.link}>
                  {t('Открыть WhatsApp', 'WhatsApp ашу')}
                </a>
                <Button busy={busy} onClick={() => act('stop')}>
                  {t('Отменить', 'Бас тарту')}
                </Button>
              </>
            )}
            {sub && (
              <>
                <b>{demo ? t('Демо включено', 'Демо қосылды') : t('Напоминания включены', 'Еске салу қосылды')}</b>
                <p>
                  {days[language][sub.day]} · {at(sub.hour)} · {sub.lang === 'ru' ? 'Русский' : 'Қазақша'}
                </p>
                <p className="small muted">
                  {t('До', 'Қолжетімділік мерзімі ·')} {fmtMoment(new Date(sub.until).toISOString(), language)}.{' '}
                  {t('После отзыва ссылки напоминания прекратятся.', 'Сілтеме жабылғанда еске салулар тоқтайды.')}
                </p>
                <Button busy={busy} onClick={() => act('stop')}>
                  {demo ? t('Выключить демо', 'Демоны өшіру') : t('Отключить напоминание', 'Еске салуды өшіру')}
                </Button>
              </>
            )}
            {failed && (
              <Note tone="wait" role="alert">
                {t(
                  'Не удалось обновить настройки. Повторите позже.',
                  'Баптаулар сақталмады. Кейін қайталап көріңіз.',
                )}
              </Note>
            )}
          </div>
          <div className="qwa-chat stack stack--s">
            <b>{t('Пример сообщения', 'Хабарлама үлгісі')}</b>
            <div className="qwa-bubble" lang={m} aria-live="polite">
              <b className="sign">TUMO Qadam</b>
              <p>
                {answer ||
                  chat(
                    'Пора посмотреть сводку за неделю. Для просмотра откройте семейный кабинет Qadam.',
                    'Апталық қорытындыны көретін уақыт келді. Qadam отбасы кабинетін ашыңыз.',
                  )}
              </p>
            </div>
            {demo && sub && (
              <div className="qwa-commands">
                {(
                  [
                    ['question', chat('Вопрос недели', 'Апта сұрағы')],
                    ['weekly', chat('Напоминание', 'Еске салу')],
                    ['summary', chat('Сводка', 'Қорытынды')],
                    ['switch', chat('Сменить ребёнка', 'Баланы ауыстыру')],
                    ['stop', chat('Стоп', 'Тоқта')],
                  ] as const
                ).map(([key, title]) => (
                  <Button key={key} icon={key === 'question' ? 'chat' : undefined} busy={busy} onClick={() => act('preview', key)}>
                    {title}
                  </Button>
                ))}
              </div>
            )}
            {demo && sub && (
              <Button
                icon="down"
                onClick={() => document.querySelector('.fam-view')?.scrollIntoView({ block: 'start' })}
              >
                {t('К сводке на сайте', 'Сайттағы қорытындыға өту')}
              </Button>
            )}
            <p className="small muted">
              {t(
                'Имя и учебные данные видны только в кабинете. На новом устройстве понадобится ссылка от ребёнка.',
                'Баланың аты мен оқу деректері тек кабинетте көрсетіледі. Жаңа құрылғыда балаңыз жіберген сілтеме қажет.',
              )}
            </p>
          </div>
        </div>
      </div>
    </section>
  );
}
