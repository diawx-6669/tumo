/* «Твой город»: каждое здание это настоящая запись из кабинета. Уроки, пропуски и замечания сюда не попадают */
import { useEffect, useMemo, useRef, useState, type PointerEvent } from 'react';
import type { Dashboard, Language } from '@shared/contracts';
import { fmtDate, fmtMonth, makeT, plural } from '../../i18n';
import { Canvas, Stage, useCalm } from '../../family/story/engine';
import { emblemOf, LOOKS } from '../../family/story/look';
import { storyOf } from '../../family/story/model';
import { hasWebGL } from '../../three/kit';
import { Button, Icon } from '../../ui';
import { drawFlat } from './flat';
import { BUILD, planOf, type Lot } from './plan';
import { City as Scene } from './scene';
import './city.css';

const full = (date: string, language: Language) => `${fmtDate(date, language)} ${date.slice(0, 4)}`;

export default function City({ dashboard, language, onClose }: { dashboard: Dashboard; language: Language; onClose: () => void }) {
  const t = makeT(language), calm = useCalm();
  const plan = useMemo(() => planOf(dashboard), [dashboard]), { lots } = plan;
  const mark = useMemo(() => emblemOf(storyOf(dashboard)), [dashboard]);
  const canvas = useRef<HTMLCanvasElement>(null), scene = useRef<Scene | null>(null), signs = useRef<(HTMLButtonElement | null)[]>([]), date = useRef<HTMLSpanElement>(null), head = useRef<HTMLElement>(null), from = useRef({ x: 0, y: 0 });
  const [flat, setFlat] = useState(() => !hasWebGL());
  const [done, setDone] = useState(calm || flat);
  const [picked, setPicked] = useState(-1);

  useEffect(() => {
    if (flat || !canvas.current) return;
    let shown = -2, over = calm;
    setDone(calm);
    try {
      scene.current = new Scene(canvas.current, plan, mark, calm, (time, at) => {
        // табличка с датой идёт вместе со стройкой
        let last = -1;
        while (last + 1 < lots.length && lots[last + 1]!.at <= time) last++;
        if (last !== shown && date.current) { shown = last; const lot = lots[last]; date.current.textContent = lot ? `${fmtMonth(lot.date.slice(0, 7), language)} ${lot.date.slice(0, 4)}` : ''; }
        if (over !== time >= BUILD) { over = time >= BUILD; setDone(over); }
        // вывески небоскрёбов не ложатся друг на друга
        const put: { x: number; y: number; w: number }[] = [], box = canvas.current!, top = head.current, title = top?.querySelector('h2'), narrow = box.clientWidth <= 700;
        const under = top ? top.offsetTop + top.offsetHeight : 0, name = title ? top!.offsetTop + title.offsetTop + title.offsetHeight : 0, left = title ? top!.offsetLeft + title.offsetWidth : 0;
        lots.map((_, i) => i).filter((i) => signs.current[i]).map((i) => ({ i, ...at(i) })).sort((a, b) => a.y - b.y).forEach((p) => {
          const el = signs.current[p.i]!, w = el.offsetWidth, edge = narrow ? 8 : p.y - 44 < name ? left + 12 : p.y - 44 < under ? 270 : 8, x = Math.min(box.clientWidth - w / 2 - 8, Math.max(w / 2 + edge, p.x));
          let y = narrow ? Math.max(p.y, under + 50) : Math.max(p.y, 52);
          for (const q of put) if (Math.abs(q.x - x) < (q.w + w) / 2 + 6 && Math.abs(q.y - y) < 46) y = q.y + 46;
          put.push({ x, y, w });
          el.style.transform = `translate(${x - w / 2}px, ${y - 44}px)`;
          el.style.opacity = p.on ? '1' : '0';
          el.style.visibility = p.on ? 'visible' : 'hidden';
        });
      });
      if (import.meta.env.DEV) (window as unknown as { __city?: Scene }).__city = scene.current;
    } catch { setFlat(true); setDone(true); }
    return () => { scene.current?.dispose(); scene.current = null; };
  }, [plan, mark, calm, flat, language, lots]);

  const pick = (i: number) => { setPicked(i); scene.current?.select(i); };
  const next = (by: number) => { scene.current?.finish(); pick(picked < 0 ? (by > 0 ? 0 : lots.length - 1) : (picked + by + lots.length) % lots.length); };
  const up = (e: PointerEvent) => {
    if (Math.hypot(e.clientX - from.current.x, e.clientY - from.current.y) > 8 || !scene.current) return;
    const box = canvas.current!.getBoundingClientRect(); pick(scene.current.hit(e.clientX - box.left, e.clientY - box.top));
  };
  const count = (...kinds: Lot['kind'][]) => lots.filter((l) => kinds.includes(l.kind)).length;
  const houses = count('house'), sites = count('site', 'rising'), towers = count('tower');
  const facts = [
    houses && t(`${houses} ${plural(houses, 'дом', 'дома', 'домов')}`, `${houses} үй`),
    towers && t(`${towers} ${plural(towers, 'небоскрёб', 'небоскрёба', 'небоскрёбов')}`, `${towers} зәулім ғимарат`),
    sites && t(`${sites} ${plural(sites, 'стройка', 'стройки', 'строек')}`, `${sites} құрылыс`),
  ].filter(Boolean).join(', ');
  const say = (l: Lot): string => {
    const day = full(l.date, language);
    switch (l.kind) {
      case 'house': return t(`Работа принята ${day}`, `Жұмыс қабылданды: ${day}`);
      case 'site': return l.waiting ? t(`Стройка: работа на проверке с ${day}`, `Құрылыс: жұмыс тексерілуде, ${day}`) : t('Стройка идёт: работа ещё создаётся', 'Құрылыс жүріп жатыр: жұмыс әлі жасалуда');
      case 'tower': return l.joined ? t(`Участие в воркшопе, ${day}`, `Воркшопқа қатысу, ${day}`) : t(`Воркшоп пройден ${day}`, `Воркшоп аяқталды: ${day}`);
      case 'rising': return t(`Воркшоп идёт с ${day}`, `Воркшоп жүріп жатыр, басталуы: ${day}`);
      case 'ahead': return t(`Впереди: первый урок ${day}`, `Алда: алғашқы сабақ ${day}`);
    }
  };
  const lot = lots[picked], skills = plan.cells.flatMap((c) => c.skill ?? []);
  const name = plan.village ? t('Твоя деревня', 'Сенің ауылың') : t('Твой город', 'Сенің қалаң');

  return (
    <Stage bare title={`${name}, ${plan.name}`} onClose={onClose} className="wow4">
      <div className="wow4__world">
        {flat ? <Canvas calm still={0} draw={(c, w, h) => drawFlat(c, w, h, plan, mark)} className="wow4__canvas" />
          : <canvas ref={canvas} className="wow4__canvas" tabIndex={0} role="img" aria-label={t(`Город на острове: ${facts}. Стрелки влево и вправо вращают, плюс и минус приближают.`, `Аралдағы қала: ${facts}. Солға және оңға көрсеткілері айналдырады, плюс пен минус жақындатады.`)}
              onPointerDown={(e) => { from.current = { x: e.clientX, y: e.clientY }; }} onPointerUp={up}
              onKeyDown={(e) => { const s = scene.current; if (e.key === 'ArrowLeft') s?.turn(-0.2); else if (e.key === 'ArrowRight') s?.turn(0.2); else if (e.key === '+' || e.key === '=') s?.zoom(0.85); else if (e.key === '-') s?.zoom(1.18); }} />}
        {!flat && lots.map((l, i) => (l.kind === 'tower' || l.kind === 'rising' || l.kind === 'ahead') && (
          <button type="button" key={i} ref={(el) => { signs.current[i] = el; }} className={`wow4__sign${l.kind === 'ahead' ? ' is-ahead' : ''}`} style={{ '--look': LOOKS[l.skill.id].color } as React.CSSProperties} aria-pressed={picked === i} onClick={() => pick(i)}>{l.title}</button>
        ))}
      </div>
      <header className="wow4__head" ref={head}>
        <p className="wow4__kind">{name}</p>
        <h2>{plan.name}</h2>
        <p className="wow4__facts">{facts || t('Первый дом появится после первой принятой работы', 'Алғашқы үй бірінші қабылданған жұмыстан кейін пайда болады')}</p>
        <ul>{skills.map((s) => <li key={s.id}><i style={{ background: LOOKS[s.id].color }} />{s[language]}</li>)}</ul>
      </header>
      <Button variant="quiet" icon="cross" className="wow4__close" onClick={onClose}><span className="vh">{t('Закрыть', 'Жабу')}</span></Button>
      {!done && <p className="wow4__date" aria-hidden="true"><span ref={date} /></p>}
      <footer className="wow4__foot">
        {done && lots.length > 0 && <button type="button" className="wow4__step" onClick={() => next(-1)}><Icon name="left" /><span className="vh">{t('Предыдущее здание', 'Алдыңғы ғимарат')}</span></button>}
        {done && <div className="wow4__card" role="status" style={lot && { '--look': LOOKS[lot.skill.id].color } as React.CSSProperties}>
          {lot ? <><small><svg viewBox="0 0 24 24" aria-hidden="true"><path d={LOOKS[lot.skill.id].icon} /></svg>{lot.skill[language]}</small><b>{lot.title}</b><span>{say(lot)}</span></>
            : flat ? <span>{t('3D здесь не работает, поэтому это картинка. Стрелки листают здания.', 'Мұнда 3D жұмыс істемейді, сондықтан бұл сурет. Көрсеткілер ғимараттарды ақтарады.')}</span>
              : <span>{t('Каждое здание это твоя работа или воркшоп. Нажми на любое.', 'Әр ғимарат — сенің жұмысың немесе воркшобың. Кез келгенін бас.')}</span>}
        </div>}
        {done && lots.length > 0 && <button type="button" className="wow4__step" onClick={() => next(1)}><Icon name="right" /><span className="vh">{t('Следующее здание', 'Келесі ғимарат')}</span></button>}
        {!flat && !calm && <button type="button" className="wow4__again" onClick={() => { if (done) { setPicked(-1); scene.current?.replay(); } else scene.current?.finish(); }}>{done ? <><Icon name="redo" />{t('Построить заново', 'Қайта салу')}</> : t('Сразу вечер', 'Бірден кешке')}</button>}
      </footer>
    </Stage>
  );
}

