-- ============================================================================
-- Migration 002 — secondary indexes
-- ============================================================================
-- Each index maps to a real query shape in the API:
--
--   * List visible projects   -> owner lookup + membership lookup
--   * Filter projects         -> status, newest first (default sort)
--   * List a project's tasks  -> project_id + status filter
--   * "My tasks" / assignee   -> partial index, unassigned tasks excluded
--   * Due-soon reporting      -> partial index over open tasks only
--   * Comment threads         -> task_id, oldest first (default order)
--   * Session validation      -> live refresh tokens per user
--   * Expired-token cleanup   -> expires_at over unrevoked tokens
--
-- Note: CREATE INDEX (not CONCURRENTLY) so the migration can run inside
-- a transaction. On a large live table, re-run equivalents with
-- CONCURRENTLY outside a transaction instead.
-- ============================================================================

CREATE INDEX IF NOT EXISTS idx_projects_owner_id
    ON projects (owner_id);

CREATE INDEX IF NOT EXISTS idx_projects_status_created_at
    ON projects (status, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_project_members_user_id
    ON project_members (user_id);

CREATE INDEX IF NOT EXISTS idx_tasks_project_id_status
    ON tasks (project_id, status);

CREATE INDEX IF NOT EXISTS idx_tasks_assignee_id
    ON tasks (assignee_id) WHERE assignee_id IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_tasks_due_date
    ON tasks (due_date) WHERE due_date IS NOT NULL AND status <> 'done';

CREATE INDEX IF NOT EXISTS idx_tasks_created_at
    ON tasks (created_at DESC);

CREATE INDEX IF NOT EXISTS idx_comments_task_id_created_at
    ON comments (task_id, created_at);

CREATE INDEX IF NOT EXISTS idx_refresh_tokens_user_id
    ON refresh_tokens (user_id) WHERE revoked_at IS NULL;

CREATE INDEX IF NOT EXISTS idx_refresh_tokens_expires_at
    ON refresh_tokens (expires_at) WHERE revoked_at IS NULL;
