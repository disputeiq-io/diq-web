# DisputeIQ Option 1 UI Declutter & Playwright E2E Implementation Plan

> **Architecture Choice:** Option 1 — Split **Policy Rulebook** into a dedicated **Platform** sidebar section (`policy-rulebook`) separate from per-case review, while refactoring every workspace page into focused tabs, collapsible disclosures, and clean preset dropdowns.
> **Tech Stack:** React 19 + TypeScript (strict) + Vite + Vitest + Testing Library (`diq-web`); Playwright + TypeScript + k6 (`diq-e2e`).

---

## Scope & Guardrails

- Follow `superpowers:test-driven-development`: write failing Vitest assertions first (**RED**), implement minimal code (**GREEN**), then refactor and verify lint/typecheck/format/build.
- Preserve accessibility (`jsx-a11y/strict`) and keep a single `role="status"` landmark for the sidebar Istio badge (`App.test.tsx`).
- Maintain `diq-web` build context on `main` (required by `diq-infra/docker/docker-compose.stack.yml`).
- Synthetic test data only (e.g., `4111-****-****-1111`); zero real PANs/PII.

---

## Part 1 — `diq-web` Decluttered UI Refactor (Option 1)

### Task 1: Sidebar Section Grouping, `'policy-rulebook'` Route, CSS Utilities & Case-Scoped Stepper
- **`src/types/dispute.ts`**: Add `'policy-rulebook'` to `WorkspaceSection`.
- **`src/index.css`**: Add shared subtle card, disclosure, tablist, and badge utility classes compatible with light/dark surfaces.
- **`src/components/SidebarNav.tsx`**:
  - Group navigation into **Case Workspace** (`Dispute Queue`, `File Dispute`, `Evidence IDP`, `Events & DLQ`, `AI Triage & Copilot`) and **Platform** (`Policy Rulebook`, `Quality & Resilience`).
  - Keep existing accessible button labels/prefixes (`AI Triage`, `Quality & Resilience`, etc.) and keep `role="status"` strictly on the Istio Ambient mTLS badge.
- **`src/components/CaseLifecycleStepper.tsx`** & **`src/App.tsx`**:
  - Render `CaseLifecycleStepper` only on case-scoped routes (`evidence-idp`, `events-dlq`, `ai-triage`) when a dispute is selected — hide it on `queue`, `file-dispute`, `policy-rulebook`, and `evals-resilience`.
  - Add a compact 1-line summary header with stage pills and direct action button (`Advance to Awaiting Review`, `Mark WON`, `Mark LOST`).

### Task 2: Extract `TriageQueueView.tsx` & `FileDisputeView.tsx`
- **`src/components/TriageQueueView.tsx`**:
  - Extract inline queue JSX from `App.tsx`.
  - Add concise top KPI strip (Total, Open/Triage, Awaiting Review, Total Exposure), search + status filter `<select>`, and concise queue table rows showing external reference (clickable button), merchant, amount, state badge, and `Review Case` button.
- **`src/components/FileDisputeView.tsx`**:
  - Extract inline File Dispute form from `App.tsx`.
  - Replace preset button cluster with a clean `Load Sample Preset...` `<select>` dropdown (`DISPUTE_FILING_PRESETS`) + clean single-column form (`#ext-ref`, `#merchant-name`, `#claim-text`, amount/currency/reason/tenant hints, `Submit Dispute`).

### Task 3: Split `PolicyRulebookView.tsx` (Option 1) & Tabbed `PolicyRagAndAiView.tsx`
- **`src/components/PolicyRulebookView.tsx`** (new dedicated **Platform** page):
  - Compact header with `+ Ingest Tenant Playbook` toggle button opening a clean `<details>`/collapsible drawer (`#new-rule-code`, `#new-rule-reason`, `#new-rule-title`, `#new-rule-content`, `Ingest Tenant Policy Chunk`).
  - Hybrid BM25 + pgvector search bar (`#rag-search-input`, `#rag-reason-filter`, `Search Rulebook`, quick query dropdown/chips).
  - Expandable rulebook result cards showing rule code, title, similarity/RRF score (`typeof chunk.rrfScore === 'number'`), and collapsible excerpt (`<details>`).
- **`src/components/PolicyRagAndAiView.tsx`** & **`src/components/CaseCopilotPanel.tsx`**:
  - Refactor `AI Triage & Copilot` into a clean 2-tab panel (`role="tablist"`):
    1. **Triage & Draft Review** (`role="tab"`): 1-line AI recommendation banner + `Run LangGraph4j Triage` button, clean editable `#representment-draft-editor`, decision footer (`Advance Case to Awaiting Review` warning when needed, `Approve & Submit Representment`, `Accept Liability`), and collapsed `<details>` accordions for **Policy Citations**, **6-Node LangGraph Trace**, and **Analyst Feedback Audit**.
    2. **Case Copilot** (`role="tab"`): Renders `<CaseCopilotPanel />` with compact starter prompt chips, streaming answer transcript, `#copilot-question-input`, and `Ask Copilot`.

### Task 4: Compact `EvidenceIdpView.tsx`, Tabbed `EventBackboneView.tsx` & Tabbed `QualityAndResilienceView.tsx`
- **`src/components/EvidenceIdpView.tsx`**:
  - Replace 5-button preset wall with `Load Sample Document...` `<select>` + quick `Load Sample Receipt` action.
  - Keep `#doc-type`, `#doc-filename`, `#doc-raw-text`, `Extract & Redact Evidence`, and Redacted Evidence Vault cards where raw redacted `<pre>` text is collapsed inside `<details><summary>Show Redacted Text</summary>...</details>` while keeping visible PAN-redaction summary (`****-****-****-1111`).
- **`src/components/EventBackboneView.tsx`**:
  - Replace 3 stacked panels with 3 ARIA tabs (`Live Timeline`, `Transactional Outbox`, `Dead Letter Queue`), `Send Live SSE Notification`, and a `Simulate Failure` `<select>` + `Trigger Failure` button.
- **`src/components/QualityAndResilienceView.tsx`**:
  - Replace stacked Eval + Storm walls with 2 ARIA tabs (`Golden AI Eval Gate` and `Duplicate-Storm Lab`), concise pass/fail Gate banner (`Gate: PASSED`), collapsible per-case eval breakdown, and storm preset dropdown + `Launch Duplicate Storm` (`ZERO DUPLICATES VERIFIED`).
- **`src/App.tsx`**:
  - Wire `activeSection === 'policy-rulebook'`, `TriageQueueView`, `FileDisputeView`, and updated props cleanly with zero unused state.

### Task 5: Full Verification & Superpowers Code Review (`diq-web`)
- Run `npm run format`, `npm run lint`, `npm run format:check`, `npm run typecheck`, `npm run test`, `npm run build` in `D:\Projects\disputeiq\diq-web`.
- Commit cleanly on `main` (`Refs: DIQ-430`).
- Dispatch fresh `self` code-reviewer subagent (`requesting-code-review`) to audit diff and fix any Critical/Important issues via TDD.

---

## Part 2 — `diq-e2e` Automated End-to-End Suite

### Task 6: Scaffold & Implement `diq-e2e`
- `D:\Projects\disputeiq\diq-e2e\package.json`, `tsconfig.json`, `playwright.config.ts`.
- `playwright/fixtures/appFixture.ts`: page errors, browser `console.error`, and unexpected `/api/` HTTP 404/5xx assertions (per-test opt-out only if explicitly testing an error scenario).
- Page Objects under `playwright/pages/`: `SidebarPage.ts`, `QueuePage.ts`, `FileDisputePage.ts`, `EvidenceIdpPage.ts`, `EventsDlqPage.ts`, `PolicyRulebookPage.ts`, `AiTriagePage.ts`, `QualityLabPage.ts`.
- 8 Playwright E2E specs (`playwright/tests/01-navigation-and-seed-health.spec.ts` through `08-quality-evals-and-duplicate-storm.spec.ts`).
- `k6/duplicate-storm-load.js` + `scripts/run-e2e.ps1` + updated `README.md`.
- Verify `npx tsc --noEmit` and `npx playwright test --list`, then commit `diq-e2e` (`Refs: DIQ-430`).

### Task 7: Kubernetes Redeploy & Live E2E Execution
- Check `kubectl --context rancher-desktop get nodes`.
- If Rancher Desktop K8s is running: deploy via `deploy-k8s.ps1 -Build -Seed`, run `npx playwright test` live against `http://localhost:5173`.
- If Rancher Desktop K8s is stopped: run offline Playwright smoke against `vite preview` (explicitly scope-reported) and report exact K8s rollout & live E2E commands to run once Rancher Desktop is started.
