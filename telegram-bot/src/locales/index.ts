import { ru, type Dict } from "./ru.js";
import { kk } from "./kk.js";
import type { Lang } from "../services/storage.js";

export type { Dict };
export const dictionaries: Record<Lang, Dict> = { ru, kk };
