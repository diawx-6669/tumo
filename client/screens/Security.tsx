/* Центр безопасности: только то, что сервер знает на самом деле, без выдуманных баллов */
import { useEffect, useState, type FormEvent } from 'react';
import type { ProtectReport, SecurityEventType, SecurityInfo } from '@shared/contracts';
import { api, ApiFail } from '../api';
import { useApp } from '../context';
import { errorText, fmtMoment } from '../i18n';
import { refresh } from '../telegram/state';
import { Button, Dialog, Icon, Note, toast, type IconName } from '../ui';

const EVENT: Record<SecurityEventType, [string, string]> = {
  login: ['Вход в кабинет', 'Кабинетке кіру'], 'new-device': ['Вход с нового устройства', 'Жаңа құрылғыдан кіру'],
  'login-blocked': ['Пять неверных паролей подряд, вход был на паузе', 'Қатарынан бес қате құпиясөз, кіру тоқтатылды'],
  password: ['Пароль изменён', 'Құпиясөз өзгерді'], 'session-closed': ['Вход на другом устройстве завершён', 'Басқа құрылғыдағы кіру аяқталды'],
  protected: ['Включена экстренная защита', 'Шұғыл қорғау қосылды'], 'share-created': ['Создан доступ', 'Рұқсат берілді'], 'share-opened': ['Ссылку открыли', 'Сілтеме ашылды'],
  'share-rotated': ['Ссылка заменена новой', 'Сілтеме жаңартылды'], 'share-revoked': ['Доступ закрыт', 'Рұқсат жабылды'], 'share-locked': ['Код ввели неверно 5 раз, ссылка закрыта', 'Код 5 рет қате енгізілді, сілтеме жабылды'],
};

export function Security() {
  const { t, lang, go, me, reload } = useApp();
  const [info, setInfo] = useState<SecurityInfo | null>(null);
  const [lost, setLost] = useState(false);
  const [all, setAll] = useState(false);
  const [ask, setAsk] = useState<'' | 'protect' | 'shares'>('');
  const load = () => api.security.get().then((x) => { setInfo(x); setLost(false); }, () => setLost(true));
  useEffect(() => {
    // события показаны: точка в меню гаснет, а в списке новые ещё подсвечены
    void load().then(() => { if (me.alerts) return api.security.seen().then(reload); }).catch(() => {});
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  if (!info) return <section className="open stack"><h2>{t('Центр безопасности', 'Қауіпсіздік орталығы')}</h2>{lost ? <Note tone="bad" role="alert">{t('Не удалось загрузить.', 'Жүктелмеді.')} <Button onClick={() => void load()}>{t('Повторить', 'Қайталау')}</Button></Note> : <p role="status" className="muted">{t('Загружаем…', 'Жүктелуде…')}</p>}</section>;

  const act = (job: Promise<unknown>, done: string) => job.then(load).then(() => toast(done), (x) => toast(errorText(x as ApiFail, lang)));
  const others = info.sessions.filter((s) => !s.current);
  const facts: [boolean, IconName, string, string][] = [
    [info.passwordChangedAt !== null, 'key', info.passwordChangedAt ? t(`Пароль твой, изменён ${fmtMoment(info.passwordChangedAt, lang)}`, `Құпиясөз өзіңдікі, өзгерген уақыты: ${fmtMoment(info.passwordChangedAt, lang)}`) : t('Действует пароль, который выдал TUMO', 'TUMO берген құпиясөз қолданылуда'),
      info.passwordChangedAt ? '' : t('Его знаешь не только ты. Придумай свой.', 'Оны тек сен ғана білмейсің. Өзіңдікін ойлап тап.')],
    [others.length === 0, 'phone', others.length ? t(`Открыто на других устройствах: ${others.length}`, `Басқа құрылғыларда ашық: ${others.length}`) : t('Вход открыт только здесь', 'Кабинет тек осында ашық'),
      others.length ? t('Не узнаёшь устройство? Заверши вход ниже.', 'Құрылғыны танымайсың ба? Төменде кіруді аяқта.') : ''],
    [info.shares.withoutPin === 0, 'family', info.shares.active ? t(`Родительских ссылок открыто: ${info.shares.active}`, `Ата-анаға ашық сілтеме: ${info.shares.active}`) : t('Родительских ссылок нет', 'Ата-анаға сілтеме жоқ'),
      info.shares.withoutPin ? t(`Без кода: ${info.shares.withoutPin}. Такую ссылку откроет любой, кому её перешлют.`, `Кодсыз: ${info.shares.withoutPin}. Мұндай сілтемені кімге жіберсе, сол ашады.`) : ''],
    ...(info.telegramLinked ? [[true, 'send', t('Telegram подключён', 'Telegram қосылған'), t('Отключить можно в блоке «Telegram-ассистент» ниже.', 'Төмендегі «Telegram-көмекші» блогында ажыратуға болады.')] as [boolean, IconName, string, string]] : []),
  ];
  const events = all ? info.events : info.events.slice(0, 5);
  return (
    <section className="open stack">
      <div>
        <h2>{t('Центр безопасности', 'Қауіпсіздік орталығы')}</h2>
        {info.previousLogin && <p className="muted">{t(`Прошлый вход: ${fmtMoment(info.previousLogin.at, lang)}, ${info.previousLogin.device}`, `Алдыңғы кіру: ${fmtMoment(info.previousLogin.at, lang)}, ${info.previousLogin.device}`)}</p>}
      </div>
      <ul className="guardlist">{facts.map(([ok, icon, title, hint]) => (
        <li key={icon}><Icon name={ok ? 'check' : icon} className={ok ? 'is-ok' : 'is-wait'} /><span><b>{title}</b>{hint && <span className="muted">{hint}</span>}
          {icon === 'family' && <span className="row"><Button onClick={() => go('family')}>{t('Открыть «Семью»', '«Отбасын» ашу')}</Button>{info.shares.active > 0 && <Button onClick={() => setAsk('shares')}>{t('Закрыть все ссылки', 'Барлық сілтемені жабу')}</Button>}</span>}</span></li>
      ))}</ul>

      <div className="stack stack--s">
        <h3>{t('Где выполнен вход', 'Қай жерден кірілген')}</h3>
        <ul className="stack stack--s">{info.sessions.map((s) => (
          <li key={s.ref} className="person"><span className="ava"><Icon name="phone" /></span><span><b>{s.device}</b><span className="muted small">{s.current ? t('Это устройство', 'Осы құрылғы') : t(`Был здесь ${fmtMoment(s.lastSeenAt, lang)}`, `Соңғы кіру: ${fmtMoment(s.lastSeenAt, lang)}`)}</span></span>
            {!s.current && <Button variant="quiet" onClick={() => act(api.closeSession(s.ref), t('Вход завершён', 'Кіру аяқталды'))}>{t('Завершить', 'Аяқтау')}<span className="vh"> {s.device}</span></Button>}</li>
        ))}</ul>
        {others.length > 0 && <Button icon="logout" onClick={() => act(api.closeOtherSessions(), t('На других устройствах выполнен выход', 'Басқа құрылғылардан шықты'))}>{t('Выйти на других устройствах', 'Басқа құрылғылардан шығу')}</Button>}
      </div>

      <div className="card card--core on-ink stack stack--s">
        <h3>{t('Кто-то вошёл вместо тебя?', 'Сенің орныңа біреу кірді ме?')}</h3>
        <p>{t('Одна кнопка закроет чужие входы, все родительские ссылки и Telegram.', 'Бір батырма бөтен кірулер мен ата-анаға берілген барлық сілтемені және Telegram-ды жабады.')}</p>
        <Button variant="lime" icon="shield" onClick={() => setAsk('protect')}>{t('Защитить аккаунт', 'Аккаунтты қорғау')}</Button>
      </div>

      <Password onDone={load} />

      <div className="stack stack--s">
        <h3>{t('Журнал безопасности', 'Қауіпсіздік журналы')}</h3>
        {events.length === 0 ? <p className="muted">{t('Событий пока нет.', 'Әзірге оқиға жоқ.')}</p> : (
          <ul className="seclog">{events.map((e, i) => <li key={`${e.at}${i}`} className={e.fresh ? 'is-fresh' : ''}><b>{t(...EVENT[e.type])}{e.label && `: ${e.label}`}{e.fresh && <span className="vh"> {t('новое', 'жаңа')}</span>}</b><span className="muted small">{fmtMoment(e.at, lang)}{e.device && `, ${e.device}`}</span></li>)}</ul>
        )}
        {info.events.length > 5 && <Button onClick={() => setAll(!all)} aria-expanded={all}>{all ? t('Свернуть', 'Жию') : t(`Показать все: ${info.events.length}`, `Барлығын көрсету: ${info.events.length}`)}</Button>}
      </div>
      {ask === 'protect' && <Protect onClose={() => setAsk('')} onDone={load} />}
      {ask === 'shares' && (
        <Dialog title={t('Закрыть все родительские ссылки?', 'Ата-анаға берілген барлық сілтемені жабу керек пе?')} onClose={() => setAsk('')}>
          <div className="stack">
            <p>{t('Открытые страницы родителей погаснут. Вернуть старые ссылки нельзя, только создать новые.', 'Ата-аналардағы ашық беттер жабылады. Ескі сілтемені қайтару мүмкін емес, тек жаңасын жасауға болады.')}</p>
            <Button variant="main" onClick={() => { setAsk(''); void act(api.shares.revokeAll(), t('Все ссылки закрыты', 'Барлық сілтеме жабылды')); }}>{t('Закрыть все ссылки', 'Барлық сілтемені жабу')}</Button>
          </div>
        </Dialog>
      )}
    </section>
  );
}

function Protect({ onClose, onDone }: { onClose: () => void; onDone: () => Promise<unknown> }) {
  const { t, lang } = useApp();
  const [fail, setFail] = useState('');
  const [busy, setBusy] = useState(false);
  const [report, setReport] = useState<ProtectReport | null>(null);
  const submit = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const password = String(new FormData(e.currentTarget).get('password'));
    setBusy(true); setFail('');
    try { setReport(await api.security.protect(password)); await onDone(); void refresh().catch(() => {}); } catch (x) { setFail(errorText(x as ApiFail, lang)); } finally { setBusy(false); }
  };
  return (
    <Dialog title={t('Защитить аккаунт', 'Аккаунтты қорғау')} onClose={onClose}>
      {report ? (
        <div className="stack" role="status">
          <Note tone="ok" title={t('Готово', 'Дайын')}>{t(`Завершено входов: ${report.sessions}. Закрыто родительских ссылок: ${report.shares}.`, `Аяқталған кіру: ${report.sessions}. Жабылған сілтеме: ${report.shares}.`)}{report.telegram && ` ${t('Telegram отключён.', 'Telegram ажыратылды.')}`}</Note>
          <p>{t('Теперь смени пароль: старый мог узнать кто-то ещё. Учебные данные не изменились.', 'Енді құпиясөзді ауыстыр: ескісін біреу білуі мүмкін. Оқу деректері өзгерген жоқ.')}</p>
          <Button variant="main" icon="key" onClick={() => { onClose(); setTimeout(() => document.getElementById('password-current')?.focus()); }}>{t('Сменить пароль', 'Құпиясөзді өзгерту')}</Button>
        </div>
      ) : (
        <form className="stack" onSubmit={submit}>
          <p>{t('Что произойдёт сразу:', 'Бірден не болады:')}</p>
          <ul className="stack stack--s">
            <li><b>{t('Выйдем на всех других устройствах.', 'Басқа барлық құрылғыдан шығамыз.')}</b></li>
            <li><b>{t('Закроем все родительские ссылки.', 'Ата-анаға берілген барлық сілтемені жабамыз.')}</b> {t('Родителям понадобится новая.', 'Ата-анаға жаңасы керек болады.')}</li>
            <li><b>{t('Отключим Telegram, если он подключён.', 'Telegram қосулы болса, ажыратамыз.')}</b></li>
            <li>{t('Оценки, посещаемость и друзья останутся как есть.', 'Бағалар, қатысу және достар сол күйінде қалады.')}</li>
          </ul>
          <label className="field"><span>{t('Подтверди своим паролем', 'Құпиясөзіңмен раста')}</span><input className="input" name="password" type="password" autoComplete="current-password" required /></label>
          {fail && <Note tone="bad" role="alert">{fail}</Note>}
          <Button type="submit" variant="main" icon="shield" busy={busy}>{t('Защитить', 'Қорғау')}</Button>
        </form>
      )}
    </Dialog>
  );
}

function Password({ onDone }: { onDone: () => Promise<unknown> }) {
  const { t, lang } = useApp();
  const [fail, setFail] = useState('');
  const [busy, setBusy] = useState(false);
  const change = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const form = e.currentTarget, f = new FormData(form);
    setFail('');
    if (f.get('next') !== f.get('again')) { setFail(t('Новые пароли не совпадают.', 'Жаңа құпиясөздер сәйкес емес.')); return; }
    setBusy(true);
    try {
      await api.changePassword(String(f.get('current')), String(f.get('next')));
      form.reset();
      await onDone();
      toast(t('Пароль изменён, на других устройствах выполнен выход', 'Құпиясөз өзгерді, басқа құрылғылардан шықты'));
    } catch (x) { setFail(errorText(x as ApiFail, lang)); } finally { setBusy(false); }
  };
  return (
    <form className="stack stack--s" onSubmit={change}>
      <h3>{t('Сменить пароль', 'Құпиясөзді өзгерту')}</h3>
      <p className="small muted">{t('Если пароль узнал кто-то ещё, смени его: чужие входы закроются сразу.', 'Құпиясөзді біреу біліп қойса, ауыстыр: бөтен кірулер бірден жабылады.')}</p>
      <label className="field"><span>{t('Текущий пароль', 'Қазіргі құпиясөз')}</span><input id="password-current" className="input" name="current" type="password" autoComplete="current-password" required /></label>
      <label className="field"><span>{t('Новый пароль, от 8 символов', 'Жаңа құпиясөз, кемінде 8 таңба')}</span><input className="input" name="next" type="password" autoComplete="new-password" minLength={8} required /></label>
      <label className="field"><span>{t('Новый пароль ещё раз', 'Жаңа құпиясөзді қайтала')}</span><input className="input" name="again" type="password" autoComplete="new-password" minLength={8} required /></label>
      {fail && <Note tone="bad" role="alert">{fail}</Note>}
      <Button type="submit" variant="main" icon="key" busy={busy}>{t('Сменить пароль', 'Құпиясөзді өзгерту')}</Button>
    </form>
  );
}
