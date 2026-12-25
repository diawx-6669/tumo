/** Скользящее окно в памяти: не больше limit действий за windowMs на одного пользователя. */
export class RateLimiter {
  private readonly hits = new Map<number, number[]>();
  constructor(private readonly limit = 25, private readonly windowMs = 10_000, private readonly now: () => number = Date.now) {}

  /** "ok" — выполняем, "warn" — первый отказ (о нём сообщаем), "drop" — молча пропускаем. */
  check(userId: number): "ok" | "warn" | "drop" {
    const time = this.now();
    const recent = (this.hits.get(userId) ?? []).filter((x) => time - x < this.windowMs);
    if (recent.length > this.limit) { this.hits.set(userId, recent); return "drop"; }
    recent.push(time);
    this.hits.set(userId, recent);
    if (this.hits.size > 5000) for (const [id, list] of this.hits) if (time - (list.at(-1) ?? 0) > this.windowMs) this.hits.delete(id);
    return recent.length > this.limit ? "warn" : "ok";
  }
}
