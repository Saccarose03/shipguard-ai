---
name: shipguard-release-gate
description: Pre-release context verification skill for external AI coding agents connected to ShipGuard AI via Atlassian MCP (`rovo:mcp`). Use before merging a PR, cutting a release branch, or shipping a Jira sprint to verify Ship Confidence Score, fix missing Acceptance Criteria, and publish a Confluence Release Report.
---

# ShipGuard Release Gate Skill (Atlassian MCP)

When the user asks to check release readiness, verify Jira ticket context before shipping, or publish sprint release notes, use the **ShipGuard AI** MCP tools exposed through the Atlassian Remote MCP Server:

## Available MCP Tools
1. **`audit-project-readiness`** (`projectKey`)
   - Scans active Jira issues in the target project and returns the live **Ship Confidence Score (0–100%)**, release verdict (`READY TO SHIP`, `SHIP WITH CAUTION`, or `HOLD RELEASE — FIX BLOCKERS`), open high-priority bug count, and top context gaps.
2. **`audit-issue-context`** (`issueKey`)
   - Deep-audits a single Jira ticket across 6 engineering readiness criteria (Description, Acceptance Criteria, Assigned Owner, QA Verification Plan, Blocker Risk, and Freshness).
3. **`auto-enrich-issue`** (`issueKey`)
   - Automatically adds a structured Acceptance Criteria & QA Verification Checklist comment and applies the `shipguard-reviewed` label to close missing context gaps.
4. **`publish-release-report`** (`projectKey`, optional `spaceKey`, optional `releaseName`)
   - Generates and publishes an executive **Release Readiness Report** page directly into Confluence.

## Recommended Pre-Ship Workflow
1. Call `audit-project-readiness` for the project being released.
2. If `confidenceScore < 80` or `openHighBugs > 0`, list the highest-risk tickets to the developer and offer to run `auto-enrich-issue` on tickets missing Acceptance Criteria or QA plans.
3. Once `confidenceScore >= 80`, call `publish-release-report` to create a permanent Confluence sign-off artifact and share the page title and verdict with the user.
