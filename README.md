# diq-web

Responsive React 19 + TypeScript + Vite analyst triage console and conversational **Case Copilot** for **DisputeIQ**.

## Workspace Architecture

- **Case Workspace**:
  - **Triage Queue** (`TriageQueueView`): Multi-tenant KPI strip, status/search filtering (`GET /api/v1/disputes?cursor=&limit=&state=&q=` with server-side cursor pagination and 150ms search debounce), multi-row checkboxes (`Select All Visible` + per-row), bulk toolbar (`Advance Selected to Awaiting Review` via `POST /api/v1/disputes/bulk-transition` with local fallback, `Export CSV`, and `Export JSON` audit export via `src/utils/auditExport.ts`), sortable **Amount** and **Deadline** columns (`aria-sort`), accessible SLA deadline badges (`✓ Closed`, `! Expired`, `▲ < 24h`, `◆ < 72h`, `● On Track`), scrollable case table with offset-triggered progressive loading and true server total count, and a sticky selected-case action footer (`Open Evidence IDP`, `Open Event Outbox & DLQ`, `Open AI Triage`).
  - **File Dispute** (`FileDisputeView`): Sample preset selector (`Load Sample Preset`) and width-capped (`960px`) validated chargeback intake form with live formatted USD preview beside `Amount (cents)` and `Ctrl+Enter` / `Cmd+Enter` submit shortcut.
  - **Evidence IDP Lab** (`EvidenceIdpView` + `EvidenceChecklistCard`): Single visible presigned file upload dropzone (`.diq-dropzone`, keeping `#evidence-file-upload` accessible via `.diq-sr-only`; `.txt`, `.csv`, `.json`, `.md`, `.pdf`, 5 MB max via `POST /api/v1/documents/presign` → `POST /api/v1/documents/upload`), sample document selector, hairline-divided reason-code **Evidence Completeness Checklist**, client/server Luhn PAN & PII masking (`****-****-****-1111`), and collapsible wrapped redacted text inspection.
  - **Events & DLQ** (`EventBackboneView`): Tabbed **Live Timeline** (SSE stream), **Transactional Outbox**, and **Dead Letter Queue** with failure simulation presets, mobile-wrapped DLQ rows, contained JSON payloads, and deterministic replay.
  - **AI Triage & Copilot** (`PolicyRagAndAiView` + `CaseCopilotPanel`): Tabbed **Triage & Draft Review** (2-column split at `>=1440px`, flattened card layout, reason-code **Evidence Completeness Checklist**, LangGraph4j execution, editable representment draft diffing with `Ctrl+Enter` / `Cmd+Enter` approval shortcut, persistent human review audits via `POST /api/v1/agent/recommendations/{id}/review`, **Promote Review to Rulebook** posting scrubbed paragraphs to `POST /api/v1/knowledge/sources`, **Download Network JSON** `cardnet-packet-1.0` & zero-dependency **Download PDF Packet** `%PDF-1.4` via `src/utils/representmentPacket.ts`, collapsible citations & 6-node execution trace) and **Case Copilot** (SSE streaming Q&A).
- **Platform**:
  - **Analytics & Recovery** (`AnalyticsDashboardView`): Tenant-scoped recovery KPIs in a responsive 5-col (`>=1440px`) / 3-col (`>=960px`) / 2-col (mobile) grid (Win/Recovery Rate %, Recovered USD, Open Exposure, AI Groundedness, Analyst Edit Rate), **LLM Monthly Token Budget** bar, semantic **SLA Urgency Summary**, and **State Breakdown** table with CSS proportion bars (`.diq-prop-bar`) backed by `GET /api/v1/disputes/analytics`, `GET /api/v1/agent/analytics`, and `GET /api/v1/tenants/current` with deterministic computed local fallbacks (`src/utils/analyticsFallbacks.ts`).
  - **Policy Rulebook** (`PolicyRulebookView`): Hybrid pgvector + BM25 RRF search, explicit empty state, bounded form density, and toggleable tenant playbook ingestion drawer.
  - **Quality & Resilience Lab** (`QualityAndResilienceView`): Tabbed **Golden AI Eval Gate** (`POST /api/v1/agent/evals/run` with `Include Reviewed Tenant Cases` toggle and `tabular-nums` alignment), **HITL Feedback Candidates** panel (`GET /api/v1/agent/feedback-candidates`, **Promote to Rulebook**, and **Export Eval Candidates** via `POST /api/v1/agent/evals/export-candidates`), and **Duplicate-Storm Lab** (`POST /api/v1/simulator/duplicate-storm`, capped at `720px`).
- **RBAC, OIDC PKCE, Theme & Keyboard Shortcuts**:
  - **RBAC & OIDC PKCE** (`src/utils/oidcAuth.ts`, `SidebarNav`, `CaseLifecycleStepper`): Active role switcher (`TEAM_LEAD` vs `DISPUTE_ANALYST`), `GET /api/v1/session` role hydration, optional Keycloak OIDC Authorization Code + PKCE sign-in/out (`VITE_KEYCLOAK_URL`, `VITE_KEYCLOAK_REALM`, `VITE_KEYCLOAK_CLIENT_ID`), and RBAC settlement guard disabling `Mark WON` / `Mark LOST` unless a supervisor role (`TEAM_LEAD`, `TENANT_ADMIN`, `PLATFORM_OPERATOR`) is active.
  - **Color Theme, Semantic Tokens & Keyboard Navigation**: Zero external font calls, WCAG AA semantic light/dark CSS tokens (`--diq-*-soft`, `--diq-surface-subtle`, `--diq-border-strong`), `prefers-reduced-motion: reduce` support, persistent `System` / `Light` / `Dark` theme preference (`diq-theme-preference` in `localStorage` synced to `data-theme`), and global keyboard shortcuts (`/` focuses queue search from any view, `j`/`k` steps through queue cases when focus is outside inputs).
- **Multi-Resolution & Mobile Support**: Nav-first sidebar with inline SVG lock icon, collapsible mobile drawer (`<960px`) with 2×2 KPI grid and static queue footer, plus fluid viewport breakpoints supporting mobile (`390×844`), narrow/tablet (`<960px`), laptop (`1280×800`), wide desktop (`>=1440px` 2-col AI triage & 5-col analytics KPIs), Full HD (`1920×1080`), 2K/WQXGA (`2560×1440`, `2560×1600`), and 4K UHD (`3840×2160`).

## Client-Side Routing & Favicon

- **Browser History Routing** (`src/utils/workspaceRouter.ts`): Deep-linkable per-view URLs with automatic `document.title` updates and `popstate` support (served via Nginx SPA fallback in `nginx.conf`):

  | Workspace View | Canonical Path | Fallback Path |
  | --- | --- | --- |
  | Triage Queue | `/queue` (normalized from `/`) | — |
  | File Dispute | `/file-dispute` | — |
  | Evidence IDP Lab | `/cases/:caseId/evidence` | `/evidence` |
  | Events & DLQ | `/cases/:caseId/events` | `/events` |
  | AI Triage & Copilot | `/cases/:caseId/ai-triage` | `/ai-triage` |
  | Analytics & Recovery | `/analytics` | — |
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
