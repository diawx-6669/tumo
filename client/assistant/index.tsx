/* Модуль «Быстрые ответы» и разбор замечаний. Наружу отдаём два компонента, имена и props зафиксированы контрактом команды */
import './assistant.css';

export { AssistantPanel, type AssistantPanelProps } from './AssistantPanel';
export { RejectHelp, type RejectHelpProps } from './RejectHelp';
