import { useState, useMemo, useCallback } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import {
  AnalysisResult,
  BulletComparison,
  ReanalyzeResult,
  StructuredResume,
  TailoredResumeResult,
  ValidationReport,
} from '../../types';
import {
  downloadTailoredDocx,
  downloadTailoredPdf,
  generateTailoredResumeWithProgress,
  reanalyzeTailoredResume,
  regenerateResumeSection,
  validateTailoredResume,
} from '../../services/api';
import TailoredResumePreview from './TailoredResumePreview';
import CompareChangesTab from './CompareChangesTab';
import EditResumeTab from './EditResumeTab';

interface AITailoredResumeSectionProps {
  resumeId: string;
  jobDescriptionText: string;
  originalResult: AnalysisResult;
}

const GENERATION_STEPS = [
  'Extracting resume information',
  'Identifying relevant keywords',
  'Optimizing professional summary',
  'Enhancing experience descriptions',
  'Optimizing project descriptions',
  'Validating factual accuracy',
  'Preparing downloadable resume',
];

const FEATURE_INDICATORS = [
  { icon: 'bi-shield-check', label: 'Evidence-based optimization' },
  { icon: 'bi-ban', label: 'No fabricated skills' },
  { icon: 'bi-file-earmark-check', label: 'ATS-friendly formatting' },
  { icon: 'bi-file-earmark-arrow-down', label: 'PDF and Word downloads' },
];

type ActiveTab = 'preview' | 'compare' | 'edit';

const cloneResume = (r: StructuredResume): StructuredResume =>
  JSON.parse(JSON.stringify(r)) as StructuredResume;

const AITailoredResumeSection = ({
  resumeId,
  jobDescriptionText,
  originalResult,
}: AITailoredResumeSectionProps) => {
  const [status, setStatus] = useState<'idle' | 'generating' | 'ready' | 'error'>('idle');
  const [currentStep, setCurrentStep] = useState<number>(0);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const [tailorData, setTailorData] = useState<TailoredResumeResult | null>(null);
  const [activeTab, setActiveTab] = useState<ActiveTab>('preview');
  const [companyName, setCompanyName] = useState<string>('');

  // Accept/Reject decisions per comparison item
  const [decisionMap, setDecisionMap] = useState<Record<string, 'accepted' | 'rejected'>>({});

  // Manual edit draft & undo history
  const [draftResume, setDraftResume] = useState<StructuredResume | null>(null);
  const [editHistory, setEditHistory] = useState<StructuredResume[]>([]);
  const [hasManualEdits, setHasManualEdits] = useState(false);

  const [isSavingEdits, setIsSavingEdits] = useState(false);
  const [regeneratingKey, setRegeneratingKey] = useState<string | null>(null);
  const [lastValidationReport, setLastValidationReport] = useState<ValidationReport | null>(null);
  const [actionBanner, setActionBanner] = useState<string | null>(null);

  // Download states
  const [downloadingType, setDownloadingType] = useState<'pdf' | 'docx' | null>(null);
  const [downloadError, setDownloadError] = useState<string | null>(null);

  // Re-analysis states
  const [isReanalyzing, setIsReanalyzing] = useState(false);
  const [reanalyzeResult, setReanalyzeResult] = useState<ReanalyzeResult | null>(null);
  const [reanalyzeError, setReanalyzeError] = useState<string | null>(null);

  // Effective resume merges accepted/rejected decisions unless user manually edited in Edit tab
  const effectiveResume = useMemo<StructuredResume | null>(() => {
    if (!tailorData) return null;
    if (hasManualEdits && draftResume) return draftResume;

    const base = cloneResume(tailorData.structuredOptimized);
    const orig = tailorData.structuredOriginal;

    if (decisionMap['summary'] === 'rejected') {
      base.summary.text = orig.summary.text;
    }

    base.experience = base.experience.map((exp, ei) => ({
      ...exp,
      bullets: exp.bullets.map((b, bi) => {
        if (decisionMap[b.id] === 'rejected') {
          const origBullet = orig.experience[ei]?.bullets[bi];
          return origBullet ? { ...b, text: origBullet.text } : b;
        }
        return b;
      }),
    }));

    base.projects = base.projects.map((proj, pi) => ({
      ...proj,
      bullets: proj.bullets.map((b, bi) => {
        if (decisionMap[b.id] === 'rejected') {
          const origBullet = orig.projects[pi]?.bullets[bi];
          return origBullet ? { ...b, text: origBullet.text } : b;
        }
        return b;
      }),
    }));

    base.awards = base.awards.map((award, ai) => {
      if (decisionMap[award.id] === 'rejected') {
        const origAward = orig.awards[ai];
        return origAward ? { ...award, text: origAward.text } : award;
      }
      return award;
    });

    return base;
  }, [tailorData, decisionMap, hasManualEdits, draftResume]);

  const handleGenerate = useCallback(async () => {
    if (!resumeId || !jobDescriptionText.trim()) {
      setErrorMessage('Resume ID or job description is missing. Please run a fresh analysis first.');
      setStatus('error');
      return;
    }

    setStatus('generating');
    setCurrentStep(0);
    setErrorMessage(null);
    setReanalyzeResult(null);
    setReanalyzeError(null);
    setDownloadError(null);
    setActionBanner(null);

    try {
      const data = await generateTailoredResumeWithProgress(
        {
          resumeId,
          jobDescriptionText,
          companyName: companyName.trim() || undefined,
          customStructuredResume: hasManualEdits && draftResume ? draftResume : undefined,
        },
        stepIdx => setCurrentStep(stepIdx)
      );

      setTailorData(data);
      setCompanyName(data.companyName || 'TargetCompany');
      setDraftResume(cloneResume(data.structuredOptimized));
      setEditHistory([]);
      setHasManualEdits(false);
      setLastValidationReport(data.validationReport);

      const initialDecisions: Record<string, 'accepted' | 'rejected'> = {};
      data.comparisons.forEach(c => {
        initialDecisions[c.id] = 'accepted';
      });
      setDecisionMap(initialDecisions);

      setStatus('ready');
      setActiveTab('preview');
    } catch (err) {
      setErrorMessage(err instanceof Error ? err.message : 'Failed to generate tailored resume.');
      setStatus('error');
    }
  }, [resumeId, jobDescriptionText, companyName, hasManualEdits, draftResume]);

  const handleToggleDecision = useCallback(
    (comparisonId: string, decision: 'accepted' | 'rejected') => {
      setHasManualEdits(false);
      setDecisionMap(prev => {
        const next = { ...prev, [comparisonId]: decision };
        // Sync draftResume to match updated decisions
        if (tailorData) {
          const synced = cloneResume(tailorData.structuredOptimized);
          const orig = tailorData.structuredOriginal;
          if (next['summary'] === 'rejected') synced.summary.text = orig.summary.text;
          synced.experience = synced.experience.map((exp, ei) => ({
            ...exp,
            bullets: exp.bullets.map((b, bi) =>
              next[b.id] === 'rejected' && orig.experience[ei]?.bullets[bi]
                ? { ...b, text: orig.experience[ei].bullets[bi].text }
                : b
            ),
          }));
          synced.projects = synced.projects.map((proj, pi) => ({
            ...proj,
            bullets: proj.bullets.map((b, bi) =>
              next[b.id] === 'rejected' && orig.projects[pi]?.bullets[bi]
                ? { ...b, text: orig.projects[pi].bullets[bi].text }
                : b
            ),
          }));
          synced.awards = synced.awards.map((a, ai) =>
            next[a.id] === 'rejected' && orig.awards[ai]
              ? { ...a, text: orig.awards[ai].text }
              : a
          );
          setDraftResume(synced);
        }
        return next;
      });
    },
    [tailorData]
  );

  const handleAcceptAll = useCallback(() => {
    if (!tailorData) return;
    const all: Record<string, 'accepted' | 'rejected'> = {};
    tailorData.comparisons.forEach(c => {
      all[c.id] = 'accepted';
    });
    setHasManualEdits(false);
    setDecisionMap(all);
    setDraftResume(cloneResume(tailorData.structuredOptimized));
  }, [tailorData]);

  const handleRejectAll = useCallback(() => {
    if (!tailorData) return;
    const all: Record<string, 'accepted' | 'rejected'> = {};
    tailorData.comparisons.forEach(c => {
      all[c.id] = 'rejected';
    });
    setHasManualEdits(false);
    setDecisionMap(all);
    setDraftResume(cloneResume(tailorData.structuredOriginal));
  }, [tailorData]);

  const handleDraftChange = useCallback(
    (updated: StructuredResume) => {
      if (draftResume) {
        setEditHistory(prev => [...prev.slice(-19), cloneResume(draftResume)]);
      }
      setDraftResume(updated);
      setHasManualEdits(true);
    },
    [draftResume]
  );

  const handleUndo = useCallback(() => {
    setEditHistory(prev => {
      if (prev.length === 0) return prev;
      const previous = prev[prev.length - 1];
      setDraftResume(previous);
      setHasManualEdits(true);
      return prev.slice(0, -1);
    });
  }, []);

  const handleRestoreOriginal = useCallback(() => {
    if (!tailorData) return;
    if (draftResume) {
      setEditHistory(prev => [...prev.slice(-19), cloneResume(draftResume)]);
    }
    setDraftResume(cloneResume(tailorData.structuredOriginal));
    setHasManualEdits(true);
    setActionBanner('Restored to original uploaded resume wording.');
  }, [tailorData, draftResume]);

  const handleSaveEdits = useCallback(async () => {
    if (!tailorData || !draftResume) return;
    setIsSavingEdits(true);
    setActionBanner(null);

    try {
      const { validatedResume, validationReport } = await validateTailoredResume({
        originalResume: tailorData.structuredOriginal,
        candidateResume: draftResume,
        allowedKeywords: tailorData.keywordClassification.allowedKeywords,
      });

      // Preserve user contact corrections while enforcing factual validation on rewritten bullets
      const finalSaved: StructuredResume = {
        ...validatedResume,
        contact: draftResume.contact,
      };

      setDraftResume(finalSaved);
      setHasManualEdits(true);
      setLastValidationReport(validationReport);
      setTailorData(prev =>
        prev
          ? {
              ...prev,
              structuredOptimized: finalSaved,
              validationReport,
            }
          : prev
      );
      setActionBanner(
        validationReport.revertedCount > 0
          ? `Saved with ${validationReport.revertedCount} unsupported edit(s) reverted to original.`
          : 'Changes validated and saved. Downloads and re-analysis will use your updated resume.'
      );
    } catch (err) {
      setActionBanner(err instanceof Error ? err.message : 'Failed to validate and save edits.');
    } finally {
      setIsSavingEdits(false);
    }
  }, [tailorData, draftResume]);

  const handleRegenerateSection = useCallback(
    async (sectionType: 'summary' | 'experience' | 'projects' | 'achievements', itemId?: string) => {
      if (!tailorData || !effectiveResume) return;
      const key = itemId ? `${sectionType}:${itemId}` : sectionType;
      setRegeneratingKey(key);
      setActionBanner(null);

      try {
        const res = await regenerateResumeSection({
          resumeId,
          jobDescriptionText,
          sectionType,
          itemId,
          currentResume: effectiveResume,
          originalResume: tailorData.structuredOriginal,
          allowedKeywords: tailorData.keywordClassification.allowedKeywords,
        });

        setDraftResume(cloneResume(res.structuredOptimized));
        setHasManualEdits(true);
        setLastValidationReport(res.validationReport);

        // Merge updated comparisons for the regenerated section
        setTailorData(prev => {
          if (!prev) return prev;
          const updatedMap = new Map<string, BulletComparison>(
            res.comparisons.map(c => [c.id, c])
          );
          return {
            ...prev,
            structuredOptimized: res.structuredOptimized,
            validationReport: res.validationReport,
            comparisons: prev.comparisons.map(c => updatedMap.get(c.id) || c),
          };
        });

        setActionBanner(`Regenerated ${sectionType} section using verified evidence.`);
      } catch (err) {
        setActionBanner(err instanceof Error ? err.message : 'Failed to regenerate section.');
      } finally {
        setRegeneratingKey(null);
      }
    },
    [tailorData, effectiveResume, resumeId, jobDescriptionText]
  );

  const handleDownload = useCallback(
    async (format: 'pdf' | 'docx') => {
      if (!effectiveResume) return;
      setDownloadingType(format);
      setDownloadError(null);
      try {
        if (format === 'pdf') {
          await downloadTailoredPdf(effectiveResume, companyName);
        } else {
          await downloadTailoredDocx(effectiveResume, companyName);
        }
      } catch (err) {
        setDownloadError(
          err instanceof Error
            ? err.message
            : `Failed to generate ${format.toUpperCase()} document.`
        );
      } finally {
        setDownloadingType(null);
      }
    },
    [effectiveResume, companyName]
  );

  const handleReanalyze = useCallback(async () => {
    if (!effectiveResume) return;
    setIsReanalyzing(true);
    setReanalyzeError(null);

    try {
      const res = await reanalyzeTailoredResume({
        tailoredResume: effectiveResume,
        jobDescriptionText,
        originalScore: originalResult.overallScore,
        originalMatchedSkills: originalResult.matchedSkills,
        originalMatchedKeywords: originalResult.keywordAnalysis?.matched || [],
      });
      setReanalyzeResult(res);
    } catch (err) {
      setReanalyzeError(
        err instanceof Error ? err.message : 'Re-analysis failed. Please try again.'
      );
    } finally {
      setIsReanalyzing(false);
    }
  }, [effectiveResume, jobDescriptionText, originalResult]);

  return (
    <section
      id="ai-tailored-resume"
      className="at-card mt-4"
      aria-labelledby="ai-tailored-resume-title"
      style={{
        background: 'linear-gradient(145deg, rgba(17,24,39,0.96) 0%, rgba(21,30,48,0.96) 100%)',
        border: '1px solid var(--at-border-hover)',
      }}
    >
      {/* Section Header */}
      <div className="d-flex flex-wrap align-items-start justify-content-between gap-4 mb-4">
        <div style={{ maxWidth: 680 }}>
          <div className="at-section-label mb-2">
            <i className="bi bi-magic" />
            AI Resume Optimizer
          </div>
          <h2
            id="ai-tailored-resume-title"
            style={{
              fontSize: 'clamp(1.35rem, 2.5vw, 1.75rem)',
              fontWeight: 800,
              color: 'var(--at-text-primary)',
              marginBottom: '0.5rem',
            }}
          >
            AI-Tailored Resume
          </h2>
          <p style={{ color: 'var(--at-text-secondary)', fontSize: '0.92rem', marginBottom: '1rem', lineHeight: 1.6 }}>
            Generate a professionally optimized resume tailored to this job description using your existing skills, experience and qualifications.
          </p>

          {/* Feature Indicators */}
          <div className="d-flex flex-wrap gap-2">
            {FEATURE_INDICATORS.map(item => (
              <span
                key={item.label}
                className="at-badge at-badge-accent"
                style={{ fontSize: '0.75rem', padding: '0.35rem 0.75rem' }}
              >
                <i className={`bi ${item.icon}`} aria-hidden="true" />
                {item.label}
              </span>
            ))}
          </div>
        </div>

        <div className="d-flex flex-column align-items-stretch align-items-md-end gap-2">
          <button
            type="button"
            className="btn-at-analyze"
            style={{ padding: '0.85rem 2rem', fontSize: '0.95rem', minWidth: 230 }}
            onClick={handleGenerate}
            disabled={status === 'generating'}
          >
            {status === 'generating' ? (
              <>
                <span className="at-spinner at-spinner-sm me-2" style={{ borderTopColor: '#fff' }} aria-hidden="true" />
                Generating Tailored Resume…
              </>
            ) : status === 'ready' ? (
              <>
                <i className="bi bi-arrow-repeat me-2" aria-hidden="true" />
                Regenerate Tailored Resume
              </>
            ) : (
              <>
                <i className="bi bi-stars me-2" aria-hidden="true" />
                Generate Tailored Resume
              </>
            )}
          </button>
          <span style={{ fontSize: '0.73rem', color: 'var(--at-text-muted)' }}>
            Original resume remains untouched as the source of truth
          </span>
        </div>
      </div>

      {/* Generation Error */}
      <AnimatePresence>
        {status === 'error' && errorMessage && (
          <motion.div
            initial={{ opacity: 0, y: -8 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0 }}
            className="alert alert-danger d-flex align-items-center justify-content-between gap-3"
            role="alert"
          >
            <div>
              <i className="bi bi-exclamation-triangle-fill me-2" />
              <strong>Generation failed:</strong> {errorMessage}
            </div>
            <button type="button" className="btn-at-secondary" style={{ fontSize: '0.78rem', padding: '0.35rem 0.9rem' }} onClick={handleGenerate}>
              Retry
            </button>
          </motion.div>
        )}
      </AnimatePresence>

      {/* 7-Step Loading Progress */}
      <AnimatePresence>
        {status === 'generating' && (
          <motion.div
            initial={{ opacity: 0, y: 10 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0 }}
            style={{
              padding: '1.25rem',
              background: 'var(--at-bg-elevated)',
              border: '1px solid var(--at-border)',
              borderRadius: 'var(--at-radius-md)',
            }}
            aria-live="polite"
          >
            <div className="d-flex justify-content-between align-items-center mb-3">
              <span style={{ fontSize: '0.88rem', fontWeight: 700, color: 'var(--at-text-primary)' }}>
                Optimizing your resume with factual guardrails…
              </span>
              <span style={{ fontFamily: 'var(--at-font-mono)', fontSize: '0.78rem', color: 'var(--at-cyan)' }}>
                Step {Math.min(currentStep + 1, GENERATION_STEPS.length)} / {GENERATION_STEPS.length}
              </span>
            </div>
            <div className="row g-2">
              {GENERATION_STEPS.map((label, idx) => {
                const isDone = idx < currentStep;
                const isActive = idx === currentStep;
                return (
                  <div key={label} className="col-md-6 col-lg-4">
                    <div
                      style={{
                        display: 'flex',
                        alignItems: 'center',
                        gap: '0.6rem',
                        padding: '0.6rem 0.8rem',
                        borderRadius: 'var(--at-radius)',
                        background: isDone
                          ? 'rgba(34, 197, 94, 0.08)'
                          : isActive
                          ? 'rgba(99, 102, 241, 0.14)'
                          : 'rgba(255, 255, 255, 0.02)',
                        border: `1px solid ${
                          isDone
                            ? 'rgba(34, 197, 94, 0.25)'
                            : isActive
                            ? 'rgba(99, 102, 241, 0.45)'
                            : 'var(--at-border-subtle)'
                        }`,
                        fontSize: '0.8rem',
                        color: isDone
                          ? 'var(--at-success-light)'
                          : isActive
                          ? 'var(--at-text-primary)'
                          : 'var(--at-text-muted)',
                      }}
                    >
                      {isDone ? (
                        <i className="bi bi-check-circle-fill" style={{ color: 'var(--at-success)' }} />
                      ) : isActive ? (
                        <span className="at-spinner at-spinner-sm" style={{ width: 14, height: 14 }} />
                      ) : (
                        <i className="bi bi-circle" style={{ fontSize: '0.75rem' }} />
                      )}
                      <span>{idx + 1}. {label}</span>
                    </div>
                  </div>
                );
              })}
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Ready Workspace */}
      {status === 'ready' && tailorData && effectiveResume && (
        <motion.div initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.35 }}>
          {/* Incomplete Extraction Warning */}
          {!tailorData.structuredOriginal.extractionStatus.isComplete && (
            <div className="alert alert-warning d-flex flex-wrap align-items-center justify-content-between gap-2 mb-3" role="alert">
              <div style={{ fontSize: '0.83rem' }}>
                <i className="bi bi-exclamation-circle me-2" />
                <strong>Partial extraction detected:</strong> Missing{' '}
                {tailorData.structuredOriginal.extractionStatus.missingFields.join(', ')}. You can review and correct these in the Edit Resume tab.
              </div>
              <button
                type="button"
                className="btn-at-secondary"
                style={{ fontSize: '0.75rem', padding: '0.3rem 0.75rem' }}
                onClick={() => setActiveTab('edit')}
              >
                Review Extracted Info
              </button>
            </div>
          )}

          {/* Validation & Keyword Support Summary */}
          <div
            className="row g-2 mb-3"
            style={{
              padding: '0.85rem',
              background: 'rgba(255,255,255,0.02)',
              border: '1px solid var(--at-border-subtle)',
              borderRadius: 'var(--at-radius-md)',
            }}
          >
            <div className="col-sm-6 col-lg-3">
              <div style={{ fontSize: '0.7rem', color: 'var(--at-text-muted)', textTransform: 'uppercase', fontWeight: 700 }}>
                Directly Supported Keywords
              </div>
              <div style={{ fontSize: '1.05rem', fontWeight: 800, color: 'var(--at-success-light)', fontFamily: 'var(--at-font-mono)' }}>
                {tailorData.keywordClassification.directlySupported.length}
              </div>
            </div>
            <div className="col-sm-6 col-lg-3">
              <div style={{ fontSize: '0.7rem', color: 'var(--at-text-muted)', textTransform: 'uppercase', fontWeight: 700 }}>
                Verified Semantic Keywords
              </div>
              <div style={{ fontSize: '1.05rem', fontWeight: 800, color: 'var(--at-cyan)', fontFamily: 'var(--at-font-mono)' }}>
                {tailorData.keywordClassification.semanticallySupported.filter(k => k.verified).length}
              </div>
            </div>
            <div className="col-sm-6 col-lg-3">
              <div style={{ fontSize: '0.7rem', color: 'var(--at-text-muted)', textTransform: 'uppercase', fontWeight: 700 }}>
                Blocked Unsupported/Ambiguous
              </div>
              <div style={{ fontSize: '1.05rem', fontWeight: 800, color: 'var(--at-warning-light)', fontFamily: 'var(--at-font-mono)' }}>
                {tailorData.keywordClassification.forbiddenKeywords.length}
              </div>
            </div>
            <div className="col-sm-6 col-lg-3">
              <div style={{ fontSize: '0.7rem', color: 'var(--at-text-muted)', textTransform: 'uppercase', fontWeight: 700 }}>
                Factual Guard Status
              </div>
              <div style={{ fontSize: '0.88rem', fontWeight: 700, color: 'var(--at-success-light)' }}>
                <i className="bi bi-patch-check-fill me-1" />
                {lastValidationReport && lastValidationReport.revertedCount > 0
                  ? `${lastValidationReport.revertedCount} Unsafe Edit(s) Reverted`
                  : 'All Immutable Fields Verified'}
              </div>
            </div>
          </div>

          {actionBanner && (
            <div className="alert alert-info py-2 px-3 mb-3" role="status" style={{ fontSize: '0.82rem' }}>
              <i className="bi bi-check-circle me-2" />
              {actionBanner}
            </div>
          )}

          {/* Action Bar: Tabs + Filename Company + Downloads + Re-analyze */}
          <div className="d-flex flex-wrap align-items-center justify-content-between gap-3 mb-3">
            {/* 3 Tabs */}
            <div className="d-flex flex-wrap gap-2" role="tablist" aria-label="Tailored resume views">
              {[
                { id: 'preview' as const, label: 'Suggested Resume', icon: 'bi-file-earmark-text' },
                { id: 'compare' as const, label: 'Compare Changes', icon: 'bi-layout-split' },
                { id: 'edit' as const, label: 'Edit Resume', icon: 'bi-pencil-square' },
              ].map(tab => {
                const isActive = activeTab === tab.id;
                return (
                  <button
                    key={tab.id}
                    type="button"
                    role="tab"
                    aria-selected={isActive}
                    className={isActive ? 'btn-at-primary' : 'btn-at-secondary'}
                    style={{ fontSize: '0.82rem', padding: '0.5rem 1.1rem' }}
                    onClick={() => setActiveTab(tab.id)}
                  >
                    <i className={`bi ${tab.icon} me-1`} aria-hidden="true" />
                    {tab.label}
                  </button>
                );
              })}
            </div>

            {/* Download & Re-analyze Controls */}
            <div className="d-flex flex-wrap align-items-center gap-2">
              <div className="d-flex align-items-center gap-1">
                <label htmlFor="target-company-input" style={{ fontSize: '0.73rem', color: 'var(--at-text-muted)', whiteSpace: 'nowrap' }}>
                  Company:
                </label>
                <input
                  id="target-company-input"
                  type="text"
                  value={companyName}
                  onChange={e => setCompanyName(e.target.value)}
                  placeholder="TargetCompany"
                  className="form-control form-control-sm"
                  style={{
                    width: 140,
                    background: 'var(--at-bg-primary)',
                    color: 'var(--at-text-primary)',
                    borderColor: 'var(--at-border)',
                    fontSize: '0.78rem',
                  }}
                />
              </div>

              <button
                type="button"
                className="btn-at-primary"
                style={{ fontSize: '0.8rem', padding: '0.5rem 1rem' }}
                onClick={() => handleDownload('pdf')}
                disabled={downloadingType !== null}
              >
                <i className="bi bi-file-earmark-pdf me-1" />
                {downloadingType === 'pdf' ? 'Preparing PDF…' : 'Download PDF'}
              </button>

              <button
                type="button"
                className="btn-at-secondary"
                style={{ fontSize: '0.8rem', padding: '0.5rem 1rem' }}
                onClick={() => handleDownload('docx')}
                disabled={downloadingType !== null}
              >
                <i className="bi bi-file-earmark-word me-1" />
                {downloadingType === 'docx' ? 'Preparing Word…' : 'Download Word'}
              </button>

              <button
                type="button"
                className="btn-at-secondary"
                style={{
                  fontSize: '0.8rem',
                  padding: '0.5rem 1rem',
                  borderColor: 'var(--at-cyan)',
                  color: 'var(--at-cyan-light)',
                }}
                onClick={handleReanalyze}
                disabled={isReanalyzing}
              >
                <i className="bi bi-graph-up-arrow me-1" />
                {isReanalyzing ? 'Re-analyzing…' : 'Re-analyze Tailored Resume'}
              </button>
            </div>
          </div>

          {downloadError && (
            <div className="alert alert-danger py-2 px-3 mb-3" role="alert" style={{ fontSize: '0.82rem' }}>
              <i className="bi bi-exclamation-triangle me-2" />
              {downloadError}
            </div>
          )}

          {reanalyzeError && (
            <div className="alert alert-danger py-2 px-3 mb-3" role="alert" style={{ fontSize: '0.82rem' }}>
              <i className="bi bi-exclamation-triangle me-2" />
              {reanalyzeError}
            </div>
          )}

          {/* Updated ATS Score Comparison Panel */}
          {reanalyzeResult && (
            <div
              className="mb-4"
              style={{
                padding: '1.1rem 1.25rem',
                background: 'rgba(6, 182, 212, 0.06)',
                border: '1px solid rgba(6, 182, 212, 0.3)',
                borderRadius: 'var(--at-radius-md)',
              }}
            >
              <div className="d-flex flex-wrap align-items-center justify-content-between gap-3 mb-3">
                <div>
                  <div className="at-section-label mb-1">
                    <i className="bi bi-speedometer2" />
                    Actual ATS Re-Analysis (Same Job Description)
                  </div>
                  <div style={{ fontSize: '0.82rem', color: 'var(--at-text-secondary)' }}>
                    Evaluated through the full RAG + Groq scoring pipeline with zero artificial score inflation.
                  </div>
                </div>

                <div className="d-flex align-items-center gap-4">
                  <div className="text-center">
                    <div style={{ fontSize: '0.7rem', color: 'var(--at-text-muted)', textTransform: 'uppercase' }}>Original Score</div>
                    <div style={{ fontSize: '1.4rem', fontWeight: 800, fontFamily: 'var(--at-font-mono)', color: 'var(--at-text-secondary)' }}>
                      {reanalyzeResult.originalScore}
                    </div>
                  </div>
                  <i className="bi bi-arrow-right" style={{ color: 'var(--at-cyan)', fontSize: '1.2rem' }} />
                  <div className="text-center">
                    <div style={{ fontSize: '0.7rem', color: 'var(--at-text-muted)', textTransform: 'uppercase' }}>Optimized Score</div>
                    <div style={{ fontSize: '1.4rem', fontWeight: 800, fontFamily: 'var(--at-font-mono)', color: 'var(--at-cyan-light)' }}>
                      {reanalyzeResult.optimizedScore}
                    </div>
                  </div>
                  <div className="text-center">
                    <div style={{ fontSize: '0.7rem', color: 'var(--at-text-muted)', textTransform: 'uppercase' }}>Difference</div>
                    <div
                      style={{
                        fontSize: '1.25rem',
                        fontWeight: 800,
                        fontFamily: 'var(--at-font-mono)',
                        color:
                          reanalyzeResult.scoreDifference > 0
                            ? 'var(--at-success-light)'
                            : reanalyzeResult.scoreDifference < 0
                            ? 'var(--at-danger-light)'
                            : 'var(--at-text-secondary)',
                      }}
                    >
                      {reanalyzeResult.scoreDifference > 0
                        ? `+${reanalyzeResult.scoreDifference}`
                        : reanalyzeResult.scoreDifference}
                    </div>
                  </div>
                </div>
              </div>

              <div className="row g-3">
                <div className="col-md-6">
                  <div style={{ fontSize: '0.75rem', fontWeight: 700, color: 'var(--at-success-light)', marginBottom: '0.4rem' }}>
                    Newly Matched Supported Keywords ({reanalyzeResult.newlyMatchedSupportedKeywords.length})
                  </div>
                  <div className="d-flex flex-wrap gap-1">
                    {reanalyzeResult.newlyMatchedSupportedKeywords.length > 0 ? (
                      reanalyzeResult.newlyMatchedSupportedKeywords.map(k => (
                        <span key={k} className="at-badge at-badge-success" style={{ fontSize: '0.72rem' }}>
                          {k}
                        </span>
                      ))
                    ) : (
                      <span style={{ fontSize: '0.78rem', color: 'var(--at-text-muted)' }}>
                        All supported keywords were already matched in your original resume.
                      </span>
                    )}
                  </div>
                </div>

                <div className="col-md-6">
                  <div style={{ fontSize: '0.75rem', fontWeight: 700, color: 'var(--at-warning-light)', marginBottom: '0.4rem' }}>
                    Remaining Skill Gaps ({reanalyzeResult.remainingSkillGaps.length})
                  </div>
                  <div className="d-flex flex-wrap gap-1">
                    {reanalyzeResult.remainingSkillGaps.length > 0 ? (
                      reanalyzeResult.remainingSkillGaps.map(k => (
                        <span key={k} className="at-badge at-badge-warning" style={{ fontSize: '0.72rem' }}>
                          {k}
                        </span>
                      ))
                    ) : (
                      <span style={{ fontSize: '0.78rem', color: 'var(--at-success-light)' }}>
                        No remaining skill gaps identified!
                      </span>
                    )}
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* Tab Panels */}
          <div role="tabpanel">
            {activeTab === 'preview' && <TailoredResumePreview resume={effectiveResume} />}
            {activeTab === 'compare' && (
              <CompareChangesTab
                comparisons={tailorData.comparisons}
                decisionMap={decisionMap}
                onToggleDecision={handleToggleDecision}
                onAcceptAll={handleAcceptAll}
                onRejectAll={handleRejectAll}
              />
            )}
            {activeTab === 'edit' && draftResume && (
              <EditResumeTab
                draftResume={draftResume}
                originalResume={tailorData.structuredOriginal}
                canUndo={editHistory.length > 0}
                isSaving={isSavingEdits}
                regeneratingKey={regeneratingKey}
                lastValidationReport={lastValidationReport}
                onDraftChange={handleDraftChange}
                onUndo={handleUndo}
                onRestoreOriginal={handleRestoreOriginal}
                onSave={handleSaveEdits}
                onRegenerateSection={handleRegenerateSection}
              />
            )}
          </div>
        </motion.div>
      )}
    </section>
  );
};

export default AITailoredResumeSection;
