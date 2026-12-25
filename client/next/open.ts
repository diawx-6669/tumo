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

/** Телефон: читаешь вниз, кнопка поиска уходит и ничего не закрывает. Чуть вверх, начало или конец страницы: она на месте */
export const findAway = (from: number, to: number, view: number, full: number) => to > from && to > 120 && to + view < full - 140;
