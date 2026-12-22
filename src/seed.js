'use strict';

const authService = require('./services/authService');
const projectService = require('./services/projectService');
const taskService = require('./services/taskService');
const commentService = require('./services/commentService');

/**
 * Optional demo data (SEED_DEMO=true / `npm run seed`).
 * Demo credentials are for local exploration only — never use them in a
 * real deployment. First registered user is admin by the bootstrap rule.
 */
async function seedDemoData() {
  const { user: admin } = authService.register({
    name: 'Demo Admin', email: 'admin@example.com', password: 'DemoPass123!',
  });
  const { user: member } = authService.register({
    name: 'Demo Member', email: 'member@example.com', password: 'DemoPass123!',
  });

  const project = await projectService.createProject(admin, {
    name: 'Website Relaunch',
    description: 'Redesign and relaunch the company website.',
    memberIds: [member.id],
  });

  const task = await taskService.createTask(admin, project.id, {
    title: 'Design homepage mockup',
    description: 'First pass at the new homepage layout.',
    priority: 'high',
    assigneeId: member.id,
    dueDate: '2027-01-15',
  });
  await taskService.createTask(member, project.id, {
    title: 'Write launch announcement',
    status: 'in_progress',
    priority: 'medium',
    assigneeId: member.id,
  });

  commentService.createComment(member, task.id, {
    body: 'Started on the mockup — will share a draft tomorrow.',
  });

  console.log('Seeded demo data: admin@example.com / member@example.com (password: DemoPass123!)');
  return { admin, member, project };
}

module.exports = { seedDemoData };
