/**
 * Shared domain types for the Project Management API.
 *
 * The runtime is plain CommonJS JavaScript (zero dependencies); this file is
 * the single source of truth for the shapes that cross layer boundaries.
 * JavaScript modules reference these types from JSDoc, e.g.
 *   /** @type {import('../types').Project} *\/
 * and `npm run typecheck` (tsc --noEmit, checkJs) verifies them.
 *
 * Field names match the JSON wire format exactly (camelCase). The
 * PostgreSQL schema in db/schema.sql uses snake_case columns and maps
 * one-to-one onto these types.
 */

/** Global account role. The first registered user becomes `admin`. */
export type Role = 'admin' | 'member';

export type ProjectStatus = 'active' | 'on_hold' | 'completed' | 'archived';

export type TaskStatus = 'todo' | 'in_progress' | 'in_review' | 'done';

export type TaskPriority = 'low' | 'medium' | 'high' | 'urgent';

/** ISO 8601 timestamp string, e.g. "2026-12-22T10:15:30.000Z". */
export type IsoTimestamp = string;

/** UUID string generated with crypto.randomUUID(). */
export type Id = string;

/** A user as stored internally. Never serialise this directly. */
export interface UserRecord {
  id: Id;
  name: string;
  /** Normalised to lower case; unique across users. */
  email: string;
  /** scrypt hash (hex). Internal only — stripped by publicUser(). */
  passwordHash: string;
  /** Per-user random salt (hex). Internal only. */
  passwordSalt: string;
  role: Role;
  createdAt: IsoTimestamp;
  updatedAt: IsoTimestamp;
}

/** A user as returned by the API (credential fields removed). */
export type PublicUser = Omit<UserRecord, 'passwordHash' | 'passwordSalt'>;

export interface Project {
  id: Id;
  name: string;
  description: string;
  status: ProjectStatus;
  ownerId: Id;
  /** Member user ids, excluding the owner. */
  memberIds: Id[];
  createdAt: IsoTimestamp;
  updatedAt: IsoTimestamp;
}

export interface Task {
  id: Id;
  projectId: Id;
  title: string;
  description: string;
  status: TaskStatus;
  priority: TaskPriority;
  assigneeId: Id | null;
  /** ISO 8601 date/datetime string, or null when unscheduled. */
  dueDate: string | null;
  createdBy: Id;
  createdAt: IsoTimestamp;
  updatedAt: IsoTimestamp;
}

export interface Comment {
  id: Id;
  taskId: Id;
  authorId: Id;
  body: string;
  createdAt: IsoTimestamp;
  updatedAt: IsoTimestamp;
}

/** Server-side bearer-token session (opaque token, revocable on logout). */
export interface TokenSession {
  userId: Id;
  /** Epoch milliseconds at which the token stops being accepted. */
  expiresAt: number;
}

/** Refresh-token row shape (see db/schema.sql: refresh_tokens). */
export interface RefreshTokenRecord {
  id: Id;
  userId: Id;
  /** SHA-256 hash of the token; the raw token is never stored. */
  tokenHash: string;
  expiresAt: IsoTimestamp;
  revokedAt: IsoTimestamp | null;
  createdAt: IsoTimestamp;
}

/* ------------------------------------------------------------------ */
/* Errors                                                              */
/* ------------------------------------------------------------------ */

export type ApiErrorCode =
  | 'VALIDATION_ERROR'
  | 'UNAUTHORIZED'
  | 'FORBIDDEN'
  | 'NOT_FOUND'
  | 'METHOD_NOT_ALLOWED'
  | 'CONFLICT'
  | 'INTERNAL_ERROR';

export interface ValidationDetail {
  field: string;
  message: string;
}

/** Wire shape of every error response: { error: { ... } }. */
export interface ApiErrorBody {
  error: {
    code: ApiErrorCode;
    message: string;
    details?: ValidationDetail[];
  };
}

/**
 * Application error thrown by services/middleware and rendered by the
 * central error handler. Mirrors the ApiError class in src/utils/errors.js.
 */
export interface ApiError extends Error {
  status: number;
  code: ApiErrorCode;
  details?: ValidationDetail[];
}

/* ------------------------------------------------------------------ */
/* Pagination, sorting, search                                         */
/* ------------------------------------------------------------------ */

export type SortOrder = 'asc' | 'desc';

/** Parsed ?page=&limit=&sort=&order=&q= list query. */
export interface ListQuery {
  /** 1-based page number. */
  page: number;
  /** Page size, clamped to 1..100. */
  limit: number;
  /** Whitelisted sort field for the endpoint. */
  sort: string;
  order: SortOrder;
  /** Lower-cased free-text search term ('' when absent). */
  q: string;
}

export interface Pagination {
  page: number;
  limit: number;
  total: number;
  totalPages: number;
}

export interface PaginatedResult<T> {
  items: T[];
  pagination: Pagination;
}

/* ------------------------------------------------------------------ */
/* Request/response envelopes                                          */
/* ------------------------------------------------------------------ */

/** Success envelope for single-resource responses. */
export interface DataResponse<T> {
  data: T;
}

/** Success envelope for list responses. */
export interface ListResponse<T> {
  data: T[];
  pagination: Pagination;
}

export interface AuthResponse {
  user: PublicUser;
  token: string;
  tokenExpiresAt: IsoTimestamp;
}

export interface HealthResponse {
  status: 'ok';
  uptimeSeconds: number;
  counts: {
    users: number;
    projects: number;
    tasks: number;
    comments: number;
  };
}

/* ------------------------------------------------------------------ */
/* Input payloads (validated in controllers before reaching services)  */
/* ------------------------------------------------------------------ */

export interface RegisterInput {
  name: string;
  email: string;
  password: string;
}

export interface LoginInput {
  email: string;
  password: string;
}

export interface CreateProjectInput {
  name: string;
  description?: string;
  status?: ProjectStatus;
  memberIds?: Id[];
}

export type UpdateProjectInput = Partial<CreateProjectInput>;

export interface CreateTaskInput {
  title: string;
  description?: string;
  status?: TaskStatus;
  priority?: TaskPriority;
  assigneeId?: Id | null;
  dueDate?: string | null;
}

export type UpdateTaskInput = Partial<CreateTaskInput>;

export interface CreateCommentInput {
  body: string;
}

export interface ProjectListFilters {
  status?: ProjectStatus;
}

export interface TaskListFilters {
  projectId?: Id;
  status?: TaskStatus;
  priority?: TaskPriority;
  assigneeId?: Id;
}

/* ------------------------------------------------------------------ */
/* Cache                                                               */
/* ------------------------------------------------------------------ */

export interface CacheStats {
  hits: number;
  misses: number;
  sets: number;
  evictions: number;
  size: number;
}

/**
 * Cache contract implemented by the in-memory LRU cache and the Redis
 * adapter (src/cache/). All methods are async so a network-backed
 * implementation can be dropped in without changing callers.
 */
export interface Cache {
  get<T>(key: string): Promise<T | null>;
  set<T>(key: string, value: T, ttlMs?: number): Promise<void>;
  delete(key: string): Promise<boolean>;
  /** Delete every key starting with `prefix`; returns how many were removed. */
  deleteByPrefix(prefix: string): Promise<number>;
  clear(): Promise<void>;
  stats(): CacheStats;
}
