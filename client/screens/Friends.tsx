import { useState } from 'react';
import type { FriendRequest } from '@shared/contracts';
import { api, ApiFail } from '../api';
import { useApp } from '../context';
import { errorText, fmtDate, fmtPair } from '../i18n';
import { Button, Icon, Note, Switch, toast } from '../ui';

export function Friends() {
  const { me, t, lang, reload } = useApp();
  const { friends, requests } = me.dashboard;
  const [busy, setBusy] = useState(false);
  const run = async (job: Promise<unknown>, done: string) => {
    setBusy(true);
    try { await job; await reload(); toast(done); } catch (e) { toast(errorText(e as ApiFail, lang)); } finally { setBusy(false); }
  };
  const incoming = requests.filter((r) => r.direction === 'incoming' && !r.hidden), outgoing = requests.filter((r) => r.direction === 'outgoing' && !r.hidden), hidden = requests.filter((r) => r.hidden);
  const Request = ({ r }: { r: FriendRequest }) => (
    <li className="person"><span className="ava" aria-hidden="true">{r.firstName[0]}{r.lastName[0]}</span><span><b>{r.firstName} {r.lastName}</b><span className="muted small">{fmtDate(r.since, lang)}</span></span>
      <Button variant="quiet" disabled={busy} onClick={() => run(api.hideRequest(r.ref, !r.hidden), r.hidden ? t('Заявка снова видна', 'Өтініш қайта көрінеді') : t('Заявка скрыта', 'Өтініш жасырылды'))}>{r.hidden ? t('Вернуть', 'Қайтару') : t('Скрыть', 'Жасыру')}</Button></li>
  );
  const met = friends.filter((f) => f.meet).length;
  return (
    <div className="stack">
      <h1>{t('Друзья', 'Достар')}</h1>
      <div className="two">
        <section className="flood stack pals">
          <div className="pals__head"><b className="sign num">{friends.length}</b><h2>{t('Приняли друг друга', 'Өзара достар')}</h2></div>
          {friends.length ? (
            <ul className="stack stack--s">{friends.map((f) => (
              <li key={f.ref} className="person"><span className="ava" aria-hidden="true">{f.firstName[0]}{f.lastName[0]}</span>
                <span><b>{f.firstName} {f.lastName}</b><span className="muted small">{t('Дружите с', 'Дос болған күн:')} {fmtDate(f.since, lang)}</span>{f.meet && <span className="small ok-text"><Icon name="clock" />{t('Та же пара', 'Уақыты бірдей')}: {fmtPair(f.meet, lang)}</span>}</span></li>
            ))}</ul>
          ) : <Note icon="users" title={t('Принятых друзей пока нет', 'Әзірге қабылданған дос жоқ')}>{requests.length ? t('Заявки ещё ждут ответа, они в соседнем блоке.', 'Өтініштер жауап күтуде, олар көрші бөлімде.') : t('Познакомиться проще всего на занятии своей пары.', 'Өз сабағыңда танысқан оңай.')}</Note>}
        </section>
        <div className="stack">
          <section className="open stack">
            <h2>{t('Заявки', 'Өтініштер')}</h2>
            <h3>{t('Тебе', 'Саған')} <span className="num muted">{incoming.length}</span></h3>
            {incoming.length ? <ul className="stack stack--s">{incoming.map((r) => <Request key={r.ref} r={r} />)}</ul> : <p className="muted small">{t('Входящих нет.', 'Келген өтініш жоқ.')}</p>}
            <h3>{t('От тебя', 'Сенен')} <span className="num muted">{outgoing.length}</span></h3>
            {outgoing.length ? <ul className="stack stack--s">{outgoing.map((r) => <Request key={r.ref} r={r} />)}</ul> : <p className="muted small">{t('Исходящих нет.', 'Жіберілген өтініш жоқ.')}</p>}
            {hidden.length > 0 && <><h3>{t('Скрытые', 'Жасырылған')} <span className="num muted">{hidden.length}</span></h3><ul className="stack stack--s">{hidden.map((r) => <Request key={r.ref} r={r} />)}</ul></>}
            <p className="small muted">{t('Заявка ещё не дружба и в счёт друзей не входит. Незнакомого можно скрыть, он об этом не узнает.', 'Өтініш әлі достық емес және достар санына кірмейді. Бейтаныс адамды жасыруға болады, ол мұны білмейді.')}</p>
          </section>
          <section className="open stack stack--s">
            <h2>{t('Кто тебя видит', 'Сені кім көреді')}</h2>
            <p>{t('Только принятые друзья: имя и дату дружбы. Поиска учеников здесь нет, остальные тебя не найдут.', 'Тек қабылданған достар: атың мен достық күнін. Мұнда оқушыларды іздеу жоқ, басқалар сені таба алмайды.')}</p>
            <p className="small muted">{t('Пропуски, проценты и замечания друзья не видят никогда.', 'Қалдырған сабақты, пайыз бен ескертулерді достарың ешқашан көрмейді.')}</p>
          </section>
          <section className="open">
            <h2>{t('Когда пересечёмся', 'Қашан кездесеміз')}</h2>
            <Switch label={t('Показывать друзьям мою пару', 'Сабақ уақытымды достарыма көрсету')} hint={t('Совпадение увидите оба и только если включили оба. Кабинет, пропуски и статус не видны никому.', 'Екеуің де қоссаңдар ғана сәйкестікті екеуің көресіңдер. Кабинет, қалдырған сабақ және мәртебе ешкімге көрінбейді.')} checked={me.privacy.showPairToFriends} disabled={busy} onChange={(v) => run(api.setPrivacy(v), v ? t('Включено', 'Қосылды') : t('Выключено, совпадения скрыты', 'Өшірілді, сәйкестіктер жасырылды'))} />
            {me.privacy.showPairToFriends && <p className="small">{met ? t(`Совпадений: ${met}.`, `Сәйкестік: ${met}.`) : t('Совпадений пока нет: друг ещё не включил показ или ходит в другое время.', 'Әзірге сәйкестік жоқ: дос көрсетуді қоспаған немесе басқа уақытта келеді.')}</p>}
            <p className="small muted">{t('Кто сейчас в центре, мы не показываем: журнал заканчивается 21 декабря.', 'Қазір орталықта кім бар екенін көрсетпейміз: журнал 21 желтоқсанда аяқталады.')}</p>
          </section>
        </div>
      </div>
    </div>
  );
}
