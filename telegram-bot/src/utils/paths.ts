import { existsSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

/** Корень проекта: ближайшая папка вверх, где лежит package.json. Работает и из src/, и из dist/. */
function findRoot(): string {
  let dir = dirname(fileURLToPath(import.meta.url));
  while (!existsSync(join(dir, "package.json"))) {
    const parent = dirname(dir);
    if (parent === dir) throw new Error("Не найден package.json проекта");
    dir = parent;
  }
  return dir;
}

export const ROOT = findRoot();
export const DATA_DIR = join(ROOT, "data");
export const ASSETS_DIR = join(ROOT, "assets");
export const STATE_DIR = join(ROOT, "state");
export const ENV_FILE = join(ROOT, ".env");
