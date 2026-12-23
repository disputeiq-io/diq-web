import { type KeyboardEvent, type SyntheticEvent, useState } from 'react';

import { DISPUTE_FILING_PRESETS } from '../data/seedDisputes';
import type { CreateDisputeRequest } from '../types/dispute';

export interface FileDisputeViewProps {
  readonly tenantName: string;
  readonly onCreateDispute: (request: CreateDisputeRequest) => void;
}

function formatAmountUsdPreview(rawCents: string): string | null {
  const trimmed = rawCents.trim();
  if (!/^\d+$/.test(trimmed)) {
    return null;
  }
  const cents = Number.parseInt(trimmed, 10);
  if (!Number.isFinite(cents) || cents <= 0) {
    return null;
  }
  return `${new Intl.NumberFormat('en-US', {
    style: 'currency',
    currency: 'USD',
  }).format(cents / 100)} USD`;
}

export function FileDisputeView({ tenantName, onCreateDispute }: FileDisputeViewProps) {
  const [selectedPresetIdx, setSelectedPresetIdx] = useState('');
  const [externalReference, setExternalReference] = useState('');
  const [cardNetwork, setCardNetwork] = useState('CARDNET_SYNTH');
  const [reasonCode, setReasonCode] = useState('10.4-CARD-ABSENT-FRAUD');
  const [amountCentsInput, setAmountCentsInput] = useState('25000');
  const [merchantName, setMerchantName] = useState('');
  const [cardholderClaim, setCardholderClaim] = useState('');
  const [formError, setFormError] = useState<string | null>(null);
  const amountUsdPreview = formatAmountUsdPreview(amountCentsInput);

  function handleApplyPreset(indexValue: string) {
    setSelectedPresetIdx(indexValue);
    if (!indexValue) {
      return;
    }
    const idx = Number.parseInt(indexValue, 10);
    const preset = DISPUTE_FILING_PRESETS[idx];
    if (!preset) {
      return;
    }
    const suffix = String(Math.floor(1000 + Math.random() * 9000));
    setExternalReference(`${preset.externalReferencePrefix}-${suffix}`);
    setCardNetwork(preset.cardNetwork);
    setReasonCode(preset.reasonCode);
    setAmountCentsInput(String(preset.amountCents));
    setMerchantName(preset.merchantName);
    setCardholderClaim(preset.cardholderClaim);
    setFormError(null);
  }

  function submitDisputeForm() {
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

    onCreateDispute({
      externalReference: trimmedRef,
      cardNetwork: cardNetwork.trim() || 'CARDNET_SYNTH',
      reasonCode,
      amountCents: parsedAmount,
      currency: 'USD',
      merchantName: trimmedMerchant,
      cardholderClaim: trimmedClaim,
    });

    setSelectedPresetIdx('');
    setExternalReference('');
    setMerchantName('');
    setCardholderClaim('');
    setFormError(null);
  }

  function handleSubmit(event: SyntheticEvent<HTMLFormElement>) {
    event.preventDefault();
    submitDisputeForm();
  }

  function handleControlKeyDown(event: KeyboardEvent<HTMLElement>) {
    if ((event.ctrlKey || event.metaKey) && event.key === 'Enter') {
      event.preventDefault();
      submitDisputeForm();
    }
  }

  return (
    <section aria-labelledby="file-heading" className="diq-page">
      <div className="diq-page-header">
        <div>
          <h2 id="file-heading" style={{ fontSize: '1.125rem', fontWeight: 600, margin: 0 }}>
            File Dispute — {tenantName}
          </h2>
          <p style={{ margin: '0.2rem 0 0', fontSize: '0.8125rem', color: 'var(--diq-muted)' }}>
            Load a synthetic scenario from the selector below or enter custom chargeback intake
            fields.
          </p>
        </div>
      </div>

      <div
        className="diq-card diq-form-max"
        style={{
          display: 'flex',
          flexWrap: 'wrap',
          justifyContent: 'space-between',
          alignItems: 'center',
          gap: '0.75rem',
        }}
      >
        <label htmlFor="preset-select" style={{ fontSize: '0.8125rem', fontWeight: 600 }}>
          Load Sample Preset
        </label>
        <select
          id="preset-select"
          className="diq-select"
          style={{ flex: '1 1 300px' }}
          value={selectedPresetIdx}
          onChange={(e) => {
            handleApplyPreset(e.target.value);
          }}
        >
          <option value="">Choose a synthetic CardNet / card-network scenario...</option>
          {DISPUTE_FILING_PRESETS.map((preset, idx) => (
            <option key={preset.id} value={String(idx)}>
              {preset.label} ({preset.badge})
            </option>
          ))}
        </select>
      </div>

      <form
        onSubmit={handleSubmit}
        className="diq-card diq-form-max"
        style={{ display: 'grid', gap: '0.875rem' }}
      >
        <div className="diq-grid-2">
          <div>
            <label htmlFor="ext-ref" className="diq-field-label">
              External Reference
            </label>
            <input
              id="ext-ref"
              type="text"
              className="diq-input"
              value={externalReference}
              onKeyDown={handleControlKeyDown}
              onChange={(e) => {
                setExternalReference(e.target.value);
              }}
              placeholder="NET-ALPHA-9901"
            />
          </div>

          <div>
            <label htmlFor="card-network" className="diq-field-label">
              Card Network
            </label>
            <input
              id="card-network"
              type="text"
              className="diq-input"
              value={cardNetwork}
              onKeyDown={handleControlKeyDown}
              onChange={(e) => {
                setCardNetwork(e.target.value);
              }}
            />
          </div>
        </div>

        <div className="diq-grid-2">
          <div>
            <label htmlFor="reason-code" className="diq-field-label">
              Reason Code
            </label>
            <select
              id="reason-code"
              className="diq-select"
              value={reasonCode}
              onKeyDown={handleControlKeyDown}
              onChange={(e) => {
                setReasonCode(e.target.value);
              }}
            >
              <option value="10.4-CARD-ABSENT-FRAUD">10.4-CARD-ABSENT-FRAUD</option>
              <option value="13.1-MERCHANDISE-NOT-RECEIVED">13.1-MERCHANDISE-NOT-RECEIVED</option>
              <option value="12.6-DUPLICATE-PROCESSING">12.6-DUPLICATE-PROCESSING</option>
              <option value="13.7-CANCELLED-RECURRING">13.7-CANCELLED-RECURRING</option>
              <option value="13.6-CREDIT-NOT-PROCESSED">13.6-CREDIT-NOT-PROCESSED</option>
            </select>
          </div>

          <div>
            <div
              style={{
                display: 'flex',
                justifyContent: 'space-between',
                alignItems: 'baseline',
                gap: '0.5rem',
                marginBottom: '0.25rem',
              }}
            >
              <label htmlFor="amount-cents" className="diq-field-label" style={{ marginBottom: 0 }}>
                Amount (cents)
              </label>
              {amountUsdPreview ? (
                <span
                  aria-live="polite"
                  className="diq-pill diq-pill-accent"
                  style={{ padding: '0.05rem 0.45rem', fontSize: '0.71875rem' }}
                >
                  {amountUsdPreview}
                </span>
              ) : null}
            </div>
            <input
              id="amount-cents"
              type="number"
              min={1}
              className="diq-input"
              value={amountCentsInput}
              onKeyDown={handleControlKeyDown}
              onChange={(e) => {
                setAmountCentsInput(e.target.value);
              }}
            />
          </div>
        </div>

        <div>
          <label htmlFor="merchant-name" className="diq-field-label">
            Merchant Name
          </label>
          <input
            id="merchant-name"
            type="text"
            className="diq-input"
            value={merchantName}
            onKeyDown={handleControlKeyDown}
            onChange={(e) => {
              setMerchantName(e.target.value);
            }}
            placeholder="Acme Cloud Services"
          />
        </div>

        <div>
          <label htmlFor="claim-text" className="diq-field-label">
            Cardholder Claim
          </label>
          <textarea
            id="claim-text"
            rows={3}
            className="diq-input"
            value={cardholderClaim}
            onKeyDown={handleControlKeyDown}
            onChange={(e) => {
              setCardholderClaim(e.target.value);
            }}
            placeholder="Describe cardholder claim..."
          />
        </div>

        {formError ? (
          <p
            role="alert"
            style={{
              margin: 0,
              fontSize: '0.8125rem',
              color: 'var(--diq-danger)',
              fontWeight: 500,
            }}
          >
            {formError}
          </p>
        ) : null}

        <div
          style={{
            display: 'flex',
            flexWrap: 'wrap',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: '0.5rem',
          }}
        >
          <button type="submit" className="diq-btn-primary">
            Submit Dispute
          </button>
          <span style={{ fontSize: '0.75rem', color: 'var(--diq-muted)' }}>
            Tip: Press <kbd className="diq-kbd">Ctrl+Enter</kbd> /{' '}
            <kbd className="diq-kbd">Cmd+Enter</kbd> to submit
          </span>
        </div>
      </form>
    </section>
  );
}
