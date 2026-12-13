import { BulletComparison, DiffSegment } from '../../types';

interface CompareChangesTabProps {
  comparisons: BulletComparison[];
  decisionMap: Record<string, 'accepted' | 'rejected'>;
  onToggleDecision: (comparisonId: string, decision: 'accepted' | 'rejected') => void;
  onAcceptAll: () => void;
  onRejectAll: () => void;
}

const renderSegments = (segments: DiffSegment[], side: 'original' | 'optimized') => {
  if (!segments || segments.length === 0) {
    return <span style={{ color: 'var(--at-text-muted)', fontStyle: 'italic' }}>No original text</span>;
  }

  return segments.map((seg, idx) => {
    let style: React.CSSProperties = { color: 'var(--at-text-secondary)' };

    if (side === 'original' && seg.type === 'removed') {
      style = {
        background: 'rgba(239, 68, 68, 0.2)',
        color: '#fca5a5',
        borderRadius: '4px',
        padding: '0 3px',
        textDecoration: 'line-through',
      };
    } else if (side === 'optimized' && seg.type === 'added_keyword') {
      style = {
        background: 'rgba(34, 197, 94, 0.22)',
        color: '#86efac',
        border: '1px solid rgba(34, 197, 94, 0.35)',
        borderRadius: '4px',
        padding: '0 4px',
        fontWeight: 600,
      };
    } else if (side === 'optimized' && (seg.type === 'rewritten' || seg.type === 'added_text')) {
      style = {
        background: 'rgba(59, 130, 246, 0.2)',
        color: '#93c5fd',
        borderRadius: '4px',
        padding: '0 3px',
      };
    }

    return (
      <span key={idx}>
        <span style={style}>{seg.text}</span>
        {idx < segments.length - 1 ? ' ' : ''}
      </span>
    );
  });
};

const CompareChangesTab = ({
  comparisons,
  decisionMap,
  onToggleDecision,
  onAcceptAll,
  onRejectAll,
}: CompareChangesTabProps) => {
  if (comparisons.length === 0) {
    return (
      <div className="at-card text-center" style={{ color: 'var(--at-text-muted)' }}>
        No editable descriptions were detected to compare.
      </div>
    );
  }

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '1rem' }}>
      {/* Legend + Bulk Actions */}
      <div
        className="d-flex flex-wrap align-items-center justify-content-between gap-3"
        style={{
          padding: '0.85rem 1rem',
          background: 'rgba(255,255,255,0.03)',
          border: '1px solid var(--at-border-subtle)',
          borderRadius: 'var(--at-radius-md)',
        }}
      >
        <div className="d-flex flex-wrap align-items-center gap-3" style={{ fontSize: '0.78rem' }}>
          <span className="d-inline-flex align-items-center gap-1">
            <span style={{ width: 10, height: 10, borderRadius: 2, background: '#22c55e', display: 'inline-block' }} />
            <span style={{ color: '#86efac' }}>Added supported keyword</span>
          </span>
          <span className="d-inline-flex align-items-center gap-1">
            <span style={{ width: 10, height: 10, borderRadius: 2, background: '#ef4444', display: 'inline-block' }} />
            <span style={{ color: '#fca5a5' }}>Removed wording</span>
          </span>
          <span className="d-inline-flex align-items-center gap-1">
            <span style={{ width: 10, height: 10, borderRadius: 2, background: '#3b82f6', display: 'inline-block' }} />
            <span style={{ color: '#93c5fd' }}>Rewritten sentence/phrase</span>
          </span>
        </div>

        <div className="d-flex gap-2">
          <button
            type="button"
            className="btn-at-secondary"
            style={{ fontSize: '0.75rem', padding: '0.35rem 0.85rem' }}
            onClick={onAcceptAll}
          >
            <i className="bi bi-check2-all me-1" />
            Accept All
          </button>
          <button
            type="button"
            className="btn-at-ghost"
            style={{ fontSize: '0.75rem', padding: '0.35rem 0.85rem', border: '1px solid var(--at-border-subtle)' }}
            onClick={onRejectAll}
          >
            <i className="bi bi-x-circle me-1" />
            Reject All
          </button>
        </div>
      </div>

      {/* Side-by-side comparison cards */}
      {comparisons.map(item => {
        const decision = decisionMap[item.id] ?? 'accepted';
        const hasChange = item.original.trim() !== item.optimized.trim();

        return (
          <div
            key={item.id}
            style={{
              background: 'var(--at-bg-elevated)',
              border: `1px solid ${
                item.wasReverted
                  ? 'rgba(245, 158, 11, 0.35)'
                  : decision === 'rejected'
                  ? 'rgba(239, 68, 68, 0.25)'
                  : 'var(--at-border)'
              }`,
              borderRadius: 'var(--at-radius-md)',
              padding: '1.1rem',
            }}
          >
            {/* Card header */}
            <div className="d-flex flex-wrap align-items-center justify-content-between gap-2 mb-2">
              <div className="d-flex flex-wrap align-items-center gap-2">
                <span className="at-badge at-badge-accent" style={{ fontSize: '0.7rem', textTransform: 'uppercase' }}>
                  {item.section}
                </span>
                <span style={{ fontSize: '0.85rem', fontWeight: 700, color: 'var(--at-text-primary)' }}>
                  {item.parentLabel}
                </span>
                {item.wasReverted && (
                  <span className="at-badge at-badge-warning" style={{ fontSize: '0.7rem' }}>
                    <i className="bi bi-shield-exclamation me-1" />
                    Auto-Reverted by Factual Guard
                  </span>
                )}
                {!item.wasReverted && !hasChange && (
                  <span className="at-badge at-badge-info" style={{ fontSize: '0.7rem' }}>
                    Unchanged
                  </span>
                )}
              </div>

              {hasChange && !item.wasReverted && (
                <div className="d-flex gap-2">
                  <button
                    type="button"
                    onClick={() => onToggleDecision(item.id, 'accepted')}
                    className={decision === 'accepted' ? 'btn-at-primary' : 'btn-at-ghost'}
                    style={{ fontSize: '0.74rem', padding: '0.3rem 0.75rem' }}
                    aria-pressed={decision === 'accepted'}
                  >
                    <i className="bi bi-check2 me-1" />
                    Accept
                  </button>
                  <button
                    type="button"
                    onClick={() => onToggleDecision(item.id, 'rejected')}
                    className={decision === 'rejected' ? 'btn-at-secondary' : 'btn-at-ghost'}
                    style={{
                      fontSize: '0.74rem',
                      padding: '0.3rem 0.75rem',
                      borderColor: decision === 'rejected' ? 'var(--at-danger)' : undefined,
                      color: decision === 'rejected' ? 'var(--at-danger-light)' : undefined,
                    }}
                    aria-pressed={decision === 'rejected'}
                  >
                    <i className="bi bi-x me-1" />
                    Reject
                  </button>
                </div>
              )}
            </div>

            {/* Side-by-side grid */}
            <div className="row g-3 mt-1">
              <div className="col-md-6">
                <div
                  style={{
                    height: '100%',
                    padding: '0.85rem',
                    background: 'rgba(255,255,255,0.02)',
                    border: '1px solid var(--at-border-subtle)',
                    borderRadius: 'var(--at-radius)',
                  }}
                >
                  <div style={{ fontSize: '0.7rem', fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.08em', color: 'var(--at-text-muted)', marginBottom: '0.45rem' }}>
                    Original Description
                  </div>
                  <div style={{ fontSize: '0.85rem', lineHeight: 1.6 }}>
                    {renderSegments(item.originalSegments, 'original')}
                  </div>
                </div>
              </div>

              <div className="col-md-6">
                <div
                  style={{
                    height: '100%',
                    padding: '0.85rem',
                    background: decision === 'rejected' ? 'rgba(239, 68, 68, 0.04)' : 'rgba(99, 102, 241, 0.05)',
                    border: `1px solid ${decision === 'rejected' ? 'rgba(239, 68, 68, 0.2)' : 'rgba(99, 102, 241, 0.2)'}`,
                    borderRadius: 'var(--at-radius)',
                  }}
                >
                  <div style={{ fontSize: '0.7rem', fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.08em', color: 'var(--at-indigo-light)', marginBottom: '0.45rem' }}>
                    {decision === 'rejected' ? 'Rejected (Original Retained)' : 'Optimized Description'}
                  </div>
                  <div style={{ fontSize: '0.85rem', lineHeight: 1.6 }}>
                    {decision === 'rejected'
                      ? item.original || <span style={{ color: 'var(--at-text-muted)' }}>Original retained</span>
                      : renderSegments(item.optimizedSegments, 'optimized')}
                  </div>
                </div>
              </div>
            </div>

            {/* Explanation + Evidence metadata */}
            <div
              className="d-flex flex-wrap align-items-center justify-content-between gap-2 mt-2 pt-2"
              style={{ borderTop: '1px solid var(--at-border-subtle)', fontSize: '0.77rem', color: 'var(--at-text-muted)' }}
            >
              <div>
                <i className="bi bi-info-circle me-1" style={{ color: 'var(--at-cyan)' }} />
                <strong style={{ color: 'var(--at-text-secondary)' }}>Why:</strong> {item.reason}
              </div>
              <div className="d-flex flex-wrap gap-1">
                {item.evidenceIds.map(evId => (
                  <span
                    key={evId}
                    style={{
                      fontFamily: 'var(--at-font-mono)',
                      fontSize: '0.68rem',
                      padding: '0.1rem 0.45rem',
                      background: 'rgba(255,255,255,0.05)',
                      borderRadius: '4px',
                      color: 'var(--at-cyan)',
                    }}
                  >
                    {evId}
                  </span>
                ))}
              </div>
            </div>

            {item.revertReasons && item.revertReasons.length > 0 && (
              <div className="mt-2" style={{ fontSize: '0.76rem', color: 'var(--at-warning-light)' }}>
                <strong>Validation Note:</strong> {item.revertReasons.join(' ')}
              </div>
            )}
          </div>
        );
      })}
    </div>
  );
};

export default CompareChangesTab;
