/**
 * CONTRACT v1 — единственный источник типов TUMO Qadam.
 * Меняет только Claude №1. Остальные импортируют, но не редактируют и не копируют.
 *
 * Правила:
 *  - null значит «в данных этого нет». Не заменяй null нулём или выдуманным текстом.
 *  - Учебные даты: строка 'YYYY-MM-DD'. «Сегодня» = dashboard.asOf, не часы компьютера.
 *  - Сроки ссылок и сессий: ISO 8601 UTC, реальные часы сервера.
 *  - Проценты: целое число 0–100 либо null, если считать не из чего.
 *  - Клиент ничего не пересчитывает, только показывает.
 */

export const CONTRACT_VERSION = 1;

export type Language = 'ru' | 'kk';
export type IsoDate = string;
export type IsoDateTime = string;
/** 1 = понедельник … 7 = воскресенье */
export type Weekday = 1 | 2 | 3 | 4 | 5 | 6 | 7;

/* ───────────── Справочники ───────────── */

export type SkillId =
  | 'genai' | 'prog' | 'game' | 'robo' | 'film' | 'design'
  | 'anim' | '3d' | 'music' | 'web' | 'motion';

export type Skill = { id: SkillId; ru: string; kk: string; en: string };

/** '3' … '14' | 'Robotics' | 'SL' | 'SL2' | 'Кафе' */
export type RoomId = string;

export type Room = {
  id: RoomId;
  floor: 2 | 3;
  kind: 'workshop' | 'self-learning' | 'cafe';
  /** id элемента <g> внутри SVG своего этажа */
  svgId: string;
  /** координаты и размер в системе viewBox 1000×1000, угол в градусах */
  cx: number; cy: number; w: number; h: number; angle: number;
  /** исходный текст how_to_get */
  howToGet: string;
};

/* ───────────── Ученик ───────────── */

export type AccountStatus = 'Active' | 'Freeze';
export type Stage = 'onboarding' | 'self-learning';

export type Learner = {
  id: string;
  firstName: string;
  lastName: string;
  age: number;
  stage: Stage;
  status: AccountStatus;
  /** 4 направления; [] на онбординге */
  skills: Skill[];
  coach: string;
  pair: { days: Weekday[]; start: string; end: string };
  joinedDate: IsoDate;
  coachSince: IsoDate;
};

/* ───────────── Активности и попытки ───────────── */

export type AttemptStatus = 'Award' | 'Reject' | 'Pending';

export type Attempt = {
  n: number;
  date: IsoDate;
  status: AttemptStatus;
  /** исходная формулировка workshop leader, null у Pending */
  feedback: string | null;
};

/**
 * done    — есть Award
 * pending — последняя попытка ждёт проверки, повторно сдавать не нужно
 * rework  — последняя попытка Reject, можно исправить
 * blocked — 3 Reject и ни одного Award
 * todo    — попыток нет
 */
export type ActivityState = 'done' | 'pending' | 'rework' | 'blocked' | 'todo';

export type Activity = {
  id: string;
  title: string;
  skill: Skill;
  branch: string;
  /** уровень воркшопа, для которого активность обязательна; null — необязательная */
  requiredForLevel: 1 | 2 | null;
  state: ActivityState;
  attempts: Attempt[];
  rejects: number;
  /** дата первого Award */
  awardedOn: IsoDate | null;
};

/** Обязательная активность воркшопа */
export type Requirement = Activity;

/* ───────────── Воркшопы ───────────── */

export type SubscriptionStatus =
  | 'Complete' | 'Participated' | 'Incomplete' | 'Withdrawn' | 'Ongoing' | 'Subscribed';

export type WorkshopInfo = {
  id: string;
  title: string;
  skill: Skill;
  level: 1 | 2;
  cycle: string;
  leader: string;
  room: RoomId;
  floor: 2 | 3;
  days: Weekday[];
  start: string;
  end: string;
  /** границы цикла. Первый урок — firstSession, это разные даты */
  startDate: IsoDate;
  endDate: IsoDate;
  firstSession: IsoDate;
  sessions: number;
};

export type Workshop = WorkshopInfo & {
  status: 'Ongoing' | 'Subscribed';
  requirements: Requirement[];
  doneCount: number;
  totalCount: number;
};

export type HistoryItem = WorkshopInfo & { status: SubscriptionStatus };

/** Возможный вариант будущего цикла. Это рекомендация, а не запись */
export type WorkshopOption = WorkshopInfo & {
  sameSlot: boolean;
  doneCount: number;
  totalCount: number;
  missing: { id: string; title: string; state: ActivityState }[];
};

/* ───────────── Посещаемость и Freeze ───────────── */

export type AttendanceStatus = 'present' | 'late' | 'absent' | 'excused';
export type LessonMode = 'workshop' | 'self-learning' | 'onboarding';

export type Attendance = {
  date: IsoDate;
  mode: LessonMode;
  workshopTitle: string | null;
  status: AttendanceStatus;
};

export type AttendanceStats = {
  present: number; late: number; absent: number; excused: number;
  /** present + late */
  attended: number;
  /** present + late + absent, без excused */
  counted: number;
  percent: number | null;
};

export type AttendanceReport = {
  overall: AttendanceStats;
  /** month: 'YYYY-MM' по возрастанию */
  months: { month: string; stats: AttendanceStats }[];
  /** по возрастанию даты */
  records: Attendance[];
};

export type FreezeReport = {
  /** фактический статус аккаунта */
  status: AccountStatus;
  /** риск по правилу кейса, не зависит от процента и фильтра месяца */
  atRisk: boolean;
  reason: 'account-frozen' | 'no-visits' | null;
  /** контрольное окно: 14 дней до asOf, для 22.12 это 08.12–21.12 */
  window: { from: IsoDate; to: IsoDate };
  windowRecords: Attendance[];
  visitsInWindow: number;
  lastVisit: IsoDate | null;
  /** сценарий: до этой даты включительно риска нет, даже если больше не приходить */
  safeUntil: IsoDate | null;
};

/* ───────────── Расписание ───────────── */

export type SessionItem = {
  date: IsoDate;
  weekday: Weekday;
  start: string;
  end: string;
  /** regular — обычная пара вне циклов: формат данными не подтверждён */
  kind: LessonMode | 'regular';
  /** false: показывать с пометкой «уточни у коуча» */
  confirmed: boolean;
  title: string | null;
  leader: string | null;
  room: RoomId | null;
  floor: 2 | 3 | null;
  /** отметка журнала; null для будущих занятий */
  mark: AttendanceStatus | null;
};

/* ───────────── Друзья ───────────── */

export type FriendSummary = {
  /** непрозрачная ссылка, не ID ученика */
  ref: string;
  firstName: string;
  lastName: string;
  since: IsoDate;
  /** совпадающая пара; только если включили оба, иначе null */
  meet: { days: Weekday[]; start: string; end: string } | null;
};

export type FriendRequest = {
  ref: string;
  firstName: string;
  lastName: string;
  direction: 'incoming' | 'outgoing';
  since: IsoDate;
  /** ученик скрыл заявку у себя */
  hidden: boolean;
};

/* ───────────── Следующее действие ───────────── */

export type NavTarget =
  | { screen: 'today' }
  | { screen: 'path'; activityId?: string }
  | { screen: 'schedule'; date?: IsoDate }
  | { screen: 'map'; roomId?: RoomId }
  | { screen: 'attendance'; focus?: 'risk' | 'december' }
  | { screen: 'friends' }
  | { screen: 'family' }
  | { screen: 'profile' };

export type NextAction =
  | { code: 'FROZEN'; target: NavTarget; coach: string }
  | { code: 'AT_RISK'; target: NavTarget; from: IsoDate; to: IsoDate; missed: IsoDate[]; coach: string }
  | { code: 'BLOCKED'; target: NavTarget; activityId: string; activityTitle: string; feedback: string; coach: string }
  | { code: 'FIX' | 'SUBMIT' | 'WAIT'; target: NavTarget; activityId: string; activityTitle: string;
      feedback: string | null; workshopTitle: string; forNext: boolean; done: number; total: number }
  | { code: 'READY'; target: NavTarget; workshopTitle: string; date: IsoDate; start: string; room: RoomId; floor: 2 | 3; total: number }
  | { code: 'ONBOARDING'; target: NavTarget; tried: number; total: number; coach: string }
  | { code: 'CHOOSE'; target: NavTarget; options: number; coach: string };

/* ───────────── Кабинет ученика ───────────── */

export type WeekDigest = {
  from: IsoDate;
  to: IsoDate;
  attended: number;
  counted: number;
  /** активности, впервые принятые на этой неделе */
  awards: { id: string; title: string }[];
};

export type Dashboard = {
  asOf: IsoDate;
  learner: Learner;
  /** всегда равно actions[0] */
  nextAction: NextAction;
  actions: NextAction[];
  current: Workshop | null;
  next: Workshop | null;
  options: WorkshopOption[];
  history: HistoryItem[];
  /** только статус Complete */
  completedCount: number;
  /** активности выбранных направлений и всё, что ученик уже сдавал */
  activities: Activity[];
  /** null, если онбординг пройден. Срок перехода в Path в данных отсутствует */
  onboarding: { triedSkills: Skill[]; total: number } | null;
  attendance: AttendanceReport;
  freeze: FreezeReport;
  /** весь период: прошлое из журнала, будущее по циклам и паре */
  sessions: SessionItem[];
  /** ближайшее занятие, включая сегодняшнее */
  nextSession: SessionItem | null;
  weeks: WeekDigest[];
  friends: FriendSummary[];
  requests: FriendRequest[];
};

/* ───────────── Доступ родителя ───────────── */

export type ShareSection = 'progress' | 'attendance' | 'schedule' | 'coach';
export type ShareSections = Record<ShareSection, boolean>;

export type ShareSettings = {
  /** для кого: «Мама», «Бабушка». 1–40 символов */
  label: string;
  sections: ShareSections;
};

export type ShareState = 'active' | 'expired' | 'revoked' | 'locked';

export type ShareInfo = ShareSettings & {
  id: string;
  state: ShareState;
  createdAt: IsoDateTime;
  expiresAt: IsoDateTime;
  hasPin: boolean;
  openCount: number;
  lastOpenedAt: IsoDateTime | null;
};

/** hours: 1…720. pin: ровно 4 цифры либо null */
export type ShareCreate = ShareSettings & { hours: number; pin: string | null };
/** Полный адрес сервер отдаёт один раз: сам он хранит только хеш */
export type ShareCreated = { share: ShareInfo; url: string };
export type SharePatch = Partial<ShareSettings> & { hours?: number };

/**
 * То, что видит родитель. Неразрешённый раздел ОТСУТСТВУЕТ в ответе (undefined), а не скрыт стилями.
 * Друзей, замечаний, попыток и ID ученика здесь нет никогда.
 */
export type ParentSummary = {
  childName: string;
  asOf: IsoDate;
  sections: ShareSection[];
  progress?: {
    stage: Stage;
    skills: Skill[];
    completedCount: number;
    completed: { title: string; cycle: string }[];
    current: { title: string; endDate: IsoDate } | null;
    next: { title: string; firstSession: IsoDate; done: number; total: number;
            requirements: { title: string; done: boolean }[] } | null;
    onboarding: { tried: number; total: number } | null;
  };
  attendance?: {
    status: AccountStatus;
    atRisk: boolean;
    lastVisit: IsoDate | null;
    overall: AttendanceStats;
    months: { month: string; stats: AttendanceStats }[];
  };
  schedule?: {
    pair: { days: Weekday[]; start: string; end: string };
    /** ближайшие занятия, до 4 штук */
    upcoming: { date: IsoDate; start: string; end: string; title: string | null;
                kind: SessionItem['kind']; confirmed: boolean; room: RoomId | null; floor: 2 | 3 | null }[];
  };
  coach?: { name: string };
  /** по неделям, последняя первой. visits только при attendance, awards только при progress */
  weeks: { from: IsoDate; to: IsoDate; visits?: { attended: number; counted: number }; awards?: string[] }[];
};

/** Один ребёнок на экране родителя. Несколько ссылок = несколько детей, согласие у каждого своё */
export type ParentEntry =
  | { ref: string; ok: true; expiresAt: IsoDateTime; summary: ParentSummary }
  | { ref: string; ok: false; reason: 'SHARE_EXPIRED' | 'SHARE_REVOKED' | 'SHARE_LOCKED' };

export type ParentFamily = { children: ParentEntry[] };

/* ───────────── API ───────────── */

export type Me = {
  csrf: string;
  dashboard: Dashboard;
  privacy: { showPairToFriends: boolean };
  /** непросмотренные события безопасности, которые сделало другое устройство */
  alerts?: number;
};

/** Без паролей, токенов, кодов и адресов: только что и когда произошло */
export type SecurityEventType =
  | 'login' | 'new-device' | 'login-blocked' | 'password' | 'session-closed' | 'protected'
  | 'share-created' | 'share-opened' | 'share-rotated' | 'share-revoked' | 'share-locked';
export type SecurityEvent = { type: SecurityEventType; at: IsoDateTime; device: string | null; /** для кого ссылка */ label: string | null; fresh: boolean };
export type SecurityInfo = {
  /** null: ещё действует пароль, который выдали организаторы */
  passwordChangedAt: IsoDateTime | null;
  /** вход перед текущим, null если его не было */
  previousLogin: { at: IsoDateTime; device: string } | null;
  sessions: SessionInfo[];
  shares: { active: number; withoutPin: number };
  telegramLinked: boolean;
  /** последние первыми, до 50 */
  events: SecurityEvent[];
};
export type ProtectReport = { sessions: number; shares: number; /** был подключён и теперь отключён */ telegram: boolean };

export type SessionInfo = { ref: string; current: boolean; device: string; createdAt: IsoDateTime; lastSeenAt: IsoDateTime };

/* ───────────── Telegram ───────────── */

export type TelegramCategory = 'today' | 'hour' | 'freeze' | 'feedback' | 'award' | 'prerequisites' | 'weekly';
/** bot — имя бота, null: бота ещё ни разу не запускали. online — он сейчас на связи с сайтом */
export type TelegramStatus = { bot: string | null; online: boolean; linkedAt: IsoDateTime | null; notify: TelegramCategory[] };
/** Одноразовая привязка на 5 минут: ссылка, та же ссылка для Telegram Web и запасной код */
export type TelegramLink = { code: string; expiresAt: IsoDateTime; url: string | null; webUrl: string | null };
/** sent — только после ответа Telegram */
export type TelegramTake = { id: string | null; state: 'queued' | 'sent' | 'failed' | 'offline' | 'unlinked' };

export type FloorMap = { floor: 2 | 3; svg: string };
export type Center = { rooms: Room[]; floors: FloorMap[] };

export type ErrorCode =
  | 'BAD_REQUEST' | 'INVALID_CREDENTIALS' | 'TOO_MANY_ATTEMPTS' | 'UNAUTHENTICATED' | 'FORBIDDEN'
  | 'NOT_FOUND' | 'WEAK_PASSWORD' | 'LIMIT_REACHED'
  | 'SHARE_NOT_FOUND' | 'SHARE_EXPIRED' | 'SHARE_REVOKED' | 'SHARE_LOCKED'
  | 'PIN_REQUIRED' | 'PIN_INVALID' | 'INTERNAL';

export type ApiError = { error: { code: ErrorCode; retryAfterSec?: number; attemptsLeft?: number } };

/**
 * Маршруты. Тело и ответ — JSON. Ошибка — статус 4xx/5xx и ApiError.
 * Владельца сервер берёт из сессии, ID ученика клиент не передаёт никогда.
 *
 * Ученик:
 *   POST   /api/login            { username, password }        → Me
 *   POST   /api/logout                                         → { ok: true }
 *   GET    /api/me                                             → Me
 *   POST   /api/password         { current, next }             → { ok: true }   остальные сессии закрываются
 *   GET    /api/sessions                                       → SessionInfo[]
 *   DELETE /api/sessions/others                                → { ok: true }
 *   PATCH  /api/privacy          { showPairToFriends }         → { ok: true }
 *   PATCH  /api/requests/:ref    { hidden }                    → { ok: true }
 *   GET    /api/center                                         → Center
 *   GET    /api/schedule.ics                                   → файл календаря
 *   GET    /api/telegram                                       → TelegramStatus
 *   POST   /api/telegram/link    { target? }                   → TelegramLink   прежние ссылка и код сразу перестают работать
 *   PATCH  /api/telegram         { [TelegramCategory]: boolean } → TelegramStatus  те же настройки видны в боте
 *   DELETE /api/telegram                                       → TelegramStatus  бот теряет доступ при следующем действии
 *   POST   /api/telegram/take                                  → TelegramTake   «Взять с собой»: карточка ближайшего занятия
 *   GET    /api/telegram/take/:id                              → TelegramTake
 *   GET    /api/shares                                         → ShareInfo[]
 *   POST   /api/shares/preview   { sections }                  → ParentSummary
 *   POST   /api/shares           ShareCreate                   → ShareCreated
 *   PATCH  /api/shares/:id       SharePatch                    → ShareInfo
 *   POST   /api/shares/:id/rotate                              → ShareCreated   старый адрес сразу перестаёт работать
 *   DELETE /api/shares/:id                                     → ShareInfo      (state: 'revoked')
 *
 * Родитель (без пароля ребёнка, отдельная cookie):
 *   POST   /api/parent/open      { token, pin? }               → ParentFamily
 *   GET    /api/parent/summary                                 → ParentFamily   права и срок проверяются каждый раз
 *   DELETE /api/parent/children/:ref                           → ParentFamily
 *
 * Адрес для родителя: <сайт>/family#<token>. Часть после # браузер серверу не отправляет.
 */
export type ApiRoutes = never;
