import { useState } from 'react';

import type {
  AnalystRole,
  DisputeCase,
  SseConnectionState,
  TenantSession,
  ThemePreference,
  WorkspaceSection,
} from '../types/dispute';

export interface SidebarNavProps {
  readonly serviceName: string;
  readonly activeSection: WorkspaceSection;
  readonly activeSession: TenantSession;
  readonly tenantSessions: readonly TenantSession[];
  readonly tenantDisputes: readonly DisputeCase[];
  readonly selectedDispute: DisputeCase | undefined;
  readonly backendMode: 'local-seed' | 'gateway-live';
  readonly sseStatus: SseConnectionState;
  readonly livePushCount: number;
  readonly evidenceCount: number;
  readonly dlqCount: number;
  readonly knowledgeCount: number;
  readonly totalDisputesCount?: number | null;
  readonly activeRole?: AnalystRole;
  readonly onSelectRole?: (role: AnalystRole) => void;
  readonly themePreference?: ThemePreference;
  readonly onSelectTheme?: (theme: ThemePreference) => void;
  readonly oidcConfigured?: boolean;
  readonly oidcSignedIn?: boolean;
  readonly onOidcLogin?: () => void;
  readonly onOidcLogout?: () => void;
  readonly sessionRoles?: readonly string[];
  readonly onSelectSection: (section: WorkspaceSection) => void;
  readonly onSelectTenant: (tenantId: string) => void;
  readonly onSelectCase: (caseId: string) => void;
}

interface NavItemConfig {
  readonly id: WorkspaceSection;
  readonly label: string;
  readonly subtitle: string;
  readonly badge: string;
}

export function SidebarNav({
  serviceName,
  activeSection,
  activeSession,
  tenantSessions,
  tenantDisputes,
  selectedDispute,
  backendMode,
  sseStatus,
  livePushCount,
  evidenceCount,
  dlqCount,
  knowledgeCount,
  totalDisputesCount = null,
  activeRole = 'TEAM_LEAD',
  onSelectRole,
  themePreference = 'system',
  onSelectTheme,
  oidcConfigured = false,
  oidcSignedIn = false,
  onOidcLogin,
  onOidcLogout,
  sessionRoles,
  onSelectSection,
  onSelectTenant,
  onSelectCase,
}: SidebarNavProps) {
  const [isDrawerOpen, setIsDrawerOpen] = useState(false);

  const effectiveRolesLabel =
    sessionRoles !== undefined && sessionRoles.length > 0 ? sessionRoles.join(', ') : activeRole;
  const themeOptions: readonly { readonly value: ThemePreference; readonly label: string }[] = [
    { value: 'system', label: 'System' },
    { value: 'light', label: 'Light' },
    { value: 'dark', label: 'Dark' },
  ];
  const caseNavItems: readonly NavItemConfig[] = [
    {
      id: 'queue',
      label: 'Triage Queue',
      subtitle: 'Filter & select cases',
      badge: String(totalDisputesCount ?? tenantDisputes.length),
    },
    {
      id: 'file-dispute',
      label: 'File Dispute',
      subtitle: 'Intake & presets',
      badge: 'New',
    },
    {
      id: 'evidence-idp',
      label: 'Evidence IDP Lab',
      subtitle: 'OCR & PAN/PII redaction',
      badge: String(evidenceCount),
    },
    {
      id: 'events-dlq',
      label: 'Events & DLQ',
      subtitle: 'Outbox, SSE & replay',
      badge: dlqCount > 0 ? `${String(dlqCount)} DLQ` : 'Clean',
    },
    {
      id: 'ai-triage',
      label: 'AI Triage & Copilot',
      subtitle: 'Draft review & Copilot',
      badge: 'AI',
    },
  ];

  const platformNavItems: readonly NavItemConfig[] = [
    {
      id: 'analytics',
      label: 'Analytics & Recovery',
      subtitle: 'KPIs, SLA & token budget',
      badge: 'KPI',
    },
    {
      id: 'policy-rulebook',
      label: 'Policy Rulebook',
      subtitle: 'Hybrid RAG & playbooks',
      badge: `${String(knowledgeCount)} Rules`,
    },
    {
      id: 'evals-resilience',
      label: 'Quality & Resilience Lab',
      subtitle: 'CI Evals & Storm Lab',
      badge: 'Lab',
    },
  ];

  const renderNavGroup = (groupTitle: string, items: readonly NavItemConfig[]) => (
    <div className="diq-nav-group">
      <div className="diq-nav-group-label">{groupTitle}</div>
      {items.map((item) => {
        const isCurrent = activeSection === item.id;
        return (
          <button
            key={item.id}
            type="button"
            className="diq-nav-btn"
            aria-current={isCurrent ? 'page' : undefined}
            onClick={() => {
              onSelectSection(item.id);
              setIsDrawerOpen(false);
            }}
          >
            <div className="diq-nav-btn-text">
              <div className="diq-nav-btn-label">{item.label}</div>
              <div className="diq-nav-btn-subtitle">{item.subtitle}</div>
            </div>
            <span className="diq-nav-btn-badge">{item.badge}</span>
          </button>
        );
      })}
    </div>
  );

  return (
    <aside
      aria-label="Workspace Sidebar"
      className="diq-sidebar"
      data-drawer-open={isDrawerOpen ? 'true' : 'false'}
    >
      <div className="diq-sidebar-header">
        <div className="diq-sidebar-brand-row">
          <h1 className="diq-sidebar-brand">{serviceName}</h1>
          <div className="diq-sidebar-brand-actions">
            <span className="diq-sidebar-mode-pill">
              {backendMode === 'gateway-live' ? 'Gateway API' : 'Local Seed'}
            </span>
            <button
              type="button"
              className="diq-sidebar-toggle"
              aria-expanded={isDrawerOpen}
              aria-controls="workspace-sidebar-drawer"
              aria-label="Toggle workspace navigation"
              onClick={() => {
                setIsDrawerOpen((prev) => !prev);
              }}
            >
              <svg
                width="14"
                height="14"
                viewBox="0 0 16 16"
                fill="none"
                stroke="currentColor"
                strokeWidth="1.75"
                strokeLinecap="round"
                aria-hidden="true"
              >
                {isDrawerOpen ? (
                  <path d="M3.5 3.5l9 9M12.5 3.5l-9 9" />
                ) : (
                  <path d="M2.5 4h11M2.5 8h11M2.5 12h11" />
                )}
              </svg>
              <span>{isDrawerOpen ? 'Close' : 'Menu'}</span>
            </button>
          </div>
        </div>
        <p className="diq-sidebar-meta">
          {activeSession.analystEmail} ({effectiveRolesLabel})
        </p>
        {oidcConfigured ? (
          <div className="diq-sidebar-oidc">
            {oidcSignedIn ? (
              <button
                type="button"
                className="diq-btn diq-btn-sm diq-btn-block"
                onClick={() => {
                  onOidcLogout?.();
                }}
              >
                Sign Out (OIDC)
              </button>
            ) : (
              <button
                type="button"
                className="diq-btn diq-btn-sm diq-btn-block"
                onClick={() => {
                  onOidcLogin?.();
                }}
              >
                Sign In (OIDC)
              </button>
            )}
          </div>
        ) : null}
      </div>

      <div id="workspace-sidebar-drawer" className="diq-sidebar-body">
        <div className="diq-sidebar-status-stack">
          <div role="status" className="diq-sidebar-status-pill">
            <svg
              className="diq-sidebar-lock-icon"
              width="13"
              height="13"
              viewBox="0 0 16 16"
              fill="none"
              stroke="currentColor"
              strokeWidth="1.6"
              strokeLinecap="round"
              strokeLinejoin="round"
              aria-hidden="true"
            >
              <rect x="3" y="7" width="10" height="7" rx="1.5" />
              <path d="M5 7V5a3 3 0 0 1 6 0v2" />
            </svg>
            <span>Istio Ambient mTLS: STRICT</span>
          </div>

          <div
            aria-live="polite"
            className="diq-sidebar-status-pill"
            data-tone={sseStatus === 'connected' ? 'success' : 'muted'}
          >
            {sseStatus === 'connected'
              ? `● Live SSE: Connected (${String(livePushCount)} pushed)`
              : sseStatus === 'connecting'
                ? '◐ Live SSE: Connecting...'
                : '○ SSE: Local Mode'}
          </div>
        </div>

        <nav aria-label="Primary Workspace Navigation" className="diq-sidebar-nav">
          {renderNavGroup('Case Workspace', caseNavItems)}
          {renderNavGroup('Platform', platformNavItems)}
        </nav>

        <div className="diq-sidebar-controls">
          <div>
            <label htmlFor="tenant-select" className="diq-field-label">
              Active Tenant
            </label>
            <select
              id="tenant-select"
              className="diq-select"
              value={activeSession.tenantId}
              onChange={(e) => {
                onSelectTenant(e.target.value);
              }}
            >
              {tenantSessions.map((session) => (
                <option key={session.tenantId} value={session.tenantId}>
                  {session.tenantName}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label htmlFor="role-select" className="diq-field-label">
              Active Role
            </label>
            <select
              id="role-select"
              className="diq-select"
              value={activeRole}
              onChange={(e) => {
                onSelectRole?.(e.target.value as AnalystRole);
              }}
            >
              <option value="TEAM_LEAD">Team Lead (Full Settlement)</option>
              <option value="DISPUTE_ANALYST">Analyst (Triage Only)</option>
            </select>
          </div>

          <fieldset aria-label="Color Theme" className="diq-sidebar-fieldset">
            <legend className="diq-sidebar-legend">Color Theme</legend>
            <div className="diq-theme-row">
              {themeOptions.map((opt) => (
                <button
                  key={opt.value}
                  type="button"
                  className="diq-theme-btn"
                  aria-pressed={themePreference === opt.value}
                  onClick={() => {
                    onSelectTheme?.(opt.value);
                  }}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          </fieldset>

          <div>
            <label htmlFor="active-case-select" className="diq-field-label">
              Active Case Context
            </label>
            <select
              id="active-case-select"
              className="diq-select diq-select-mono"
              value={selectedDispute?.id ?? ''}
              onChange={(e) => {
                onSelectCase(e.target.value);
              }}
            >
              {tenantDisputes.map((d) => (
                <option key={d.id} value={d.id}>
                  {d.externalReference} · {d.merchantName}
                </option>
              ))}
            </select>
          </div>
        </div>

        {selectedDispute ? (
          <div className="diq-sidebar-context-card">
            <div className="diq-sidebar-context-ref">{selectedDispute.externalReference}</div>
            <div className="diq-sidebar-context-merchant">{selectedDispute.merchantName}</div>
            <span className="diq-sidebar-context-badge">
              {selectedDispute.state} · {selectedDispute.reasonCode}
            </span>
          </div>
        ) : null}
      </div>
    </aside>
  );
}
