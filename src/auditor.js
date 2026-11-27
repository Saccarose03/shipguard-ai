/**
 * ShipGuard AI — Deterministic Context-Aware Release Readiness Engine
 * Scores Jira issues & projects across 6 real-world engineering context signals.
 */

export function extractAdfText(node) {
  if (!node) return '';
  if (typeof node === 'string') return node;
  if (Array.isArray(node)) return node.map(extractAdfText).filter(Boolean).join(' ');
  if (typeof node === 'object') {
    const parts = [];
    if (typeof node.text === 'string') parts.push(node.text);
    if (Array.isArray(node.content)) parts.push(extractAdfText(node.content));
    return parts.filter(Boolean).join(' ').replace(/\s+/g, ' ').trim();
  }
  return '';
}

export function auditSingleIssue(issue, nowMs = Date.now()) {
  const fields = issue?.fields || {};
  const key = issue?.key || 'UNKNOWN';
  const summary = String(fields.summary || '').trim();
  const description = extractAdfText(fields.description);
  const commentsArr = fields.comment?.comments || [];
  const commentsText = commentsArr.map((c) => extractAdfText(c.body)).join(' ');
  const combinedText = `${description} ${commentsText}`.toLowerCase();

  const statusName = fields.status?.name || 'To Do';
  const statusCategory = (fields.status?.statusCategory?.key || '').toLowerCase();
  const isDone = statusCategory === 'done' || /done|closed|resolved/i.test(statusName);
  const issueType = fields.issuetype?.name || 'Task';
  const priorityName = fields.priority?.name || 'Medium';
  const isHighPriority = /highest|high|critical|blocker/i.test(priorityName);
  const assignee = fields.assignee?.displayName || null;
  const labels = Array.isArray(fields.labels) ? fields.labels : [];
  const hasReviewedLabel = labels.some((l) => /shipguard-reviewed/i.test(l));

  const updatedMs = fields.updated ? Date.parse(fields.updated) : nowMs;
  const daysSinceUpdate = Math.max(0, Math.floor((nowMs - (Number.isNaN(updatedMs) ? nowMs : updatedMs)) / 86400000));

  const checks = [];
  let score = 0;

  // 1. Context & Problem Description (25 pts)
  const hasDesc = description.length >= 45 || hasReviewedLabel;
  if (hasDesc) score += 25;
  checks.push({
    id: 'description',
    label: 'Clear Context & Problem Statement',
    passed: hasDesc,
    weight: 25,
    tip: hasDesc
      ? 'Description provides clear implementation context.'
      : 'Add at least 2 sentences explaining user impact, scope, and technical constraints.',
  });

  // 2. Acceptance Criteria / Definition of Done (25 pts)
  const hasAC =
    hasReviewedLabel ||
    /(acceptance criteria|given\s+.+when\s+.+then|definition of done|expected behavior|must support|success criteria|-\s*\[[ x]\])/i.test(
      combinedText
    );
  if (hasAC) score += 25;
  checks.push({
    id: 'acceptance_criteria',
    label: 'Acceptance Criteria Defined',
    passed: hasAC,
    weight: 25,
    tip: hasAC
      ? 'Acceptance Criteria detected in description or comments.'
      : 'Missing explicit Acceptance Criteria — risks scope creep and mismatched expectations.',
  });

  // 3. Clear Ownership (15 pts)
  const hasOwner = Boolean(assignee);
  if (hasOwner) score += 15;
  checks.push({
    id: 'owner',
    label: 'Assigned Engineering Owner',
    passed: hasOwner,
    weight: 15,
    tip: hasOwner ? `Owned by ${assignee}.` : 'Assign an explicit owner before release freeze.',
  });

  // 4. QA & Verification Plan (15 pts)
  const hasQA =
    hasReviewedLabel ||
    /(test plan|qa checklist|unit test|integration test|edge case|rollback|verify|verified|smoke test)/i.test(
      combinedText
    );
  if (hasQA) score += 15;
  checks.push({
    id: 'qa_plan',
    label: 'QA Verification & Edge-Case Plan',
    passed: hasQA,
    weight: 15,
    tip: hasQA
      ? 'Verification steps or QA checklist present.'
      : 'Document how to verify this change plus key edge cases & rollback path.',
  });

  // 5. High-Risk Blocker Exposure (10 pts)
  const isOpenHighBug = !isDone && isHighPriority && (/bug|incident/i.test(issueType) || labels.some((l) => /blocker/i.test(l)));
  const riskClear = !isOpenHighBug;
  if (riskClear) score += 10;
  checks.push({
    id: 'blocker_risk',
    label: 'No Unresolved High-Priority Blocker',
    passed: riskClear,
    weight: 10,
    tip: riskClear
      ? 'No high-severity release blocker detected.'
      : `High-priority ${issueType} is still "${statusName}" — resolve or explicitly defer before shipping.`,
  });

  // 6. Summary Clarity & Freshness (10 pts)
  const freshAndClear = summary.length >= 12 && (isDone || daysSinceUpdate <= 14);
  if (freshAndClear) score += 10;
  checks.push({
    id: 'hygiene',
    label: 'Active & Scoped Summary',
    passed: freshAndClear,
    weight: 10,
    tip: freshAndClear
      ? `Updated ${daysSinceUpdate}d ago with clear summary.`
      : summary.length < 12
        ? 'Summary is too vague — rewrite with clear action & target component.'
        : `Stale ticket (${daysSinceUpdate} days without update) — confirm if still in release scope.`,
  });

  const missing = checks.filter((c) => !c.passed).map((c) => c.label);
  const riskLevel = isOpenHighBug || score < 55 ? 'HIGH' : score < 80 ? 'MEDIUM' : 'READY';

  return {
    key,
    summary,
    issueType,
    status: statusName,
    isDone,
    priority: priorityName,
    assignee: assignee || 'Unassigned',
    daysSinceUpdate,
    labels,
    score,
    riskLevel,
    isOpenHighBug,
    missingCount: missing.length,
    missing,
    checks,
  };
}

export function auditProjectIssues(projectKey, issues) {
  const audited = (issues || []).map((it) => auditSingleIssue(it));
  const total = audited.length;

  if (total === 0) {
    return {
      projectKey,
      totalIssues: 0,
      confidenceScore: 100,
      verdict: 'NO ACTIVE ISSUES',
      verdictTone: 'default',
      readyCount: 0,
      cautionCount: 0,
      highRiskCount: 0,
      openHighBugs: 0,
      missingContextTop: [],
      issues: [],
      auditedAt: new Date().toISOString(),
    };
  }

  const avgScore = Math.round(audited.reduce((acc, it) => acc + it.score, 0) / total);
  const openHighBugs = audited.filter((it) => it.isOpenHighBug).length;
  // Penalize confidence score slightly for every open High-priority bug/blocker
  const confidenceScore = Math.max(0, Math.min(100, avgScore - openHighBugs * 8));

  const readyCount = audited.filter((it) => it.riskLevel === 'READY').length;
  const cautionCount = audited.filter((it) => it.riskLevel === 'MEDIUM').length;
  const highRiskCount = audited.filter((it) => it.riskLevel === 'HIGH').length;

  let verdict = 'READY TO SHIP';
  let verdictTone = 'success';
  if (confidenceScore < 60 || openHighBugs >= 2) {
    verdict = 'HOLD RELEASE — FIX BLOCKERS';
    verdictTone = 'removed';
  } else if (confidenceScore < 80 || openHighBugs === 1) {
    verdict = 'SHIP WITH CAUTION';
    verdictTone = 'moved';
  }

  // Tally most common missing context categories across the project
  const gapCounts = {};
  for (const it of audited) {
    for (const m of it.missing) {
      gapCounts[m] = (gapCounts[m] || 0) + 1;
    }
  }
  const missingContextTop = Object.entries(gapCounts)
    .sort((a, b) => b[1] - a[1])
    .slice(0, 4)
    .map(([label, count]) => ({ label, count }));

  // Sort highest-risk issues first so teams see blockers immediately
  audited.sort((a, b) => a.score - b.score);

  return {
    projectKey,
    totalIssues: total,
    confidenceScore,
    verdict,
    verdictTone,
    readyCount,
    cautionCount,
    highRiskCount,
    openHighBugs,
    missingContextTop,
    issues: audited,
    auditedAt: new Date().toISOString(),
  };
}

export function buildEnrichmentAdfComment(audit) {
  const isBug = /bug|incident/i.test(audit.issueType);
  const acItems = isBug
    ? [
        `Root cause of "${audit.summary}" is identified and documented.`,
        'Fix resolves the defect without introducing regressions in adjacent workflows.',
        'Automated regression test added covering the exact reproduction steps.',
      ]
    : [
        `Core capability for "${audit.summary}" works end-to-end as specified.`,
        'Error states, empty states, and permission boundaries are handled gracefully.',
        'User-facing copy, telemetry, and documentation are updated before release.',
      ];

  const qaItems = [
    'Verified locally and in staging against happy-path & edge-case inputs.',
    'Checked performance, security scopes, and mobile/responsive layout.',
    'Confirmed clean rollback plan in case of post-release anomaly.',
  ];

  const bulletList = (items) => ({
    type: 'bulletList',
    content: items.map((txt) => ({
      type: 'listItem',
      content: [{ type: 'paragraph', content: [{ type: 'text', text: txt }] }],
    })),
  });

  return {
    type: 'doc',
    version: 1,
    content: [
      {
        type: 'heading',
        attrs: { level: 3 },
        content: [{ type: 'text', text: 'ShipGuard AI — Release Context & QA Checklist' }],
      },
      {
        type: 'paragraph',
        content: [
          {
            type: 'text',
            text: `Auto-generated to close ${audit.missingCount} context gap(s) for ${audit.key} (Previous readiness: ${audit.score}%).`,
          },
        ],
      },
      {
        type: 'heading',
        attrs: { level: 4 },
        content: [{ type: 'text', text: 'Acceptance Criteria (Definition of Done)' }],
      },
      bulletList(acItems),
      {
        type: 'heading',
        attrs: { level: 4 },
        content: [{ type: 'text', text: 'QA Verification & Rollback Plan' }],
      },
      bulletList(qaItems),
    ],
  };
}

export function buildConfluenceStorageHtml(report, releaseName) {
  const esc = (s) =>
    String(s || '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;');

  const rows = report.issues
    .slice(0, 30)
    .map(
      (it) => `<tr>
        <td><strong>${esc(it.key)}</strong></td>
        <td>${esc(it.summary)}</td>
        <td>${esc(it.status)}</td>
        <td>${esc(it.assignee)}</td>
        <td><strong>${it.score}%</strong> (${esc(it.riskLevel)})</td>
        <td>${esc(it.missing.join(', ') || 'All checks passed')}</td>
      </tr>`
    )
    .join('\n');

  const gapsHtml = report.missingContextTop.length
    ? `<ul>${report.missingContextTop
        .map((g) => `<li><strong>${esc(g.label)}</strong>: flagged on ${g.count} issue(s)</li>`)
        .join('')}</ul>`
    : '<p>No systemic context gaps detected — excellent team hygiene!</p>';

  return `
    <h2>Executive Release Summary — ${esc(releaseName)}</h2>
    <table>
      <tbody>
        <tr><th>Jira Project</th><td>${esc(report.projectKey)}</td><th>Ship Confidence Score</th><td><strong>${report.confidenceScore}%</strong></td></tr>
        <tr><th>Release Verdict</th><td><strong>${esc(report.verdict)}</strong></td><th>Issues Audited</th><td>${report.totalIssues}</td></tr>
        <tr><th>Ready to Ship</th><td>${report.readyCount}</td><th>High-Risk / Open Blockers</th><td>${report.highRiskCount} (${report.openHighBugs} high-priority bugs)</td></tr>
      </tbody>
    </table>
    <h3>Top Context Gaps Detected</h3>
    ${gapsHtml}
    <h3>Issue-by-Issue Readiness Matrix</h3>
    <table>
      <thead>
        <tr>
          <th>Key</th><th>Summary</th><th>Status</th><th>Owner</th><th>Readiness</th><th>Missing Context</th>
        </tr>
      </thead>
      <tbody>
        ${rows}
      </tbody>
    </table>
    <p><em>Generated automatically by ShipGuard AI for Codegeist 2026 — Build with context. Ship with confidence.</em></p>
  `.trim();
}
