// node:sqlite в Node 22 печатает предупреждение «ExperimentalWarning». Прячем только его.
const original = process.emitWarning.bind(process) as (...args: unknown[]) => void;
process.emitWarning = ((warning: string | Error, ...rest: unknown[]) => {
  const text = typeof warning === "string" ? warning : warning.message;
  if (text.includes("SQLite")) return;
  original(warning, ...rest);
}) as typeof process.emitWarning;
