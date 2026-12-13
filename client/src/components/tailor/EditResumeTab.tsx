import { useState } from 'react';
import { StructuredResume, ValidationReport } from '../../types';

interface EditResumeTabProps {
  draftResume: StructuredResume;
  originalResume: StructuredResume;
  canUndo: boolean;
  isSaving: boolean;
  regeneratingKey: string | null;
  lastValidationReport: ValidationReport | null;
  onDraftChange: (updated: StructuredResume) => void;
  onUndo: () => void;
  onRestoreOriginal: () => void;
  onSave: () => void;
  onRegenerateSection: (
    sectionType: 'summary' | 'experience' | 'projects' | 'achievements',
    itemId?: string
  ) => void;
}

const EditResumeTab = ({
  draftResume,
  originalResume,
  canUndo,
  isSaving,
  regeneratingKey,
  lastValidationReport,
  onDraftChange,
  onUndo,
  onRestoreOriginal,
  onSave,
  onRegenerateSection,
}: EditResumeTabProps) => {
  const [showExtractionEditor, setShowExtractionEditor] = useState(
    !originalResume.extractionStatus.isComplete
  );

  const updateSummary = (text: string) => {
    onDraftChange({
      ...draftResume,
      summary: { ...draftResume.summary, text },
    });
  };

  const updateExperienceBullet = (expId: string, bulletId: string, text: string) => {
    onDraftChange({
      ...draftResume,
      experience: draftResume.experience.map(exp =>
        exp.id === expId
          ? {
              ...exp,
              bullets: exp.bullets.map(b => (b.id === bulletId ? { ...b, text } : b)),
            }
          : exp
      ),
    });
  };

  const updateProjectBullet = (projId: string, bulletId: string, text: string) => {
    onDraftChange({
      ...draftResume,
      projects: draftResume.projects.map(proj =>
        proj.id === projId
          ? {
              ...proj,
              bullets: proj.bullets.map(b => (b.id === bulletId ? { ...b, text } : b)),
            }
          : proj
      ),
    });
  };

  const updateAward = (awardId: string, text: string) => {
    onDraftChange({
      ...draftResume,
      awards: draftResume.awards.map(a => (a.id === awardId ? { ...a, text } : a)),
    });
  };

  const updateContactField = (field: keyof StructuredResume['contact'], value: string) => {
    if (field === 'links') return;
    onDraftChange({
      ...draftResume,
      contact: { ...draftResume.contact, [field]: value },
    });
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '1.25rem' }}>
      {/* Toolbar */}
      <div
        className="d-flex flex-wrap align-items-center justify-content-between gap-2"
        style={{
          padding: '0.85rem 1rem',
          background: 'rgba(255,255,255,0.03)',
          border: '1px solid var(--at-border-subtle)',
          borderRadius: 'var(--at-radius-md)',
        }}
      >
        <div className="d-flex flex-wrap gap-2">
          <button
            type="button"
            className="btn-at-ghost"
            onClick={onUndo}
            disabled={!canUndo}
            style={{ fontSize: '0.8rem', border: '1px solid var(--at-border-subtle)' }}
          >
            <i className="bi bi-arrow-counterclockwise me-1" />
            Undo Changes
          </button>
          <button
            type="button"
            className="btn-at-ghost"
            onClick={onRestoreOriginal}
            style={{ fontSize: '0.8rem', border: '1px solid var(--at-border-subtle)' }}
          >
            <i className="bi bi-arrow-repeat me-1" />
            Restore Original Resume
          </button>
          <button
            type="button"
            className="btn-at-ghost"
            onClick={() => setShowExtractionEditor(s => !s)}
            style={{ fontSize: '0.8rem', border: '1px solid var(--at-border-subtle)' }}
          >
            <i className="bi bi-person-lines-fill me-1" />
            {showExtractionEditor ? 'Hide Contact Info' : 'Correct Extracted Info'}
          </button>
        </div>

        <button
          type="button"
          className="btn-at-primary"
          onClick={onSave}
          disabled={isSaving}
          style={{ fontSize: '0.82rem', padding: '0.5rem 1.25rem' }}
        >
          {isSaving ? (
            <>
              <span className="at-spinner at-spinner-sm me-2" style={{ borderTopColor: '#fff' }} />
              Validating & Saving…
            </>
          ) : (
            <>
              <i className="bi bi-check2-circle me-1" />
              Save Changes
            </>
          )}
        </button>
      </div>

      {/* Validation feedback */}
      {lastValidationReport && lastValidationReport.revertedCount > 0 && (
        <div className="alert alert-warning mb-0" role="alert" style={{ fontSize: '0.83rem' }}>
          <i className="bi bi-shield-exclamation me-2" />
          <strong>Factual Validation Guard:</strong> {lastValidationReport.warnings.join(' ')}
        </div>
      )}

      {/* Optional Extracted Contact Correction Panel (only for fixing incomplete extraction) */}
      {showExtractionEditor && (
        <div
          style={{
            padding: '1rem',
            background: 'rgba(245, 158, 11, 0.05)',
            border: '1px solid rgba(245, 158, 11, 0.22)',
            borderRadius: 'var(--at-radius-md)',
          }}
        >
          <div style={{ fontSize: '0.85rem', fontWeight: 700, color: 'var(--at-warning-light)', marginBottom: '0.5rem' }}>
            <i className="bi bi-pencil-square me-2" />
            Review & Correct Extracted Contact Details
          </div>
          <p style={{ fontSize: '0.76rem', color: 'var(--at-text-muted)', marginBottom: '0.75rem' }}>
            If resume extraction missed any contact detail or hyperlink, you can correct it here before exporting PDF or Word.
          </p>
          <div className="row g-2">
            {[
              { key: 'name' as const, label: 'Candidate Name' },
              { key: 'email' as const, label: 'Email' },
              { key: 'phone' as const, label: 'Phone' },
              { key: 'location' as const, label: 'Location' },
              { key: 'linkedin' as const, label: 'LinkedIn URL' },
              { key: 'github' as const, label: 'GitHub URL' },
              { key: 'portfolio' as const, label: 'Portfolio URL' },
            ].map(field => (
              <div key={field.key} className="col-md-4">
                <label className="form-label" style={{ fontSize: '0.72rem', color: 'var(--at-text-muted)', marginBottom: '0.2rem' }}>
                  {field.label}
                </label>
                <input
                  type="text"
                  className="form-control form-control-sm"
                  value={draftResume.contact[field.key] || ''}
                  onChange={e => updateContactField(field.key, e.target.value)}
                  style={{
                    background: 'var(--at-bg-primary)',
                    color: 'var(--at-text-primary)',
                    borderColor: 'var(--at-border)',
                  }}
                />
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Professional Summary */}
      <div
        style={{
          padding: '1rem',
          background: 'var(--at-bg-elevated)',
          border: '1px solid var(--at-border)',
          borderRadius: 'var(--at-radius-md)',
        }}
      >
        <div className="d-flex justify-content-between align-items-center mb-2">
          <h4 style={{ margin: 0, fontSize: '0.95rem', fontWeight: 700 }}>Professional Summary</h4>
          <button
            type="button"
            className="btn-at-secondary"
            style={{ fontSize: '0.74rem', padding: '0.3rem 0.75rem' }}
            disabled={regeneratingKey === 'summary'}
            onClick={() => onRegenerateSection('summary')}
          >
            <i className="bi bi-stars me-1" />
            {regeneratingKey === 'summary' ? 'Regenerating…' : 'Regenerate Section'}
          </button>
        </div>
        <textarea
          rows={3}
          className="form-control"
          value={draftResume.summary.text}
          onChange={e => updateSummary(e.target.value)}
          aria-label="Edit professional summary"
          style={{
            background: 'var(--at-bg-primary)',
            color: 'var(--at-text-primary)',
            borderColor: 'var(--at-border)',
            fontSize: '0.86rem',
          }}
        />
      </div>

      {/* Experience */}
      {draftResume.experience.length > 0 && (
        <div
          style={{
            padding: '1rem',
            background: 'var(--at-bg-elevated)',
            border: '1px solid var(--at-border)',
            borderRadius: 'var(--at-radius-md)',
            display: 'flex',
            flexDirection: 'column',
            gap: '1rem',
          }}
        >
          <div className="d-flex justify-content-between align-items-center">
            <h4 style={{ margin: 0, fontSize: '0.95rem', fontWeight: 700 }}>Experience</h4>
            <button
              type="button"
              className="btn-at-secondary"
              style={{ fontSize: '0.74rem', padding: '0.3rem 0.75rem' }}
              disabled={regeneratingKey === 'experience'}
              onClick={() => onRegenerateSection('experience')}
            >
              <i className="bi bi-stars me-1" />
              {regeneratingKey === 'experience' ? 'Regenerating…' : 'Regenerate Section'}
            </button>
          </div>

          {draftResume.experience.map(exp => (
            <div
              key={exp.id}
              style={{
                padding: '0.85rem',
                background: 'rgba(255,255,255,0.02)',
                border: '1px solid var(--at-border-subtle)',
                borderRadius: 'var(--at-radius)',
              }}
            >
              <div className="d-flex justify-content-between align-items-center mb-2 flex-wrap gap-2">
                <div style={{ fontSize: '0.86rem', fontWeight: 700, color: 'var(--at-text-primary)' }}>
                  {exp.title} — {exp.company}{' '}
                  <span style={{ fontWeight: 400, color: 'var(--at-text-muted)' }}>({exp.dates})</span>
                </div>
                <button
                  type="button"
                  className="btn-at-ghost"
                  style={{ fontSize: '0.72rem', padding: '0.2rem 0.6rem', border: '1px solid var(--at-border-subtle)' }}
                  disabled={regeneratingKey === `experience:${exp.id}`}
                  onClick={() => onRegenerateSection('experience', exp.id)}
                >
                  <i className="bi bi-arrow-clockwise me-1" />
                  {regeneratingKey === `experience:${exp.id}` ? 'Regenerating…' : 'Regenerate Item'}
                </button>
              </div>
              <div style={{ display: 'flex', flexDirection: 'column', gap: '0.5rem' }}>
                {exp.bullets.map((b, idx) => (
                  <textarea
                    key={b.id}
                    rows={2}
                    className="form-control"
                    value={b.text}
                    onChange={e => updateExperienceBullet(exp.id, b.id, e.target.value)}
                    aria-label={`Experience bullet ${idx + 1} for ${exp.company}`}
                    style={{
                      background: 'var(--at-bg-primary)',
                      color: 'var(--at-text-primary)',
                      borderColor: 'var(--at-border)',
                      fontSize: '0.84rem',
                    }}
                  />
                ))}
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Projects */}
      {draftResume.projects.length > 0 && (
        <div
          style={{
            padding: '1rem',
            background: 'var(--at-bg-elevated)',
            border: '1px solid var(--at-border)',
            borderRadius: 'var(--at-radius-md)',
            display: 'flex',
            flexDirection: 'column',
            gap: '1rem',
          }}
        >
          <div className="d-flex justify-content-between align-items-center">
            <h4 style={{ margin: 0, fontSize: '0.95rem', fontWeight: 700 }}>Projects</h4>
            <button
              type="button"
              className="btn-at-secondary"
              style={{ fontSize: '0.74rem', padding: '0.3rem 0.75rem' }}
              disabled={regeneratingKey === 'projects'}
              onClick={() => onRegenerateSection('projects')}
            >
              <i className="bi bi-stars me-1" />
              {regeneratingKey === 'projects' ? 'Regenerating…' : 'Regenerate Section'}
            </button>
          </div>

          {draftResume.projects.map(proj => (
            <div
              key={proj.id}
              style={{
                padding: '0.85rem',
                background: 'rgba(255,255,255,0.02)',
                border: '1px solid var(--at-border-subtle)',
                borderRadius: 'var(--at-radius)',
              }}
            >
              <div className="d-flex justify-content-between align-items-center mb-2 flex-wrap gap-2">
                <div style={{ fontSize: '0.86rem', fontWeight: 700, color: 'var(--at-text-primary)' }}>
                  {proj.name}
                  {proj.techStack && (
                    <span style={{ fontWeight: 400, color: 'var(--at-text-muted)' }}> | {proj.techStack}</span>
                  )}
                </div>
                <button
                  type="button"
                  className="btn-at-ghost"
                  style={{ fontSize: '0.72rem', padding: '0.2rem 0.6rem', border: '1px solid var(--at-border-subtle)' }}
                  disabled={regeneratingKey === `projects:${proj.id}`}
                  onClick={() => onRegenerateSection('projects', proj.id)}
                >
                  <i className="bi bi-arrow-clockwise me-1" />
                  {regeneratingKey === `projects:${proj.id}` ? 'Regenerating…' : 'Regenerate Item'}
                </button>
              </div>
              <div style={{ display: 'flex', flexDirection: 'column', gap: '0.5rem' }}>
                {proj.bullets.map((b, idx) => (
                  <textarea
                    key={b.id}
                    rows={2}
                    className="form-control"
                    value={b.text}
                    onChange={e => updateProjectBullet(proj.id, b.id, e.target.value)}
                    aria-label={`Project bullet ${idx + 1} for ${proj.name}`}
                    style={{
                      background: 'var(--at-bg-primary)',
                      color: 'var(--at-text-primary)',
                      borderColor: 'var(--at-border)',
                      fontSize: '0.84rem',
                    }}
                  />
                ))}
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Achievements */}
      {draftResume.awards.length > 0 && (
        <div
          style={{
            padding: '1rem',
            background: 'var(--at-bg-elevated)',
            border: '1px solid var(--at-border)',
            borderRadius: 'var(--at-radius-md)',
            display: 'flex',
            flexDirection: 'column',
            gap: '0.65rem',
          }}
        >
          <div className="d-flex justify-content-between align-items-center">
            <h4 style={{ margin: 0, fontSize: '0.95rem', fontWeight: 700 }}>Achievements & Awards</h4>
            <button
              type="button"
              className="btn-at-secondary"
              style={{ fontSize: '0.74rem', padding: '0.3rem 0.75rem' }}
              disabled={regeneratingKey === 'achievements'}
              onClick={() => onRegenerateSection('achievements')}
            >
              <i className="bi bi-stars me-1" />
              {regeneratingKey === 'achievements' ? 'Regenerating…' : 'Regenerate Section'}
            </button>
          </div>
          {draftResume.awards.map((award, idx) => (
            <textarea
              key={award.id}
              rows={2}
              className="form-control"
              value={award.text}
              onChange={e => updateAward(award.id, e.target.value)}
              aria-label={`Achievement ${idx + 1}`}
              style={{
                background: 'var(--at-bg-primary)',
                color: 'var(--at-text-primary)',
                borderColor: 'var(--at-border)',
                fontSize: '0.84rem',
              }}
            />
          ))}
        </div>
      )}
    </div>
  );
};

export default EditResumeTab;
