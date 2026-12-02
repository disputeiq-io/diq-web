import type { EvidenceDocument } from '../types/dispute';
import { evaluateEvidenceChecklist } from '../utils/evidenceChecklist';

export interface EvidenceChecklistCardProps {
  readonly reasonCode: string;
  readonly evidenceDocs: readonly EvidenceDocument[];
}

export function EvidenceChecklistCard({ reasonCode, evidenceDocs }: EvidenceChecklistCardProps) {
  const summary = evaluateEvidenceChecklist(reasonCode, evidenceDocs);

  return (
    <section
      aria-label="Evidence Completeness Checklist"
      className="diq-card"
      style={{ padding: '0.75rem 0.9rem', display: 'grid', gap: '0.5rem' }}
    >
      <div
        style={{
          display: 'flex',
          flexWrap: 'wrap',
          justifyContent: 'space-between',
          alignItems: 'center',
          gap: '0.5rem',
        }}
      >
        <strong style={{ fontSize: '0.84375rem' }}>{summary.ruleTitle}</strong>
        <span
          className="diq-pill"
          style={{
            borderColor: summary.isComplete ? 'var(--diq-success)' : 'var(--diq-border)',
            color: summary.isComplete ? 'var(--diq-success)' : 'var(--diq-muted)',
            fontWeight: 600,
          }}
        >
          <span aria-hidden="true">{summary.isComplete ? '✓' : '○'}</span> {summary.completedCount}{' '}
          / {summary.totalCount} Complete
        </span>
      </div>

      <ul
        style={{
          listStyle: 'none',
          margin: 0,
          padding: 0,
          display: 'grid',
          gap: '0.35rem',
          fontSize: '0.78125rem',
        }}
      >
        {summary.items.map((item) => (
          <li
            key={item.id}
            style={{
              display: 'flex',
              flexWrap: 'wrap',
              justifyContent: 'space-between',
              alignItems: 'center',
              gap: '0.5rem',
              padding: '0.35rem 0.5rem',
              borderRadius: 6,
              border: '1px solid var(--diq-border)',
              backgroundColor: 'var(--diq-bg)',
            }}
          >
            <span>
              <span
                aria-hidden="true"
                style={{
                  marginRight: '0.4rem',
                  fontWeight: 700,
                  color: item.satisfied ? 'var(--diq-success)' : 'var(--diq-muted)',
                }}
              >
                {item.satisfied ? '✓' : '○'}
              </span>
              {item.label}
            </span>
            <span style={{ fontSize: '0.71875rem', color: 'var(--diq-muted)' }}>
              {item.requiredTypes.join(' / ')}
            </span>
          </li>
        ))}
      </ul>
    </section>
  );
}
