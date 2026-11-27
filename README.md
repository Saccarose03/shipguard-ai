# ShipGuard AI — Build with Context. Ship with Confidence.

> **Codegeist 2026 Submission** — Targeting **Software Teams (Main Category)** + **Best Rovo Agents** + **Best Atlassian MCP App**

**ShipGuard AI** is a 100% native serverless **Atlassian Forge** app for **Jira, Confluence, Rovo, and Atlassian MCP** that audits active release context in real time, closes missing Acceptance Criteria & QA gaps in one click, and publishes executive Release Readiness Reports directly to Confluence.

---

## Why ShipGuard AI?
Software teams rarely fail releases because of syntax errors — they fail because of **missing context**: Jira tickets without Acceptance Criteria, unowned tasks, undocumented edge cases, and stale high-priority bugs hiding inside a sprint.

ShipGuard AI turns scattered Jira context into a single live **Ship Confidence Score (0–100%)** right where developers, PMs, and AI agents already work:

1. **Jira Project Page (`ShipGuard Release Radar`):** Full sprint/project readiness dashboard with confidence meter, 4 KPI cards, filter tabs (`Needs Attention` / `All Issues` / `Ready to Ship`), 1-click **Auto-Fix Context**, and 1-click **Publish Release Report to Confluence**.
2. **Jira Issue Panel (`ShipGuard Context Check`):** Instant 6-signal readiness audit inside every Jira ticket with exact improvement tips and 1-click Acceptance Criteria & QA Checklist injection.
3. **Native Rovo Agent (`ShipGuard Copilot` via `rovo:agent` + `action`):** Ask Rovo naturally: *"Audit release readiness for my project"*, *"Add Acceptance Criteria to PROJ-3"*, or *"Publish a Release Report to Confluence"*.
4. **Atlassian MCP Server (`rovo:mcp`) + Open-Source `SKILL.md`:** Exposes all 4 Forge actions as standardized MCP tools so external AI coding agents (Claude, Cursor, Antigravity, Gemini CLI) can run pre-ship checks before pushing code! See [`skills/shipguard-release-gate/SKILL.md`](skills/shipguard-release-gate/SKILL.md).

---

## 6 Weighted Context Readiness Signals (0–100 pts)
| Signal | Weight | What ShipGuard Checks |
| :--- | :---: | :--- |
| Clear Context & Problem Statement | 25 pts | Non-trivial Jira description explaining scope & impact |
| Acceptance Criteria Defined | 25 pts | Explicit AC / Definition of Done / Given-When-Then / checklists |
| Assigned Engineering Owner | 15 pts | Explicit Jira assignee before release freeze |
| QA Verification & Edge-Case Plan | 15 pts | Test plan, verification steps, edge cases, or rollback notes |
| No Unresolved High-Priority Blocker | 10 pts | Flags open High/Highest bugs or blocker-labeled issues |
| Active & Scoped Summary | 10 pts | Clear summary (>=12 chars) and active updates within 14 days |

---

## Quick Start (Deploy to Your Atlassian Developer Site)

```bash
npm install
forge login
forge register
forge deploy -e production
forge install -e production
```

Run unit tests locally:
```bash
npm test
```

## License
MIT License — see [LICENSE](LICENSE).
