import assert from 'node:assert/strict';
import {
  auditProjectIssues,
  auditSingleIssue,
  buildConfluenceStorageHtml,
  buildEnrichmentAdfComment,
} from '../src/auditor.js';

const now = Date.now();

const weakIssue = {
  key: 'PROJ-1',
  fields: {
    summary: 'Fix bug',
    description: null,
    status: { name: 'To Do', statusCategory: { key: 'new' } },
    priority: { name: 'High' },
    issuetype: { name: 'Bug' },
    assignee: null,
    labels: [],
    updated: new Date(now - 20 * 86400000).toISOString(),
    comment: { comments: [] },
  },
};

const strongIssue = {
  key: 'PROJ-2',
  fields: {
    summary: 'Add OAuth token refresh middleware for API gateway',
    description: {
      type: 'doc',
      version: 1,
      content: [
        {
          type: 'paragraph',
          content: [
            {
              type: 'text',
              text: 'Users lose sessions after 1 hour. Acceptance Criteria: automatic refresh retries once cleanly. QA Checklist: verify unit tests and rollback.',
            },
          ],
        },
      ],
    },
    status: { name: 'In Progress', statusCategory: { key: 'indeterminate' } },
    priority: { name: 'Medium' },
    issuetype: { name: 'Story' },
    assignee: { displayName: 'Alex Rivera' },
    labels: ['backend'],
    updated: new Date(now - 1 * 86400000).toISOString(),
    comment: { comments: [] },
  },
};

const a1 = auditSingleIssue(weakIssue, now);
assert.equal(a1.score, 0, 'Weak high-priority stale unassigned bug should score 0');
assert.equal(a1.riskLevel, 'HIGH');
assert.equal(a1.isOpenHighBug, true);

const a2 = auditSingleIssue(strongIssue, now);
assert.equal(a2.score, 100, 'Well-documented issue should score 100');
assert.equal(a2.riskLevel, 'READY');

const proj = auditProjectIssues('PROJ', [weakIssue, strongIssue]);
assert.equal(proj.totalIssues, 2);
assert.equal(proj.openHighBugs, 1);
assert.equal(proj.confidenceScore, 42);
assert.equal(proj.verdict, 'HOLD RELEASE — FIX BLOCKERS');

const comment = buildEnrichmentAdfComment(a1);
assert.equal(comment.type, 'doc');
assert.ok(comment.content.length >= 5);

const html = buildConfluenceStorageHtml(proj, 'v1.0 Release');
assert.ok(html.includes('Ship Confidence Score'));
assert.ok(html.includes('PROJ-1'));

console.log('ALL SHIPGUARD AUDITOR TESTS PASSED!');
