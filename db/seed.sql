-- ============================================================================
-- DEMO SEED DATA — local development only. Never run against production.
-- ============================================================================
-- Mirrors `npm run seed` (src/seed.js): a demo admin, a demo member, one
-- project, two tasks and a comment. Both accounts use the password
-- "DemoPass123!" (documented in the README); the hash below is a real
-- scrypt hash of that password with the labelled demo salt, in the exact
-- format src/utils/password.js produces.
--
-- Idempotent: fixed UUIDs + ON CONFLICT DO NOTHING, so re-running is safe.
--
--   psql "$DATABASE_URL" -1 -f db/seed.sql
-- ============================================================================

INSERT INTO users (id, name, email, password_hash, password_salt, role) VALUES
    ('11111111-1111-4111-8111-111111111111', 'Demo Admin',
     'admin@example.com',
     '434229233a0d618a8d26b8ea39b05a4418576062ac1984e1175660f7e16b3240397a0f475afe22974b92a530f767ea843e4de1fe84576c92080106fc89766991',
     'demo-salt-change-me-0001', 'admin'),
    ('22222222-2222-4222-8222-222222222222', 'Demo Member',
     'member@example.com',
     '434229233a0d618a8d26b8ea39b05a4418576062ac1984e1175660f7e16b3240397a0f475afe22974b92a530f767ea843e4de1fe84576c92080106fc89766991',
     'demo-salt-change-me-0001', 'member')
ON CONFLICT (id) DO NOTHING;

INSERT INTO projects (id, name, description, status, owner_id) VALUES
    ('33333333-3333-4333-8333-333333333333', 'Website Relaunch',
     'Redesign and relaunch the company website.', 'active',
     '11111111-1111-4111-8111-111111111111')
ON CONFLICT (id) DO NOTHING;

INSERT INTO project_members (project_id, user_id) VALUES
    ('33333333-3333-4333-8333-333333333333',
     '22222222-2222-4222-8222-222222222222')
ON CONFLICT (project_id, user_id) DO NOTHING;

INSERT INTO tasks
    (id, project_id, title, description, status, priority,
     assignee_id, due_date, created_by) VALUES
    ('44444444-4444-4444-8444-444444444444',
     '33333333-3333-4333-8333-333333333333',
     'Design homepage mockup', 'First pass at the new homepage layout.',
     'todo', 'high',
     '22222222-2222-4222-8222-222222222222', '2027-01-15T00:00:00Z',
     '11111111-1111-4111-8111-111111111111'),
    ('55555555-5555-4555-8555-555555555555',
     '33333333-3333-4333-8333-333333333333',
     'Write launch announcement', '',
     'in_progress', 'medium',
     '22222222-2222-4222-8222-222222222222', NULL,
     '22222222-2222-4222-8222-222222222222')
ON CONFLICT (id) DO NOTHING;

INSERT INTO comments (id, task_id, author_id, body) VALUES
    ('66666666-6666-4666-8666-666666666666',
     '44444444-4444-4444-8444-444444444444',
     '22222222-2222-4222-8222-222222222222',
     'Started on the mockup — will share a draft tomorrow.')
ON CONFLICT (id) DO NOTHING;
