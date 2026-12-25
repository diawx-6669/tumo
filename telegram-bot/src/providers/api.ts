import {
  AccessRevokedError, DataUnavailableError,
  type Achievements, type Activity, type Attendance, type Coach, type DataProvider, type FreezeRisk, type ISODate,
  type Prerequisites, type Profile, type Recommendations, type Room, type Session, type Workshop,
} from "./types.js";

export const API_PREFIX = "/api/bot/v1";
const TIMEOUT_MS = 8000;

/**
 * HTTP-клиент для основного сайта. Маршруты — наше предложение из INTEGRATION.md,
 * на сайте их нужно создать. Ответы — те же типы, что у LocalDataProvider.
 */
export class ApiClient {
  constructor(private readonly baseUrl: string, private readonly serviceKey: string) {}

  async request<T>(method: "GET" | "POST" | "PUT" | "DELETE", path: string, subject?: string, body?: unknown): Promise<{ status: number; data: T | null }> {
    let response: Response;
    try {
      response = await fetch(this.baseUrl + API_PREFIX + path, {
        method,
        headers: {
          Authorization: `Bearer ${this.serviceKey}`,
          Accept: "application/json",
          ...(subject ? { "X-Qadam-Subject": subject } : {}),
          ...(body === undefined ? {} : { "Content-Type": "application/json" }),
        },
        ...(body === undefined ? {} : { body: JSON.stringify(body) }),
        redirect: "error", // не пересылать ключ на другой адрес
        signal: AbortSignal.timeout(TIMEOUT_MS),
      });
    } catch {
      throw new DataUnavailableError();
    }
    if (response.status === 410) throw new AccessRevokedError();
    if (response.status === 204) return { status: 204, data: null };
    if (!response.ok) return { status: response.status, data: null };
    try {
      return { status: response.status, data: (await response.json()) as T };
    } catch {
      throw new DataUnavailableError("Некорректный ответ API");
    }
  }
}

export class ApiDataProvider implements DataProvider {
  private rooms: Promise<Room[]> | null = null;
  constructor(private readonly client: ApiClient) {}

  private async get<T>(path: string, subject?: string): Promise<T> {
    const { status, data } = await this.client.request<T>("GET", path, subject);
    if (status >= 400) throw new DataUnavailableError(`API ответил ${status}`);
    return data as T; // 204 → null для методов, где это допустимо
  }

  getAcademicToday = async (s: string): Promise<ISODate> => (await this.getProfile(s)).academicToday;
  getProfile = (s: string) => this.get<Profile>("/me/profile", s);
  getAttendance = (s: string) => this.get<Attendance>("/me/attendance", s);
  getFreezeRisk = (s: string) => this.get<FreezeRisk>("/me/freeze-risk", s);
  getCurrentWorkshop = (s: string) => this.get<Workshop | null>("/me/workshops/current", s);
  getNextWorkshop = (s: string) => this.get<Workshop | null>("/me/workshops/next", s);
  getActivities = (s: string) => this.get<Activity[]>("/me/activities", s);
  getPrerequisites = (s: string, target: "current" | "next") =>
    this.get<Prerequisites | null>(`/me/prerequisites?target=${target}`, s);
  getSchedule = (s: string, from: ISODate, to: ISODate) =>
    this.get<Session[]>(`/me/schedule?from=${from}&to=${to}`, s);
  getNextSession = (s: string) => this.get<Session | null>("/me/next-session", s);
  getRecommendations = (s: string) => this.get<Recommendations>("/me/recommendations", s);
  getAchievements = (s: string) => this.get<Achievements>("/me/achievements", s);
  getCoach = (s: string) => this.get<Coach | null>("/me/coach", s);

  getRooms(): Promise<Room[]> {
    this.rooms ??= this.get<Room[]>("/rooms").catch((e: unknown) => { this.rooms = null; throw e; });
    return this.rooms;
  }
  async getRoom(roomId: string): Promise<Room | null> {
    return (await this.getRooms()).find((r) => r.id === roomId) ?? null;
  }
}
