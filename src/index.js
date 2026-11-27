import Resolver from '@forge/resolver';
import api, { route } from '@forge/api';
import {
  auditProjectIssues,
  auditSingleIssue,
  buildConfluenceStorageHtml,
  buildEnrichmentAdfComment,
} from './auditor';

const resolver = new Resolver();

async function fetchProjectIssues(projectKey) {
  const jql = `project = "${projectKey}" ORDER BY updated DESC`;
  const fields = 'summary,description,status,priority,assignee,issuetype,labels,updated,comment';
  const res = await api
    .asUser()
    .requestJira(
      route`/rest/api/3/search/jql?jql=${jql}&maxResults=40&fields=${fields}`,
      { headers: { Accept: 'application/json' } }
    );
  if (!res.ok) {
    const errText = await res.text();
    throw new Error(`Jira search failed (${res.status}): ${errText.slice(0, 220)}`);
  }
  const data = await res.json();
  return data.issues || [];
}

async function fetchIssueByKey(issueKey) {
  const fields = 'summary,description,status,priority,assignee,issuetype,labels,updated,comment';
  const res = await api
    .asUser()
    .requestJira(route`/rest/api/3/issue/${issueKey}?fields=${fields}`, {
      headers: { Accept: 'application/json' },
    });
  if (!res.ok) {
    const errText = await res.text();
    throw new Error(`Jira issue fetch failed (${res.status}): ${errText.slice(0, 220)}`);
  }
  return res.json();
}

async function enrichIssueInJira(issueKey) {
  const issue = await fetchIssueByKey(issueKey);
  const before = auditSingleIssue(issue);
  const existingLabels = Array.isArray(issue.fields?.labels) ? issue.fields.labels : [];
  const actionsTaken = [];

  // 1. Add Acceptance Criteria & QA Checklist comment once (avoid duplicates)
  if (!existingLabels.includes('shipguard-reviewed')) {
    const body = buildEnrichmentAdfComment(before);
    const commentRes = await api.asUser().requestJira(route`/rest/api/3/issue/${issueKey}/comment`, {
      method: 'POST',
      headers: { Accept: 'application/json', 'Content-Type': 'application/json' },
      body: JSON.stringify({ body }),
    });
    if (!commentRes.ok) {
      const errText = await commentRes.text();
      throw new Error(`Failed adding comment (${commentRes.status}): ${errText.slice(0, 200)}`);
    }

    await api.asUser().requestJira(route`/rest/api/3/issue/${issueKey}`, {
      method: 'PUT',
      headers: { Accept: 'application/json', 'Content-Type': 'application/json' },
      body: JSON.stringify({
        update: { labels: [{ add: 'shipguard-reviewed' }] },
      }),
    });
    actionsTaken.push('added Acceptance Criteria & QA Checklist');
  }

  // 2. If unassigned, assign to current user so ownership gap is closed cleanly
  if (!issue.fields?.assignee) {
    try {
      const meRes = await api.asUser().requestJira(route`/rest/api/3/myself`, {
        headers: { Accept: 'application/json' },
      });
      if (meRes.ok) {
        const me = await meRes.json();
        if (me.accountId) {
          const assignRes = await api.asUser().requestJira(route`/rest/api/3/issue/${issueKey}/assignee`, {
            method: 'PUT',
            headers: { Accept: 'application/json', 'Content-Type': 'application/json' },
            body: JSON.stringify({ accountId: me.accountId }),
          });
          if (assignRes.ok) {
            actionsTaken.push(`assigned owner (${me.displayName || 'you'})`);
          }
        }
      }
    } catch (_) {}
  }

  const refreshed = await fetchIssueByKey(issueKey);
  const after = auditSingleIssue(refreshed);
  const summaryAction = actionsTaken.length
    ? actionsTaken.join(' and ')
    : 'verified existing context';
  return {
    issueKey,
    previousScore: before.score,
    newScore: after.score,
    audit: after,
    message: `Updated ${issueKey}: ${summaryAction}. Readiness moved from ${before.score}% to ${after.score}%!`,
  };
}

async function fetchConfluenceSpaces() {
  const res = await api.asUser().requestConfluence(route`/wiki/api/v2/spaces?limit=25`, {
    headers: { Accept: 'application/json' },
  });
  if (!res.ok) {
    return [];
  }
  const data = await res.json();
  return (data.results || []).map((sp) => ({
    id: sp.id,
    key: sp.key,
    name: sp.name,
  }));
}

async function publishConfluenceReport(projectKey, spaceKey, releaseName) {
  const issues = await fetchProjectIssues(projectKey);
  const report = auditProjectIssues(projectKey, issues);
  const spaces = await fetchConfluenceSpaces();
  if (!spaces.length) {
    throw new Error('No Confluence spaces found on this site. Please create a Confluence space first.');
  }
  const targetSpace =
    (spaceKey && spaces.find((s) => s.key.toLowerCase() === String(spaceKey).toLowerCase())) || spaces[0];

  const cleanRelease = (releaseName || `${projectKey} Release Readiness`).trim();
  const stamp = new Date().toISOString().slice(0, 16).replace('T', ' ');
  const pageTitle = `ShipGuard Report: ${cleanRelease} (${report.confidenceScore}% — ${stamp} UTC)`;
  const storageHtml = buildConfluenceStorageHtml(report, cleanRelease);

  const createRes = await api.asUser().requestConfluence(route`/wiki/api/v2/pages`, {
    method: 'POST',
    headers: { Accept: 'application/json', 'Content-Type': 'application/json' },
    body: JSON.stringify({
      spaceId: targetSpace.id,
      status: 'current',
      title: pageTitle,
      body: {
        representation: 'storage',
        value: storageHtml,
      },
    }),
  });
  if (!createRes.ok) {
    const errText = await createRes.text();
    throw new Error(`Confluence publish failed (${createRes.status}): ${errText.slice(0, 240)}`);
  }
  const created = await createRes.json();
  const webUi = created?._links?.webui ? `/wiki${created._links.webui}` : '';
  return {
    pageId: created.id,
    title: created.title,
    spaceKey: targetSpace.key,
    spaceName: targetSpace.name,
    confidenceScore: report.confidenceScore,
    verdict: report.verdict,
    webUi,
  };
}

// =====================================================
// UI KIT RESOLVERS (Jira Project Page + Jira Issue Panel)
// =====================================================
resolver.define('getProjectAudit', async ({ context }) => {
  const projectKey = context?.extension?.project?.key;
  if (!projectKey) throw new Error('Could not resolve current Jira project key.');
  const issues = await fetchProjectIssues(projectKey);
  return auditProjectIssues(projectKey, issues);
});

resolver.define('getIssueAudit', async ({ context }) => {
  const issueKey = context?.extension?.issue?.key;
  if (!issueKey) throw new Error('Could not resolve current Jira issue key.');
  const issue = await fetchIssueByKey(issueKey);
  return auditSingleIssue(issue);
});

resolver.define('enrichIssue', async ({ payload, context }) => {
  const issueKey = payload?.issueKey || context?.extension?.issue?.key;
  if (!issueKey) throw new Error('Missing issueKey.');
  return enrichIssueInJira(issueKey);
});

resolver.define('listConfluenceSpaces', async () => {
  return fetchConfluenceSpaces();
});

resolver.define('publishReport', async ({ payload, context }) => {
  const projectKey = payload?.projectKey || context?.extension?.project?.key;
  if (!projectKey) throw new Error('Missing projectKey.');
  return publishConfluenceReport(projectKey, payload?.spaceKey, payload?.releaseName);
});

function toAdfDoc(paragraphs) {
  return {
    type: 'doc',
    version: 1,
    content: paragraphs.map((text) => ({
      type: 'paragraph',
      content: [{ type: 'text', text }],
    })),
  };
}

resolver.define('seedDemoIssues', async ({ context }) => {
  const projectKey = context?.extension?.project?.key;
  if (!projectKey) throw new Error('Could not resolve current Jira project key.');

  // Discover available issue types in this project so it works in any Scrum/Kanban project
  let taskType = 'Task';
  let bugType = 'Task';
  let storyType = 'Task';
  try {
    const projRes = await api.asUser().requestJira(route`/rest/api/3/project/${projectKey}`, {
      headers: { Accept: 'application/json' },
    });
    if (projRes.ok) {
      const proj = await projRes.json();
      const nonSub = (proj.issueTypes || []).filter((t) => !t.subtask);
      const findByName = (name) => nonSub.find((t) => t.name.toLowerCase() === name)?.name;
      taskType = findByName('task') || nonSub[0]?.name || 'Task';
      bugType = findByName('bug') || taskType;
      storyType = findByName('story') || taskType;
    }
  } catch (_) {}

  // Optionally assign well-scoped demo tickets to the current user
  let myAccountId = null;
  try {
    const meRes = await api.asUser().requestJira(route`/rest/api/3/myself`, {
      headers: { Accept: 'application/json' },
    });
    if (meRes.ok) {
      const me = await meRes.json();
      myAccountId = me.accountId || null;
    }
  } catch (_) {}

  const samples = [
    {
      issuetype: bugType,
      priority: 'High',
      assignMe: false,
      summary: 'Fix checkout webhook timeout on payment retry',
      description: ['Webhook fails sometimes under retry load.'],
      labels: ['checkout', 'production-risk'],
    },
    {
      issuetype: storyType,
      priority: 'High',
      assignMe: false,
      summary: 'Add SSO SAML login for enterprise workspaces',
      description: ['Need SAML login ready before Friday release cut.'],
      labels: ['auth', 'enterprise'],
    },
    {
      issuetype: taskType,
      priority: 'Medium',
      assignMe: true,
      summary: 'Migrate billing invoice PDF worker to async queue',
      description: [
        'Move invoice PDF generation off the main web request path into an async worker queue to prevent P99 timeout spikes during end-of-month billing runs and improve API resilience.',
      ],
      labels: ['billing', 'performance'],
    },
    {
      issuetype: storyType,
      priority: 'Medium',
      assignMe: true,
      summary: 'Export sprint release readiness metrics as CSV',
      description: [
        'Allow engineering managers to download live sprint audit scores as a clean CSV report for weekly release sign-off reviews.',
        'Acceptance Criteria: Given an authenticated Jira user, when clicking Export CSV, a valid UTF-8 file downloads with issue key, readiness score, and missing checks.',
        'QA Test Plan: Run unit tests for CSV escaping and verify download behavior in Chrome and Edge.',
      ],
      labels: ['analytics', 'shipguard-reviewed'],
    },
    {
      issuetype: taskType,
      priority: 'Low',
      assignMe: true,
      summary: 'Update Jira REST API v3 rate-limit documentation',
      description: [
        'Document updated burst quotas, retry-after backoff headers, and webhook idempotency keys for external developer integrations.',
        'Acceptance Criteria: All public API reference tables list updated limits and code samples pass lint.',
        'Testing & Verification: Verified markdown rendering and broken-link check on staging docs.',
      ],
      labels: ['docs', 'shipguard-reviewed'],
    },
  ];

  const createdKeys = [];
  for (const s of samples) {
    const fields = {
      project: { key: projectKey },
      summary: s.summary,
      issuetype: { name: s.issuetype },
      description: toAdfDoc(s.description),
      labels: s.labels,
    };
    if (s.assignMe && myAccountId) {
      fields.assignee = { id: myAccountId };
    }
    // Try with priority first; if project screen hides priority, retry without priority
    let res = await api.asUser().requestJira(route`/rest/api/3/issue`, {
      method: 'POST',
      headers: { Accept: 'application/json', 'Content-Type': 'application/json' },
      body: JSON.stringify({ fields: { ...fields, priority: { name: s.priority } } }),
    });
    if (!res.ok) {
      res = await api.asUser().requestJira(route`/rest/api/3/issue`, {
        method: 'POST',
        headers: { Accept: 'application/json', 'Content-Type': 'application/json' },
        body: JSON.stringify({ fields }),
      });
    }
    if (res.ok) {
      const created = await res.json();
      createdKeys.push(created.key);
    }
  }

  return {
    createdCount: createdKeys.length,
    createdKeys,
    message: `Created ${createdKeys.length} sample sprint issues (${createdKeys.join(', ')}) in ${projectKey}!`,
  };
});

export const handler = resolver.getDefinitions();

// =====================================================
// ROVO AGENT & ATLASSIAN MCP ACTION HANDLERS
// =====================================================
export async function auditProjectReadiness(payload) {
  const projectKey = payload?.projectKey || payload?.inputs?.projectKey;
  if (!projectKey) return { error: 'projectKey is required (e.g. PROJ).' };
  const issues = await fetchProjectIssues(projectKey);
  const report = auditProjectIssues(projectKey, issues);
  return {
    projectKey: report.projectKey,
    confidenceScore: report.confidenceScore,
    verdict: report.verdict,
    totalIssues: report.totalIssues,
    readyCount: report.readyCount,
    cautionCount: report.cautionCount,
    highRiskCount: report.highRiskCount,
    openHighBugs: report.openHighBugs,
    topContextGaps: report.missingContextTop,
    topAtRiskIssues: report.issues.slice(0, 8).map((it) => ({
      key: it.key,
      summary: it.summary,
      score: it.score,
      riskLevel: it.riskLevel,
      missing: it.missing,
    })),
  };
}

export async function auditIssueContext(payload) {
  const issueKey = payload?.issueKey || payload?.inputs?.issueKey;
  if (!issueKey) return { error: 'issueKey is required (e.g. PROJ-1).' };
  const issue = await fetchIssueByKey(issueKey);
  return auditSingleIssue(issue);
}

export async function autoEnrichIssue(payload) {
  const issueKey = payload?.issueKey || payload?.inputs?.issueKey;
  if (!issueKey) return { error: 'issueKey is required (e.g. PROJ-1).' };
  return enrichIssueInJira(issueKey);
}

export async function publishReleaseReport(payload) {
  const projectKey = payload?.projectKey || payload?.inputs?.projectKey;
  const spaceKey = payload?.spaceKey || payload?.inputs?.spaceKey;
  const releaseName = payload?.releaseName || payload?.inputs?.releaseName;
  if (!projectKey) return { error: 'projectKey is required (e.g. PROJ).' };
  return publishConfluenceReport(projectKey, spaceKey, releaseName);
}
