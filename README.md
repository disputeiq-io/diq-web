# diq-web

Responsive React 19 + TypeScript + Vite analyst triage console and conversational **Case Copilot** for **DisputeIQ**.

## Workspace Architecture

- **Case Workspace**:
  - **Triage Queue** (`TriageQueueView`): Multi-tenant KPI strip, status/search filtering (`GET /api/v1/disputes?cursor=&limit=&state=&q=` with server-side cursor pagination and 150ms search debounce), sortable **Amount** and **Deadline** columns (`aria-sort`), accessible SLA deadline badges (`✓ Closed`, `! Expired`, `▲ < 24h`, `◆ < 72h`, `● On Track`), scrollable case table with offset-triggered progressive loading and true server total count, and a sticky selected-case action footer (`Open Evidence IDP`, `Open Event Outbox & DLQ`, `Open AI Triage`).
  - **File Dispute** (`FileDisputeView`): Sample preset selector (`Load Sample Preset`) and validated chargeback intake form.
  - **Evidence IDP Lab** (`EvidenceIdpView` + `EvidenceChecklistCard`): Presigned file upload & dropzone (`.txt`, `.csv`, `.json`, `.md`, `.pdf`, 5 MB max via `POST /api/v1/documents/presign` → `POST /api/v1/documents/upload`), sample document selector, reason-code **Evidence Completeness Checklist**, client/server Luhn PAN & PII masking (`****-****-****-1111`), and collapsible redacted text inspection.
  - **Events & DLQ** (`EventBackboneView`): Tabbed **Live Timeline** (SSE stream), **Transactional Outbox**, and **Dead Letter Queue** with failure simulation presets and deterministic replay.
  - **AI Triage & Copilot** (`PolicyRagAndAiView` + `CaseCopilotPanel`): Tabbed **Triage & Draft Review** (reason-code **Evidence Completeness Checklist**, LangGraph4j execution, editable representment draft diffing, persistent human review audits via `POST /api/v1/agent/recommendations/{id}/review` hydrated across reloads, collapsible citations & 6-node execution trace) and **Case Copilot** (SSE streaming Q&A).
- **Platform**:
  - **Policy Rulebook** (`PolicyRulebookView`): Hybrid pgvector + BM25 RRF search and toggleable tenant playbook ingestion drawer.
  - **Quality & Resilience Lab** (`QualityAndResilienceView`): Tabbed **Golden AI Eval Gate** (`POST /api/v1/agent/evals/run`) and **Duplicate-Storm Lab** (`POST /api/v1/simulator/duplicate-storm`).
- **RBAC, OIDC PKCE, Theme & Keyboard Shortcuts**:
  - **RBAC & OIDC PKCE** (`src/utils/oidcAuth.ts`, `SidebarNav`, `CaseLifecycleStepper`): Active role switcher (`TEAM_LEAD` vs `DISPUTE_ANALYST`), `GET /api/v1/session` role hydration, optional Keycloak OIDC Authorization Code + PKCE sign-in/out (`VITE_KEYCLOAK_URL`, `VITE_KEYCLOAK_REALM`, `VITE_KEYCLOAK_CLIENT_ID`), and RBAC settlement guard disabling `Mark WON` / `Mark LOST` unless a supervisor role (`TEAM_LEAD`, `TENANT_ADMIN`, `PLATFORM_OPERATOR`) is active.
  - **Color Theme & Keyboard Navigation**: Persistent `System` / `Light` / `Dark` theme preference (`diq-theme-preference` in `localStorage` synced to `data-theme`) and global keyboard shortcuts (`/` focuses queue search from any view, `j`/`k` steps through queue cases when focus is outside inputs).
- **Multi-Resolution Support**: Fluid CSS layout and viewport breakpoints supporting narrow/tablet (`<960px`), laptop (`1280×800`), Full HD (`1920×1080`), 2K/WQXGA (`2560×1440`, `2560×1600`), and 4K UHD (`3840×2160`).

## Client-Side Routing & Favicon

- **Browser History Routing** (`src/utils/workspaceRouter.ts`): Deep-linkable per-view URLs with automatic `document.title` updates and `popstate` support (served via Nginx SPA fallback in `nginx.conf`):

  | Workspace View | Canonical Path | Fallback Path |
  | --- | --- | --- |
  | Triage Queue | `/queue` (normalized from `/`) | — |
  | File Dispute | `/file-dispute` | — |
  | Evidence IDP Lab | `/cases/:caseId/evidence` | `/evidence` |
  | Events & DLQ | `/cases/:caseId/events` | `/events` |
  | AI Triage & Copilot | `/cases/:caseId/ai-triage` | `/ai-triage` |
  | Policy Rulebook | `/policy-rulebook` | — |
  | Quality & Resilience Lab | `/quality-lab` | — |

- **SVG Favicon**: Served from `/favicon.svg` (`public/favicon.svg`) and linked in `index.html`.

## Local Development & Verification

```powershell
Set-Location D:\Projects\disputeiq\diq-web
npm install
npm run format:check
npm run lint
npm run typecheck
npm run test
npm run build
```

Run standalone UI (`npm run dev` on `http://localhost:5173`, automatically falls back to deterministic local seed data if no gateway is running) or via the full Docker/Kubernetes stack in [`diq-infra`](https://github.com/disputeiq-io/diq-infra).
