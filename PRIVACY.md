# Privacy Policy — ShipGuard AI

**Last updated:** November 27, 2026

ShipGuard AI is a **Runs on Atlassian** Forge application built for Jira, Confluence, Rovo, and Atlassian MCP.

## 1. Data Handling & Storage
- **Zero External Storage or Data Egress:** ShipGuard AI runs 100% inside Atlassian Forge infrastructure. It does **not** send, copy, cache, or store any Jira issue data, Confluence content, or personal user data on any external third-party servers.
- **In-Request Processing Only:** When a user opens ShipGuard AI, triggers an audit, enriches an issue, or invokes a Rovo/MCP action, data is read via Atlassian's official REST APIs using the acting user's permissions (`api.asUser()`) and processed strictly in memory during that request.
- **No Personal Data Stored:** ShipGuard AI does not store Atlassian Account IDs, emails, or personal user profiles outside of Atlassian's native Jira/Confluence fields modified directly at the user's explicit request (such as posting a comment or assigning an issue).

## 2. Permissions Used
ShipGuard AI requests only the minimum scopes needed for its features:
- `read:jira-work`, `read:jira-user`, `write:jira-work` — to audit Jira issues, post Acceptance Criteria/QA checklists, apply labels, and assign owners on user request.
- `read:space:confluence`, `read:page:confluence`, `write:page:confluence` — to list spaces and publish Release Readiness Reports to Confluence on user request.

## 3. Contact
For questions or support, please open an issue on the public GitHub repository or email `3rr0r40333@gmail.com`.
