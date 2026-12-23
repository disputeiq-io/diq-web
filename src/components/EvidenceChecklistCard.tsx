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
        <span className={summary.isComplete ? 'diq-pill diq-pill-success' : 'diq-pill'}>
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
          fontSize: '0.78125rem',
        }}
      >
        {summary.items.map((item, idx) => (
          <li
            key={item.id}
            style={{
              display: 'flex',
              flexWrap: 'wrap',
              justifyContent: 'space-between',
              alignItems: 'center',
              gap: '0.5rem',
              padding: '0.4rem 0',
              borderTop: idx === 0 ? 'none' : '1px solid var(--diq-border)',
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
            <span
              className="diq-mono"
              style={{ fontSize: '0.71875rem', color: 'var(--diq-muted)' }}
            >
              {item.requiredTypes.join(' / ')}
            </span>
          </li>
        ))}
      </ul>
    </section>
  );
}
