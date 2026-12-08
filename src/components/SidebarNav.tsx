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
    <div style={{ display: 'grid', gap: '0.25rem' }}>
      <div className="diq-nav-group-label">{groupTitle}</div>
      {items.map((item) => {
        const isCurrent = activeSection === item.id;
        return (
          <button
            key={item.id}
            type="button"
            aria-current={isCurrent ? 'page' : undefined}
            onClick={() => {
              onSelectSection(item.id);
            }}
            style={{
              display: 'flex',
              justifyContent: 'space-between',
              alignItems: 'center',
              width: '100%',
              textAlign: 'left',
              padding: '0.5rem 0.65rem',
              borderRadius: 6,
              border: isCurrent ? '1px solid var(--diq-accent)' : '1px solid transparent',
              backgroundColor: isCurrent ? 'rgba(37, 99, 235, 0.12)' : 'transparent',
              color: 'var(--diq-text)',
              cursor: 'pointer',
            }}
          >
            <div>
              <div style={{ fontSize: '0.84375rem', fontWeight: isCurrent ? 600 : 500 }}>
                {item.label}
              </div>
              <div style={{ fontSize: '0.71875rem', color: 'var(--diq-muted)' }}>
                {item.subtitle}
              </div>
            </div>
            <span
              style={{
                fontSize: '0.6875rem',
                padding: '0.125rem 0.45rem',
                borderRadius: 999,
                border: '1px solid var(--diq-border)',
                backgroundColor: 'var(--diq-bg)',
                fontVariantNumeric: 'tabular-nums',
              }}
            >
              {item.badge}
            </span>
          </button>
        );
      })}
    </div>
  );

  return (
    <aside aria-label="Workspace Sidebar" className="diq-sidebar">
      <div>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
          <h1 style={{ fontSize: '1.1875rem', fontWeight: 700, margin: 0 }}>{serviceName}</h1>
          <span
            style={{
              fontSize: '0.6875rem',
              padding: '0.125rem 0.45rem',
              borderRadius: 999,
              border: '1px solid var(--diq-border)',
              color: 'var(--diq-muted)',
            }}
          >
            {backendMode === 'gateway-live' ? 'Gateway API' : 'Local Seed'}
          </span>
        </div>
        <p style={{ margin: '0.25rem 0 0', fontSize: '0.75rem', color: 'var(--diq-muted)' }}>
          {activeSession.analystEmail} ({effectiveRolesLabel})
        </p>
        {oidcConfigured ? (
          <div style={{ marginTop: '0.45rem' }}>
            {oidcSignedIn ? (
              <button
                type="button"
                className="diq-btn"
                style={{ width: '100%', padding: '0.3rem 0.5rem', fontSize: '0.75rem' }}
                onClick={() => {
                  onOidcLogout?.();
                }}
              >
                Sign Out (OIDC)
              </button>
            ) : (
              <button
                type="button"
                className="diq-btn"
                style={{ width: '100%', padding: '0.3rem 0.5rem', fontSize: '0.75rem' }}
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

      <div
        role="status"
        style={{
          border: '1px solid var(--diq-border)',
          borderRadius: 6,
          padding: '0.375rem 0.625rem',
          fontSize: '0.75rem',
          backgroundColor: 'var(--diq-bg)',
        }}
      >
        <span aria-hidden="true">🔒</span> Istio Ambient mTLS: STRICT
      </div>

      <div
        aria-live="polite"
        style={{
          border: '1px solid var(--diq-border)',
          borderRadius: 6,
          padding: '0.35rem 0.625rem',
          fontSize: '0.75rem',
          backgroundColor: 'var(--diq-bg)',
          color: sseStatus === 'connected' ? 'var(--diq-success)' : 'var(--diq-muted)',
        }}
      >
        {sseStatus === 'connected'
          ? `● Live SSE: Connected (${String(livePushCount)} pushed)`
          : sseStatus === 'connecting'
            ? '◐ Live SSE: Connecting...'
            : '○ SSE: Local Mode'}
      </div>

      <div style={{ display: 'grid', gap: '0.625rem' }}>
        <div>
          <label
            htmlFor="tenant-select"
            style={{ display: 'block', fontSize: '0.75rem', fontWeight: 600, marginBottom: 4 }}
          >
            Active Tenant
          </label>
          <select
            id="tenant-select"
            value={activeSession.tenantId}
            onChange={(e) => {
              onSelectTenant(e.target.value);
            }}
            style={{
              width: '100%',
              padding: '0.4rem 0.5rem',
              borderRadius: 6,
              border: '1px solid var(--diq-border)',
              backgroundColor: 'var(--diq-bg)',
              color: 'var(--diq-text)',
              fontSize: '0.8125rem',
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
          <label
            htmlFor="role-select"
            style={{ display: 'block', fontSize: '0.75rem', fontWeight: 600, marginBottom: 4 }}
          >
            Active Role
          </label>
          <select
            id="role-select"
            value={activeRole}
            onChange={(e) => {
              onSelectRole?.(e.target.value as AnalystRole);
            }}
            style={{
              width: '100%',
              padding: '0.4rem 0.5rem',
              borderRadius: 6,
              border: '1px solid var(--diq-border)',
              backgroundColor: 'var(--diq-bg)',
              color: 'var(--diq-text)',
              fontSize: '0.8125rem',
            }}
          >
            <option value="TEAM_LEAD">Team Lead (Full Settlement)</option>
            <option value="DISPUTE_ANALYST">Analyst (Triage Only)</option>
          </select>
        </div>

        <fieldset
          aria-label="Color Theme"
          style={{
            border: '1px solid var(--diq-border)',
            borderRadius: 6,
            padding: '0.45rem 0.5rem',
            margin: 0,
          }}
        >
          <legend style={{ fontSize: '0.75rem', fontWeight: 600, padding: '0 0.25rem' }}>
            Color Theme
          </legend>
          <div style={{ display: 'flex', gap: '0.35rem' }}>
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
          <label
            htmlFor="active-case-select"
            style={{ display: 'block', fontSize: '0.75rem', fontWeight: 600, marginBottom: 4 }}
          >
            Active Case Context
          </label>
          <select
            id="active-case-select"
            value={selectedDispute?.id ?? ''}
            onChange={(e) => {
              onSelectCase(e.target.value);
            }}
            style={{
              width: '100%',
              padding: '0.4rem 0.5rem',
              borderRadius: 6,
              border: '1px solid var(--diq-border)',
              backgroundColor: 'var(--diq-bg)',
              color: 'var(--diq-text)',
              fontSize: '0.8125rem',
              fontFamily: 'monospace',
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

      <nav aria-label="Primary Workspace Navigation" className="diq-sidebar-nav">
        {renderNavGroup('Case Workspace', caseNavItems)}
        {renderNavGroup('Platform', platformNavItems)}
      </nav>

      {selectedDispute ? (
        <div
          style={{
            marginTop: 'auto',
            border: '1px solid var(--diq-border)',
            borderRadius: 8,
            padding: '0.65rem',
            backgroundColor: 'var(--diq-bg)',
            fontSize: '0.75rem',
          }}
        >
          <div style={{ fontWeight: 600, fontFamily: 'monospace' }}>
            {selectedDispute.externalReference}
          </div>
          <div style={{ color: 'var(--diq-muted)', marginTop: 2 }}>
            {selectedDispute.merchantName}
          </div>
          <div style={{ marginTop: 4 }}>
            <span
              style={{
                display: 'inline-block',
                padding: '0.1rem 0.4rem',
                borderRadius: 4,
                border: '1px solid var(--diq-border)',
                fontSize: '0.6875rem',
              }}
            >
              {selectedDispute.state} · {selectedDispute.reasonCode}
            </span>
          </div>
        </div>
      ) : null}
    </aside>
  );
}
