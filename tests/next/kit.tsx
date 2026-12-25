import type { ReactNode } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { AppContext, type AppState } from '../../client/context';
import { LangContext, makeT } from '../../client/i18n';
import { loadData } from '../../server/data';
import type { Center, Dashboard, Language } from '../../shared/contracts';
import { clean } from '../life/all';

const center = { rooms: loadData('data').study.rooms, floors: [] } as Center;
const nothing = async () => {};
export const show = (d: Dashboard, lang: Language, node: ReactNode, rooms: Center | null = center) => {
  const app: AppState = { me: { csrf: '', dashboard: d, privacy: { showPairToFriends: false } }, center: rooms, lang, t: makeT(lang), go: () => {}, reload: nothing, logout: nothing, setLang: () => {} };
  return clean(renderToStaticMarkup(<LangContext.Provider value={lang}><AppContext.Provider value={app}>{node}</AppContext.Provider></LangContext.Provider>));
};
export const close = () => {};
export const BROKEN = /undefined|null|NaN|\[object/;
