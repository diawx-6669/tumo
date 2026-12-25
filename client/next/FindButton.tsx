/* Кнопка поиска: на компьютере в боковом меню, на телефоне плавает над нижним меню */
import { useT } from '../i18n';
import { openTool } from './open';

export function FindButton() {
  const t = useT();
  return <button type="button" className="next-find" aria-keyshortcuts="Control+K Meta+K" onClick={() => openTool('search')}><SearchIcon /><span>{t('Поиск', 'Іздеу')}</span><kbd aria-hidden="true">Ctrl K</kbd></button>;
}
const SearchIcon = () => <svg className="icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" aria-hidden="true"><circle cx="10.5" cy="10.5" r="6.5" /><path d="m15.5 15.5 5 5" /></svg>;
