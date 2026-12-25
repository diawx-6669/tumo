/* Модуль «Семья». Наружу отдаём только два экрана, их имена и props зафиксированы контрактом команды */
import './family.css';
import './story/story.css';

export { FamilyScreen, type FamilyScreenProps } from './FamilyScreen';
export { ParentApp, type ParentAppProps } from './ParentApp';
