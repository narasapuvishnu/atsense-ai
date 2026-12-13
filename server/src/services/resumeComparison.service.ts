import {
  BulletComparison,
  DiffSegment,
  LLMOptimizationOutput,
  StructuredResume,
  ValidationReport,
} from '../schemas/tailoredResume.schema';

export class ResumeComparisonService {
  buildComparison(params: {
    originalResume: StructuredResume;
    validatedResume: StructuredResume;
    llmOutput: LLMOptimizationOutput;
    validationReport: ValidationReport;
    allowedKeywords: string[];
  }): BulletComparison[] {
    const { originalResume, validatedResume, llmOutput, validationReport, allowedKeywords } = params;
    const comparisons: BulletComparison[] = [];

    const rejectedMap = new Map<string, string[]>();
    for (const rej of validationReport.rejectedEdits) {
      rejectedMap.set(`${rej.section}:${rej.itemId}:${rej.bulletId}`, rej.reasons);
    }

    const changeReasonBySection = new Map<string, string>();
    for (const c of llmOutput.changes || []) {
      const key = c.section.toLowerCase();
      if (!changeReasonBySection.has(key)) {
        changeReasonBySection.set(key, c.reason);
      }
    }

    // 1. Summary comparison
    if (originalResume.summary.text || validatedResume.summary.text) {
      const revertReasons = rejectedMap.get('summary:summary:summary');
      const { originalSegments, optimizedSegments } = this.computeWordDiff(
        originalResume.summary.text,
        validatedResume.summary.text,
        allowedKeywords
      );

      comparisons.push({
        id: 'summary',
        section: 'summary',
        parentLabel: 'Professional Summary',
        original: originalResume.summary.text,
        optimized: validatedResume.summary.text,
        evidenceIds: validatedResume.summary.evidenceIds || [],
        keywordsUsed: this.detectKeywordsInText(validatedResume.summary.text, allowedKeywords),
        reason: revertReasons
          ? 'Reverted to original because AI draft failed factual validation.'
          : changeReasonBySection.get('summary') || 'Strengthened summary phrasing with verified skills and role alignment.',
        wasReverted: Boolean(revertReasons),
        revertReasons,
        originalSegments,
        optimizedSegments,
      });
    }

    // 2. Experience comparisons
    const llmExpMap = new Map(llmOutput.experience.map(e => [e.id, e]));
    for (let ei = 0; ei < originalResume.experience.length; ei++) {
      const origExp = originalResume.experience[ei];
      const valExp = validatedResume.experience[ei];
      const llmExp = llmExpMap.get(origExp.id);
      if (!valExp) continue;

      for (let bi = 0; bi < origExp.bullets.length; bi++) {
        const origB = origExp.bullets[bi];
        const valB = valExp.bullets[bi];
        if (!valB) continue;

        const revertReasons = rejectedMap.get(`experience:${origExp.id}:${origB.id}`);
        const llmBullet = llmExp?.bullets.find(b => b.id === origB.id) || llmExp?.bullets[bi];
        const { originalSegments, optimizedSegments } = this.computeWordDiff(
          origB.text,
          valB.text,
          allowedKeywords
        );

        comparisons.push({
          id: origB.id,
          section: 'experience',
          parentId: origExp.id,
          parentLabel: `${origExp.title}${origExp.company ? ` — ${origExp.company}` : ''}`,
          original: origB.text,
          optimized: valB.text,
          evidenceIds: valB.evidenceIds || [origB.evidenceId],
          keywordsUsed:
            llmBullet?.keywordsUsed?.length
              ? llmBullet.keywordsUsed.filter(k => valB.text.toLowerCase().includes(k.toLowerCase()))
              : this.detectKeywordsInText(valB.text, allowedKeywords),
          reason: revertReasons
            ? 'Automatically restored original wording after factual validation flagged unsupported claims.'
            : changeReasonBySection.get('experience') || 'Improved action verbs, clarity, and ATS keyword placement.',
          wasReverted: Boolean(revertReasons),
          revertReasons,
          originalSegments,
          optimizedSegments,
        });
      }
    }

    // 3. Project comparisons
    const llmProjMap = new Map(llmOutput.projects.map(p => [p.id, p]));
    for (let pi = 0; pi < originalResume.projects.length; pi++) {
      const origProj = originalResume.projects[pi];
      const valProj = validatedResume.projects[pi];
      const llmProj = llmProjMap.get(origProj.id);
      if (!valProj) continue;

      for (let bi = 0; bi < origProj.bullets.length; bi++) {
        const origB = origProj.bullets[bi];
        const valB = valProj.bullets[bi];
        if (!valB) continue;

        const revertReasons = rejectedMap.get(`projects:${origProj.id}:${origB.id}`);
        const llmBullet = llmProj?.bullets.find(b => b.id === origB.id) || llmProj?.bullets[bi];
        const { originalSegments, optimizedSegments } = this.computeWordDiff(
          origB.text,
          valB.text,
          allowedKeywords
        );

        comparisons.push({
          id: origB.id,
          section: 'projects',
          parentId: origProj.id,
          parentLabel: origProj.name,
          original: origB.text,
          optimized: valB.text,
          evidenceIds: valB.evidenceIds || [origB.evidenceId],
          keywordsUsed:
            llmBullet?.keywordsUsed?.length
              ? llmBullet.keywordsUsed.filter(k => valB.text.toLowerCase().includes(k.toLowerCase()))
              : this.detectKeywordsInText(valB.text, allowedKeywords),
          reason: revertReasons
            ? 'Automatically restored original wording after factual validation flagged unsupported claims.'
            : changeReasonBySection.get('projects') || 'Refined project impact phrasing while preserving exact technical facts.',
          wasReverted: Boolean(revertReasons),
          revertReasons,
          originalSegments,
          optimizedSegments,
        });
      }
    }

    // 4. Achievement comparisons
    for (let ai = 0; ai < originalResume.awards.length; ai++) {
      const origA = originalResume.awards[ai];
      const valA = validatedResume.awards[ai];
      if (!valA) continue;

      const revertReasons = rejectedMap.get(`achievements:${origA.id}:${origA.id}`);
      const { originalSegments, optimizedSegments } = this.computeWordDiff(
        origA.text,
        valA.text,
        allowedKeywords
      );

      comparisons.push({
        id: origA.id,
        section: 'achievements',
        parentId: origA.id,
        parentLabel: 'Achievements & Awards',
        original: origA.text,
        optimized: valA.text,
        evidenceIds: [origA.evidenceId],
        keywordsUsed: this.detectKeywordsInText(valA.text, allowedKeywords),
        reason: revertReasons
          ? 'Automatically restored original achievement text.'
          : changeReasonBySection.get('achievements') || 'Polished achievement phrasing with numerical facts preserved.',
        wasReverted: Boolean(revertReasons),
        revertReasons,
        originalSegments,
        optimizedSegments,
      });
    }

    return comparisons;
  }

  /**
   * Computes LCS word-level diff segments so the UI can highlight:
   * - Added supported keywords in green ('added_keyword')
   * - Removed wording in red ('removed')
   * - Rewritten phrases/sentences in blue ('rewritten')
   */
  computeWordDiff(
    originalText: string,
    optimizedText: string,
    allowedKeywords: string[]
  ): { originalSegments: DiffSegment[]; optimizedSegments: DiffSegment[] } {
    if (!originalText && !optimizedText) {
      return { originalSegments: [], optimizedSegments: [] };
    }
    if (!originalText) {
      return {
        originalSegments: [],
        optimizedSegments: this.tagAddedText(optimizedText, allowedKeywords),
      };
    }
    if (originalText.trim() === optimizedText.trim()) {
      return {
        originalSegments: [{ text: originalText, type: 'unchanged' }],
        optimizedSegments: [{ text: optimizedText, type: 'unchanged' }],
      };
    }

    const a = originalText.trim().split(/\s+/);
    const b = optimizedText.trim().split(/\s+/);

    // Standard LCS DP table
    const m = a.length;
    const n = b.length;
    const dp: number[][] = Array.from({ length: m + 1 }, () => Array(n + 1).fill(0));

    for (let i = m - 1; i >= 0; i--) {
      for (let j = n - 1; j >= 0; j--) {
        if (a[i].toLowerCase() === b[j].toLowerCase()) {
          dp[i][j] = 1 + dp[i + 1][j + 1];
        } else {
          dp[i][j] = Math.max(dp[i + 1][j], dp[i][j + 1]);
        }
      }
    }

    const origSegs: DiffSegment[] = [];
    const optSegs: DiffSegment[] = [];
    const keywordSet = new Set(allowedKeywords.map(k => k.toLowerCase()));

    let i = 0;
    let j = 0;
    while (i < m && j < n) {
      if (a[i].toLowerCase() === b[j].toLowerCase()) {
        this.pushSegment(origSegs, a[i], 'unchanged');
        this.pushSegment(optSegs, b[j], 'unchanged');
        i++;
        j++;
      } else if (dp[i + 1][j] >= dp[i][j + 1]) {
        this.pushSegment(origSegs, a[i], 'removed');
        i++;
      } else {
        const cleanTok = b[j].replace(/^[("']+|[.,;:)"']+$/g, '').toLowerCase();
        const segType = keywordSet.has(cleanTok) ? 'added_keyword' : 'rewritten';
        this.pushSegment(optSegs, b[j], segType);
        j++;
      }
    }

    while (i < m) {
      this.pushSegment(origSegs, a[i], 'removed');
      i++;
    }
    while (j < n) {
      const cleanTok = b[j].replace(/^[("']+|[.,;:)"']+$/g, '').toLowerCase();
      const segType = keywordSet.has(cleanTok) ? 'added_keyword' : 'rewritten';
      this.pushSegment(optSegs, b[j], segType);
      j++;
    }

    return { originalSegments: origSegs, optimizedSegments: optSegs };
  }

  private tagAddedText(text: string, allowedKeywords: string[]): DiffSegment[] {
    const keywordSet = new Set(allowedKeywords.map(k => k.toLowerCase()));
    const segs: DiffSegment[] = [];
    for (const token of text.trim().split(/\s+/)) {
      const cleanTok = token.replace(/^[("']+|[.,;:)"']+$/g, '').toLowerCase();
      this.pushSegment(segs, token, keywordSet.has(cleanTok) ? 'added_keyword' : 'rewritten');
    }
    return segs;
  }

  private pushSegment(segments: DiffSegment[], word: string, type: DiffSegment['type']): void {
    const last = segments[segments.length - 1];
    if (last && last.type === type) {
      last.text = `${last.text} ${word}`;
    } else {
      segments.push({ text: word, type });
    }
  }

  private detectKeywordsInText(text: string, allowedKeywords: string[]): string[] {
    const lower = text.toLowerCase();
    return allowedKeywords.filter(kw => {
      const kl = kw.toLowerCase();
      if (kl === 'java') return /\bjava\b(?!script)/i.test(lower);
      const escaped = kl.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      return new RegExp(`(?<![A-Za-z0-9_])${escaped}(?![A-Za-z0-9_])`, 'i').test(lower);
    });
  }
}
