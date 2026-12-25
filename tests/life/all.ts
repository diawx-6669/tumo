import { AS_OF, loadData } from '../../server/data';
import { buildDashboard } from '../../server/domain';

const { study } = loadData('data');
export const STUDENTS = study.learners.map((l) => l.id);
export const LANGS = ['ru', 'kk'] as const;
export const dash = (id: string) => buildDashboard(study, id, AS_OF);
/** Разметка с обычными символами вместо HTML-замен */
export const clean = (s: string) => s.replace(/&quot;/g, '"').replace(/&#x27;/g, "'").replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&');
