/* Инструменты открываются поверх любого экрана: кто угодно просит, NextLayer показывает */
export type Tool = 'search'
  | 'check'
  | 'tour'
  | 'book'
  | 'go'
  | 'compare'
  | 'coach'
  | 'timer'
  ;
const EVENT = 'qadam-next-open';
export const openTool = (tool: Tool) => window.dispatchEvent(new CustomEvent(EVENT, { detail: tool }));
export const onOpenTool = (f: (tool: Tool) => void) => {
  const on = (e: Event) => f((e as CustomEvent<Tool>).detail);
  window.addEventListener(EVENT, on);
  return () => window.removeEventListener(EVENT, on);
};
