import { type SyntheticEvent, useEffect, useMemo, useState } from 'react';

import { INITIAL_DISPUTES, TENANT_SESSIONS } from './data/seedDisputes';
import type { DisputeCase, DisputeState, TenantSession } from './types/dispute';

interface StatusMeta {
  readonly label: string;
  readonly symbol: string;
}

const STATUS_META: Record<DisputeState, StatusMeta> = {
  FILED: { label: 'Filed', symbol: '○' },
  EVIDENCE_COLLECTION: { label: 'Evidence Collection', symbol: '◔' },
  AI_TRIAGE: { label: 'AI Triage', symbol: '◐' },
  AWAITING_REVIEW: { label: 'Awaiting Review', symbol: '◈' },
  RESPONDED: { label: 'Responded', symbol: '●' },
  ACCEPTED_LIABILITY: { label: 'Accepted Liability', symbol: '◇' },
  WON: { label: 'Won', symbol: '✓' },
  LOST: { label: 'Lost', symbol: '✕' },
  EXPIRED: { label: 'Expired', symbol: '!' },
};

const DEFAULT_SESSION: TenantSession = TENANT_SESSIONS[0] ?? {
  tenantId: '11111111-1111-1111-1111-111111111111',
  tenantName: 'Issuer Alpha',
  analystEmail: 'analyst.alpha@issuer-alpha.example',
  role: 'DISPUTE_ANALYST',
};

const DEV_TOKEN_BY_TENANT: Record<string, string> = {
  '11111111-1111-1111-1111-111111111111': 'dev-token-alpha',
  '22222222-2222-2222-2222-222222222222': 'dev-token-beta',
};

interface DisputeListPayload {
  readonly items?: readonly DisputeCase[];
}

function formatCurrency(amountCents: number, currency: string): string {
  return new Intl.NumberFormat('en-US', {
    style: 'currency',
    currency,
  }).format(amountCents / 100);
}

function formatDate(isoTimestamp: string): string {
  return isoTimestamp.slice(0, 10);
}

export interface AppProps {
  readonly serviceName?: string;
}

export function App({ serviceName = 'DisputeIQ' }: AppProps) {
  const [selectedTenantId, setSelectedTenantId] = useState<string>(DEFAULT_SESSION.tenantId);
  const [disputes, setDisputes] = useState<readonly DisputeCase[]>(INITIAL_DISPUTES);
  const [backendMode, setBackendMode] = useState<'local-seed' | 'gateway-live'>('local-seed');

  const [externalReference, setExternalReference] = useState('');
  const [cardNetwork, setCardNetwork] = useState('CARDNET_SYNTH');
  const [reasonCode, setReasonCode] = useState('10.4-CARD-ABSENT-FRAUD');
  const [amountCentsInput, setAmountCentsInput] = useState('25000');
  const [merchantName, setMerchantName] = useState('');
  const [cardholderClaim, setCardholderClaim] = useState('');
  const [formError, setFormError] = useState<string | null>(null);

  const activeSession = useMemo(
    () => TENANT_SESSIONS.find((s) => s.tenantId === selectedTenantId) ?? DEFAULT_SESSION,
    [selectedTenantId],
  );

  useEffect(() => {
    if (import.meta.env.MODE === 'test') {
      return;
    }
    const token = DEV_TOKEN_BY_TENANT[activeSession.tenantId];
    if (!token) {
      return;
    }
    let cancelled = false;
    void fetch('/api/v1/disputes', {
      headers: { Authorization: `Bearer ${token}` },
    })
      .then(async (res) => {
        if (!res.ok) {
          return;
        }
        const data = (await res.json()) as DisputeListPayload;
        const items = data.items;
        if (!cancelled && items !== undefined) {
          setBackendMode('gateway-live');
          setDisputes((prev) => [
            ...items,
            ...prev.filter((d) => d.tenantId !== activeSession.tenantId),
          ]);
        }
      })
      .catch(() => {
        // Backend not started locally; remain in offline seed mode.
      });
    return () => {
      cancelled = true;
    };
  }, [activeSession.tenantId]);

  const tenantDisputes = useMemo(
    () => disputes.filter((d) => d.tenantId === activeSession.tenantId),
    [disputes, activeSession.tenantId],
  );

  function handleFileDispute(event: SyntheticEvent<HTMLFormElement>) {
    event.preventDefault();
    const trimmedRef = externalReference.trim();
    const trimmedMerchant = merchantName.trim();
    const trimmedClaim = cardholderClaim.trim();
    const parsedAmount = Number.parseInt(amountCentsInput, 10);

    if (
      !trimmedRef ||
      !trimmedMerchant ||
      !trimmedClaim ||
      !Number.isFinite(parsedAmount) ||
      parsedAmount <= 0
    ) {
      setFormError('All fields are required and amount must be positive.');
      return;
    }

    const now = new Date();
    const deadline = new Date(now.getTime() + 30 * 24 * 60 * 60 * 1000);
    const optimisticId = crypto.randomUUID();
    const created: DisputeCase = {
      id: optimisticId,
      tenantId: activeSession.tenantId,
      externalReference: trimmedRef,
      cardNetwork,
      reasonCode,
      amountCents: parsedAmount,
      currency: 'USD',
      merchantName: trimmedMerchant,
      cardholderClaim: trimmedClaim,
      state: 'FILED',
      responseDeadline: deadline.toISOString(),
      createdAt: now.toISOString(),
    };

    setDisputes((prev) => [created, ...prev]);
    setExternalReference('');
    setMerchantName('');
    setCardholderClaim('');
    setFormError(null);

    if (import.meta.env.MODE !== 'test') {
      const token = DEV_TOKEN_BY_TENANT[activeSession.tenantId];
      if (token) {
        void fetch('/api/v1/disputes', {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${token}`,
            'Content-Type': 'application/json',
            'Idempotency-Key': crypto.randomUUID(),
          },
          body: JSON.stringify({
            externalReference: trimmedRef,
            cardNetwork,
            reasonCode,
            amountCents: parsedAmount,
            currency: 'USD',
            merchantName: trimmedMerchant,
            cardholderClaim: trimmedClaim,
          }),
        })
          .then(async (res) => {
            if (!res.ok) {
              return;
            }
            const persisted = (await res.json()) as DisputeCase;
            setBackendMode('gateway-live');
            setDisputes((prev) => prev.map((d) => (d.id === optimisticId ? persisted : d)));
          })
          .catch(() => {
            // Keep optimistic entry when running UI standalone.
          });
      }
    }
  }

  return (
    <div style={{ maxWidth: 1120, margin: '0 auto', padding: '1.5rem' }}>
      <header
        style={{
          display: 'flex',
          flexWrap: 'wrap',
          justifyContent: 'space-between',
          alignItems: 'center',
          gap: '1rem',
          paddingBottom: '1rem',
          borderBottom: '1px solid var(--diq-border)',
        }}
      >
        <div>
          <h1 style={{ fontSize: '1.25rem', fontWeight: 600, margin: 0 }}>{serviceName}</h1>
          <p style={{ margin: '0.25rem 0 0', fontSize: '0.875rem', color: 'var(--diq-muted)' }}>
            Signed in as <strong>{activeSession.analystEmail}</strong> ({activeSession.role}) ·
            Source: <span>{backendMode === 'gateway-live' ? 'Gateway API' : 'Local Seed'}</span>
          </p>
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem', flexWrap: 'wrap' }}>
          <span
            role="status"
            style={{
              border: '1px solid var(--diq-border)',
              borderRadius: 6,
              padding: '0.25rem 0.625rem',
              fontSize: '0.8125rem',
              backgroundColor: 'var(--diq-surface)',
            }}
          >
            <span aria-hidden="true">🔒</span> Istio Ambient mTLS: STRICT
          </span>

          <label htmlFor="tenant-select" style={{ fontSize: '0.875rem', fontWeight: 500 }}>
            Active Tenant
          </label>
          <select
            id="tenant-select"
            value={activeSession.tenantId}
            onChange={(e) => {
              setSelectedTenantId(e.target.value);
            }}
            style={{
              padding: '0.375rem 0.5rem',
              borderRadius: 6,
              border: '1px solid var(--diq-border)',
              backgroundColor: 'var(--diq-surface)',
              color: 'var(--diq-text)',
            }}
          >
            {TENANT_SESSIONS.map((session) => (
              <option key={session.tenantId} value={session.tenantId}>
                {session.tenantName}
              </option>
            ))}
          </select>
        </div>
      </header>

      <main
        style={{
          display: 'grid',
          gridTemplateColumns: 'minmax(0, 2fr) minmax(280px, 1fr)',
          gap: '1.5rem',
          marginTop: '1.5rem',
          alignItems: 'start',
        }}
      >
        <section aria-labelledby="queue-heading">
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline' }}>
            <h2
              id="queue-heading"
              style={{ fontSize: '1rem', fontWeight: 600, margin: '0 0 0.75rem' }}
            >
              Triage Queue — {activeSession.tenantName} ({tenantDisputes.length})
            </h2>
            <span style={{ fontSize: '0.8125rem', color: 'var(--diq-muted)' }}>
              Shortcut: <kbd>Ctrl+K</kbd>
            </span>
          </div>

          <div
            style={{
              border: '1px solid var(--diq-border)',
              borderRadius: 8,
              backgroundColor: 'var(--diq-surface)',
              overflowX: 'auto',
            }}
          >
            <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '0.875rem' }}>
              <thead>
                <tr style={{ borderBottom: '1px solid var(--diq-border)', textAlign: 'left' }}>
                  <th scope="col" style={{ padding: '0.625rem 0.75rem' }}>
                    Reference
                  </th>
                  <th scope="col" style={{ padding: '0.625rem 0.75rem' }}>
                    Merchant
                  </th>
                  <th scope="col" style={{ padding: '0.625rem 0.75rem' }}>
                    Reason Code
                  </th>
                  <th scope="col" style={{ padding: '0.625rem 0.75rem', textAlign: 'right' }}>
                    Amount
                  </th>
                  <th scope="col" style={{ padding: '0.625rem 0.75rem' }}>
                    Deadline
                  </th>
                  <th scope="col" style={{ padding: '0.625rem 0.75rem' }}>
                    Status
                  </th>
                </tr>
              </thead>
              <tbody>
                {tenantDisputes.map((item) => {
                  const meta = STATUS_META[item.state];
                  return (
                    <tr key={item.id} style={{ borderBottom: '1px solid var(--diq-border)' }}>
                      <td style={{ padding: '0.625rem 0.75rem', fontFamily: 'monospace' }}>
                        {item.externalReference}
                      </td>
                      <td style={{ padding: '0.625rem 0.75rem' }}>{item.merchantName}</td>
                      <td style={{ padding: '0.625rem 0.75rem', color: 'var(--diq-muted)' }}>
                        {item.reasonCode}
                      </td>
                      <td
                        style={{
                          padding: '0.625rem 0.75rem',
                          textAlign: 'right',
                          fontVariantNumeric: 'tabular-nums',
                        }}
                      >
                        {formatCurrency(item.amountCents, item.currency)}
                      </td>
                      <td
                        style={{
                          padding: '0.625rem 0.75rem',
                          fontVariantNumeric: 'tabular-nums',
                        }}
                      >
                        {formatDate(item.responseDeadline)}
                      </td>
                      <td style={{ padding: '0.625rem 0.75rem' }}>
                        <span
                          style={{
                            border: '1px solid var(--diq-border)',
                            borderRadius: 6,
                            padding: '0.125rem 0.5rem',
                            whiteSpace: 'nowrap',
                          }}
                        >
                          <span aria-hidden="true">{meta.symbol}</span> {meta.label}
                        </span>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </section>

        <section
          aria-labelledby="file-heading"
          style={{
            border: '1px solid var(--diq-border)',
            borderRadius: 8,
            backgroundColor: 'var(--diq-surface)',
            padding: '1rem',
          }}
        >
          <h2
            id="file-heading"
            style={{ fontSize: '1rem', fontWeight: 600, margin: '0 0 0.75rem' }}
          >
            File Dispute
          </h2>

          <form onSubmit={handleFileDispute} style={{ display: 'grid', gap: '0.75rem' }}>
            <div>
              <label
                htmlFor="ext-ref"
                style={{ display: 'block', fontSize: '0.8125rem', marginBottom: 4 }}
              >
                External Reference
              </label>
              <input
                id="ext-ref"
                type="text"
                value={externalReference}
                onChange={(e) => {
                  setExternalReference(e.target.value);
                }}
                placeholder="NET-ALPHA-9901"
                style={{ width: '100%', padding: '0.375rem 0.5rem', boxSizing: 'border-box' }}
              />
            </div>

            <div>
              <label
                htmlFor="card-network"
                style={{ display: 'block', fontSize: '0.8125rem', marginBottom: 4 }}
              >
                Card Network
              </label>
              <input
                id="card-network"
                type="text"
                value={cardNetwork}
                onChange={(e) => {
                  setCardNetwork(e.target.value);
                }}
                style={{ width: '100%', padding: '0.375rem 0.5rem', boxSizing: 'border-box' }}
              />
            </div>

            <div>
              <label
                htmlFor="reason-code"
                style={{ display: 'block', fontSize: '0.8125rem', marginBottom: 4 }}
              >
                Reason Code
              </label>
              <select
                id="reason-code"
                value={reasonCode}
                onChange={(e) => {
                  setReasonCode(e.target.value);
                }}
                style={{ width: '100%', padding: '0.375rem 0.5rem', boxSizing: 'border-box' }}
              >
                <option value="10.4-CARD-ABSENT-FRAUD">10.4-CARD-ABSENT-FRAUD</option>
                <option value="13.1-MERCHANDISE-NOT-RECEIVED">13.1-MERCHANDISE-NOT-RECEIVED</option>
                <option value="12.6-DUPLICATE-PROCESSING">12.6-DUPLICATE-PROCESSING</option>
              </select>
            </div>

            <div>
              <label
                htmlFor="amount-cents"
                style={{ display: 'block', fontSize: '0.8125rem', marginBottom: 4 }}
              >
                Amount (cents)
              </label>
              <input
                id="amount-cents"
                type="number"
                min={1}
                value={amountCentsInput}
                onChange={(e) => {
                  setAmountCentsInput(e.target.value);
                }}
                style={{ width: '100%', padding: '0.375rem 0.5rem', boxSizing: 'border-box' }}
              />
            </div>

            <div>
              <label
                htmlFor="merchant-name"
                style={{ display: 'block', fontSize: '0.8125rem', marginBottom: 4 }}
              >
                Merchant Name
              </label>
              <input
                id="merchant-name"
                type="text"
                value={merchantName}
                onChange={(e) => {
                  setMerchantName(e.target.value);
                }}
                placeholder="Acme Cloud Services"
                style={{ width: '100%', padding: '0.375rem 0.5rem', boxSizing: 'border-box' }}
              />
            </div>

            <div>
              <label
                htmlFor="claim-text"
                style={{ display: 'block', fontSize: '0.8125rem', marginBottom: 4 }}
              >
                Cardholder Claim
              </label>
              <textarea
                id="claim-text"
                rows={3}
                value={cardholderClaim}
                onChange={(e) => {
                  setCardholderClaim(e.target.value);
                }}
                placeholder="Describe cardholder claim..."
                style={{ width: '100%', padding: '0.375rem 0.5rem', boxSizing: 'border-box' }}
              />
            </div>

            {formError ? (
              <p role="alert" style={{ margin: 0, fontSize: '0.8125rem', color: '#b91c1c' }}>
                {formError}
              </p>
            ) : null}

            <button
              type="submit"
              style={{
                padding: '0.5rem 0.75rem',
                borderRadius: 6,
                border: 'none',
                backgroundColor: 'var(--diq-accent)',
                color: '#ffffff',
                fontWeight: 500,
                cursor: 'pointer',
              }}
            >
              Submit Dispute
            </button>
          </form>
        </section>
      </main>
    </div>
  );
}
