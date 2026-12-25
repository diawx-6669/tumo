/* Что модуль добавляет на экраны «Сегодня», «Путь» и «Профиль» */
import { useApp } from '../context';
import { Button, Icon } from '../ui';
import { TOOLS } from './find';
import { GoalCard } from './Goal';
import { openTool, type Tool } from './open';
import './next.css';

function ToolMenu({ title, tools }: { title: string; tools: Tool[] }) {
  const { me, t } = useApp();
  const list = tools.flatMap((k) => TOOLS.filter((x) => x[0] === k && x[5](me.dashboard)));
  if (!list.length) return null;
  return (
    <section className="card stack next-tools">
      <h2>{title}</h2>
      <ul>{list.map(([tool, icon, ru, kk]) => <li key={tool}><button type="button" onClick={() => openTool(tool)}><Icon name={icon} /><span>{t(ru, kk)}</span></button></li>)}</ul>
    </section>
  );
}
/** Не больше двух блоков: цель и инструменты */
export const NextToday = () => {
  const { t } = useApp();
  return (
    <>
      <GoalCard />
      <ToolMenu title={t('Под рукой', 'Қол астында')} tools={[
        'go',
        'check',
        'coach',
        'timer',
      ]} />
    </>
  );
};
export const NextPath = () => {
  const { t } = useApp();
  return <ToolMenu title={t('Разобраться', 'Талдап көру')} tools={['book'
    , 'compare'
    , 'check']} />;
};
export const NextProfile = () => {
  const { t } = useApp();
  return <div><Button icon="eye" onClick={() => openTool('tour')}>{t('Экскурсия за 90 секунд', '90 секундтық экскурсия')}</Button></div>;
};
