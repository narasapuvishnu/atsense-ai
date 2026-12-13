import {
  EvidenceEntry,
  LLMOptimizationOutput,
  RejectedEdit,
  StructuredResume,
  ValidationReport,
} from '../schemas/tailoredResume.schema';

/**
 * Comprehensive dictionary of technical skills, platforms, methodologies,
 * and domain terms that must NEVER be hallucinated into a resume.
 */
const MONITORED_TECH_TERMS: Array<{ label: string; regex: RegExp }> = [
  { label: 'Python', regex: /\bpython\b/i },
  { label: '.NET', regex: /(?<![A-Za-z0-9_])\.net(?:\s+core)?(?![A-Za-z0-9_])|\basp\.net\b/i },
  { label: 'C#', regex: /(?<![A-Za-z0-9_])c#(?![A-Za-z0-9_])/i },
  { label: 'C++', regex: /(?<![A-Za-z0-9_])c\+\+(?![A-Za-z0-9_])/i },
  { label: 'Java', regex: /\bjava\b(?!script)/i },
  { label: 'JavaScript', regex: /\bjavascript\b/i },
  { label: 'TypeScript', regex: /\btypescript\b/i },
  { label: 'React.js', regex: /\breact(?:\.js|js)?\b(?!\s+native)/i },
  { label: 'React Native', regex: /\breact\s+native\b/i },
  { label: 'Angular', regex: /\bangular\b/i },
  { label: 'Vue.js', regex: /\bvue(?:\.js|js)?\b/i },
  { label: 'Next.js', regex: /\bnext(?:\.js|js)?\b/i },
  { label: 'Node.js', regex: /\bnode(?:\.js|js)?\b/i },
  { label: 'Express.js', regex: /\bexpress(?:\.js|js)?\b/i },
  { label: 'Django', regex: /\bdjango\b/i },
  { label: 'Flask', regex: /\bflask\b/i },
  { label: 'FastAPI', regex: /\bfastapi\b/i },
  { label: 'Spring Boot', regex: /\bspring(?:\s+boot)?\b/i },
  { label: 'MongoDB', regex: /\bmongodb\b/i },
  { label: 'PostgreSQL', regex: /\bpostgresql\b|\bpostgres\b/i },
  { label: 'MySQL', regex: /\bmysql\b/i },
  { label: 'SQL', regex: /\bsql\b/i },
  { label: 'Redis', regex: /\bredis\b/i },
  { label: 'GraphQL', regex: /\bgraphql\b/i },
  { label: 'Docker', regex: /\bdocker\b/i },
  { label: 'Kubernetes', regex: /\bkubernetes\b|\bk8s\b/i },
  { label: 'AWS', regex: /\baws\b|\bamazon web services\b/i },
  { label: 'Azure', regex: /\bazure\b/i },
  { label: 'GCP', regex: /\bgcp\b|\bgoogle cloud\b/i },
  { label: 'Terraform', regex: /\bterraform\b/i },
  { label: 'Ansible', regex: /\bansible\b/i },
  { label: 'Jenkins', regex: /\bjenkins\b/i },
  { label: 'CI/CD', regex: /\bci\/cd\b|\bcontinuous integration\b|\bcontinuous deployment\b/i },
  { label: 'Agile', regex: /\bagile\b/i },
  { label: 'Scrum', regex: /\bscrum\b|\bsprints?\b/i },
  { label: 'Android', regex: /\bandroid\b/i },
  { label: 'iOS', regex: /\bios\b|\bswift\b|\bxcode\b/i },
  { label: 'Flutter', regex: /\bflutter\b|\bdart\b/i },
  { label: 'Go', regex: /\bgolang\b/i },
  { label: 'Rust', regex: /\brust\b/i },
  { label: 'Ruby', regex: /\bruby(?:\s+on\s+rails)?\b/i },
  { label: 'PHP', regex: /\bphp\b|\blaravel\b/i },
  { label: 'Kotlin', regex: /\bkotlin\b/i },
  { label: 'TensorFlow', regex: /\btensorflow\b/i },
  { label: 'PyTorch', regex: /\bpytorch\b/i },
  { label: 'Kafka', regex: /\bkafka\b/i },
  { label: 'Elasticsearch', regex: /\belasticsearch\b/i },
  { label: 'Microservices', regex: /\bmicroservices?\b/i },
  { label: 'Jest', regex: /\bjest\b/i },
  { label: 'Cypress', regex: /\bcypress\b/i },
  { label: 'Selenium', regex: /\bselenium\b/i },
  { label: 'Playwright', regex: /\bplaywright\b/i },
  { label: 'Tailwind CSS', regex: /\btailwind\b/i },
  { label: 'Bootstrap', regex: /\bbootstrap\b/i },
  { label: 'Redux', regex: /\bredux\b/i },
  { label: 'REST API', regex: /\brest(?:ful)?(?:\s+apis?)?\b/i },
  { label: 'Git', regex: /\bgit\b(?!hub)/i },
  { label: 'Linux', regex: /\blinux\b/i },
];

/**
 * Forbidden fabricated responsibility / claim patterns if not backed by original evidence.
 */
const FABRICATED_CLAIM_RULES: Array<{ label: string; regex: RegExp }> = [
  { label: 'Agile/Scrum experience', regex: /\b(agile|scrum|sprint|kanban)\b/i },
  { label: 'Testing experience', regex: /\b(unit\s+test(?:ing|s)?|integration\s+test(?:ing|s)?|automated\s+test(?:ing|s)?|tdd|test\s+coverage|qa\s+testing)\b/i },
  { label: 'Code review experience', regex: /\b(code\s+reviews?|peer\s+reviews?|pull\s+request\s+reviews?|pr\s+reviews?)\b/i },
  { label: 'Deployment/DevOps experience', regex: /\b(deploy(?:ed|ing|ment)?|ci\/cd|production\s+rollout|devops|containeriz(?:ed|ation))\b/i },
  { label: 'Mobile development experience', regex: /\b(mobile\s+(?:app|development)|android|ios|react\s+native|flutter)\b/i },
  { label: 'Leadership/team management', regex: /\b(led\s+(?:a\s+)?team|managed\s+(?:a\s+)?team|mentored\s+\d+|supervised\s+\d+|team\s+lead)\b/i },
  { label: 'Team size claim', regex: /\b(team\s+of\s+\d+|\d+[- ]member\s+team|\d+[- ]person\s+team)\b/i },
  { label: 'Years of experience claim', regex: /\b\d+\+?\s*years?\s+of\s+(?:professional\s+|industry\s+|software\s+)?experience\b/i },
];

const LEARNING_STATEMENT_REGEX = /\b(currently\s+learning|willing\s+to\s+learn|eager\s+to\s+learn|open\s+to\s+learning|planning\s+to\s+learn|learning\s+(?:python|\.net|java|react|angular|aws|docker|android))\b/i;

export class FactualValidatorService {
  /**
   * Merges validated LLM edits into a fresh copy of `originalResume`,
   * preserving ALL immutable fields programmatically and reverting any
   * rewritten item that introduces unsupported skills, metrics, or claims.
   */
  validateAndMerge(
    originalResume: StructuredResume,
    llmOutput: LLMOptimizationOutput,
    allowedKeywords: string[] = []
  ): {
    validatedResume: StructuredResume;
    report: ValidationReport;
  } {
    const clonedOriginal = this.cloneResume(originalResume);
    const evidenceRegistry = clonedOriginal.evidenceRegistry || {};
    const fullOriginalText = this.collectFullResumeText(clonedOriginal);

    const rejectedEdits: RejectedEdit[] = [];
    const introducedSkillsDetected = new Set<string>();
    const unsupportedMetricsDetected = new Set<string>();
    const unsupportedClaimsDetected = new Set<string>();
    let acceptedCount = 0;

    // 1. Validate Summary (summary may draw from anywhere in the original resume)
    let finalSummaryText = clonedOriginal.summary.text;
    const candidateSummary = llmOutput.summary?.optimized?.trim() || '';
    if (candidateSummary && candidateSummary !== clonedOriginal.summary.text.trim()) {
      const summaryEvidenceText = [
        clonedOriginal.summary.text,
        ...this.resolveEvidenceTexts(llmOutput.summary.evidenceIds, evidenceRegistry),
        fullOriginalText,
      ].join('\n');

      const check = this.validateRewrite({
        originalText: clonedOriginal.summary.text,
        optimizedText: candidateSummary,
        scopedEvidenceText: fullOriginalText,
        fullResumeText: fullOriginalText,
        evidenceIds: llmOutput.summary.evidenceIds,
        evidenceRegistry,
        isSummary: true,
        allowedKeywords,
      });

      if (check.isValid) {
        finalSummaryText = candidateSummary;
        acceptedCount++;
      } else {
        rejectedEdits.push({
          section: 'summary',
          itemId: 'summary',
          bulletId: 'summary',
          original: clonedOriginal.summary.text,
          attemptedOptimized: candidateSummary,
          reasons: check.reasons,
        });
        check.introducedSkills.forEach(s => introducedSkillsDetected.add(s));
        check.unsupportedMetrics.forEach(m => unsupportedMetricsDetected.add(m));
        check.unsupportedClaims.forEach(c => unsupportedClaimsDetected.add(c));
      }
      void summaryEvidenceText;
    }

    // 2. Validate Experience bullets (scoped strictly to THAT experience item's evidence!)
    const llmExpById = new Map(llmOutput.experience.map(e => [e.id, e]));
    const validatedExperience = clonedOriginal.experience.map(origExp => {
      const llmExp = llmExpById.get(origExp.id);
      const itemScopeText = [
        origExp.title,
        origExp.company,
        ...origExp.bullets.map(b => b.text),
      ].join('\n');

      const validatedBullets = origExp.bullets.map((origBullet, idx) => {
        const llmBullet =
          llmExp?.bullets.find(b => b.id && b.id === origBullet.id) ||
          llmExp?.bullets.find(b => this.normalizeForMatch(b.original) === this.normalizeForMatch(origBullet.text)) ||
          llmExp?.bullets[idx];

        if (!llmBullet || !llmBullet.optimized?.trim()) {
          return origBullet;
        }

        const candidateText = llmBullet.optimized.trim();
        if (candidateText === origBullet.text.trim()) {
          return origBullet;
        }

        const check = this.validateRewrite({
          originalText: origBullet.text,
          optimizedText: candidateText,
          scopedEvidenceText: itemScopeText,
          fullResumeText: fullOriginalText,
          evidenceIds: llmBullet.evidenceIds?.length ? llmBullet.evidenceIds : [origBullet.evidenceId],
          evidenceRegistry,
          expectedParentId: origExp.id,
          isSummary: false,
          allowedKeywords,
        });

        if (check.isValid) {
          acceptedCount++;
          return {
            ...origBullet,
            text: candidateText,
            evidenceIds: llmBullet.evidenceIds?.length ? llmBullet.evidenceIds : [origBullet.evidenceId],
            keywordsUsed: llmBullet.keywordsUsed || [],
          };
        }

        rejectedEdits.push({
          section: 'experience',
          itemId: origExp.id,
          bulletId: origBullet.id,
          original: origBullet.text,
          attemptedOptimized: candidateText,
          reasons: check.reasons,
        });
        check.introducedSkills.forEach(s => introducedSkillsDetected.add(s));
        check.unsupportedMetrics.forEach(m => unsupportedMetricsDetected.add(m));
        check.unsupportedClaims.forEach(c => unsupportedClaimsDetected.add(c));
        return origBullet;
      });

      // Programmatically preserve immutable company, title, dates, location, isInternship
      return {
        ...origExp,
        bullets: validatedBullets,
      };
    });

    // 3. Validate Project bullets (scoped strictly to THAT project's evidence!)
    const llmProjById = new Map(llmOutput.projects.map(p => [p.id, p]));
    const validatedProjects = clonedOriginal.projects.map(origProj => {
      const llmProj = llmProjById.get(origProj.id);
      const itemScopeText = [
        origProj.name,
        origProj.techStack || '',
        ...origProj.bullets.map(b => b.text),
      ].join('\n');

      const validatedBullets = origProj.bullets.map((origBullet, idx) => {
        const llmBullet =
          llmProj?.bullets.find(b => b.id && b.id === origBullet.id) ||
          llmProj?.bullets.find(b => this.normalizeForMatch(b.original) === this.normalizeForMatch(origBullet.text)) ||
          llmProj?.bullets[idx];

        if (!llmBullet || !llmBullet.optimized?.trim()) {
          return origBullet;
        }

        const candidateText = llmBullet.optimized.trim();
        if (candidateText === origBullet.text.trim()) {
          return origBullet;
        }

        const check = this.validateRewrite({
          originalText: origBullet.text,
          optimizedText: candidateText,
          scopedEvidenceText: itemScopeText,
          fullResumeText: fullOriginalText,
          evidenceIds: llmBullet.evidenceIds?.length ? llmBullet.evidenceIds : [origBullet.evidenceId],
          evidenceRegistry,
          expectedParentId: origProj.id,
          isSummary: false,
          allowedKeywords,
        });

        if (check.isValid) {
          acceptedCount++;
          return {
            ...origBullet,
            text: candidateText,
            evidenceIds: llmBullet.evidenceIds?.length ? llmBullet.evidenceIds : [origBullet.evidenceId],
            keywordsUsed: llmBullet.keywordsUsed || [],
          };
        }

        rejectedEdits.push({
          section: 'projects',
          itemId: origProj.id,
          bulletId: origBullet.id,
          original: origBullet.text,
          attemptedOptimized: candidateText,
          reasons: check.reasons,
        });
        check.introducedSkills.forEach(s => introducedSkillsDetected.add(s));
        check.unsupportedMetrics.forEach(m => unsupportedMetricsDetected.add(m));
        check.unsupportedClaims.forEach(c => unsupportedClaimsDetected.add(c));
        return origBullet;
      });

      // Programmatically preserve immutable project name, url, techStack, dates
      return {
        ...origProj,
        bullets: validatedBullets,
      };
    });

    // 4. Validate Achievements
    const llmAchievements = llmOutput.achievements || [];
    const validatedAwards = clonedOriginal.awards.map((origAward, idx) => {
      const llmAward =
        llmAchievements.find(a => a.id && a.id === origAward.id) ||
        llmAchievements.find(a => this.normalizeForMatch(a.original) === this.normalizeForMatch(origAward.text)) ||
        llmAchievements[idx];

      if (!llmAward || !llmAward.optimized?.trim()) {
        return origAward;
      }

      const candidateText = llmAward.optimized.trim();
      if (candidateText === origAward.text.trim()) {
        return origAward;
      }

      const check = this.validateRewrite({
        originalText: origAward.text,
        optimizedText: candidateText,
        scopedEvidenceText: origAward.text,
        fullResumeText: fullOriginalText,
        evidenceIds: llmAward.evidenceIds?.length ? llmAward.evidenceIds : [origAward.evidenceId],
        evidenceRegistry,
        isSummary: false,
        allowedKeywords,
      });

      if (check.isValid) {
        acceptedCount++;
        return { ...origAward, text: candidateText };
      }

      rejectedEdits.push({
        section: 'achievements',
        itemId: origAward.id,
        bulletId: origAward.id,
        original: origAward.text,
        attemptedOptimized: candidateText,
        reasons: check.reasons,
      });
      check.introducedSkills.forEach(s => introducedSkillsDetected.add(s));
      check.unsupportedMetrics.forEach(m => unsupportedMetricsDetected.add(m));
      check.unsupportedClaims.forEach(c => unsupportedClaimsDetected.add(c));
      return origAward;
    });

    // Construct merged resume keeping all immutable fields untouched
    const validatedResume: StructuredResume = {
      ...clonedOriginal,
      summary: {
        ...clonedOriginal.summary,
        text: finalSummaryText,
      },
      experience: validatedExperience,
      projects: validatedProjects,
      awards: validatedAwards,
    };

    const immutableCheck = this.verifyImmutableFields(clonedOriginal, validatedResume);

    const warnings: string[] = [];
    if (rejectedEdits.length > 0) {
      warnings.push(
        `${rejectedEdits.length} AI-suggested edit(s) failed factual verification and were automatically restored to the original wording.`
      );
    }
    if (!immutableCheck.verified) {
      warnings.push(...immutableCheck.issues);
    }

    return {
      validatedResume,
      report: {
        isValid: rejectedEdits.length === 0 && immutableCheck.verified,
        immutableFieldsVerified: immutableCheck.verified,
        revertedCount: rejectedEdits.length,
        acceptedCount,
        rejectedEdits,
        introducedSkillsDetected: Array.from(introducedSkillsDetected),
        unsupportedMetricsDetected: Array.from(unsupportedMetricsDetected),
        unsupportedClaimsDetected: Array.from(unsupportedClaimsDetected),
        warnings,
      },
    };
  }

  /**
   * Validates an already-edited StructuredResume (e.g. from the manual Edit Resume tab
   * or POST /api/resume/validate) against the original baseline.
   */
  validateEditedResume(
    originalResume: StructuredResume,
    candidateResume: StructuredResume,
    allowedKeywords: string[] = []
  ): {
    validatedResume: StructuredResume;
    report: ValidationReport;
  } {
    const llmEquivalent: LLMOptimizationOutput = {
      summary: {
        original: originalResume.summary.text,
        optimized: candidateResume.summary.text,
        evidenceIds: originalResume.summary.evidenceIds,
      },
      experience: candidateResume.experience.map(exp => {
        const origExp = originalResume.experience.find(e => e.id === exp.id);
        return {
          id: exp.id,
          bullets: exp.bullets.map((b, idx) => ({
            id: b.id,
            original: origExp?.bullets[idx]?.text || b.text,
            optimized: b.text,
            evidenceIds: b.evidenceIds?.length ? b.evidenceIds : [b.evidenceId],
            keywordsUsed: b.keywordsUsed || [],
          })),
        };
      }),
      projects: candidateResume.projects.map(proj => {
        const origProj = originalResume.projects.find(p => p.id === proj.id);
        return {
          id: proj.id,
          bullets: proj.bullets.map((b, idx) => ({
            id: b.id,
            original: origProj?.bullets[idx]?.text || b.text,
            optimized: b.text,
            evidenceIds: b.evidenceIds?.length ? b.evidenceIds : [b.evidenceId],
            keywordsUsed: b.keywordsUsed || [],
          })),
        };
      }),
      achievements: candidateResume.awards.map((a, idx) => ({
        id: a.id,
        original: originalResume.awards[idx]?.text || a.text,
        optimized: a.text,
        evidenceIds: [a.evidenceId],
        keywordsUsed: [],
      })),
      changes: [],
    };

    return this.validateAndMerge(originalResume, llmEquivalent, allowedKeywords);
  }

  validateRewrite(params: {
    originalText: string;
    optimizedText: string;
    scopedEvidenceText: string;
    fullResumeText: string;
    evidenceIds: string[];
    evidenceRegistry: Record<string, EvidenceEntry>;
    expectedParentId?: string;
    isSummary: boolean;
    allowedKeywords: string[];
  }): {
    isValid: boolean;
    reasons: string[];
    introducedSkills: string[];
    unsupportedMetrics: string[];
    unsupportedClaims: string[];
  } {
    const {
      originalText,
      optimizedText,
      scopedEvidenceText,
      fullResumeText,
      evidenceIds,
      evidenceRegistry,
      expectedParentId,
      isSummary,
    } = params;

    const reasons: string[] = [];
    const introducedSkills: string[] = [];
    const unsupportedMetrics: string[] = [];
    const unsupportedClaims: string[] = [];

    // Guard against empty or truncated output that loses content
    if (!optimizedText || optimizedText.trim().length < 10) {
      reasons.push('Optimized text is empty or too short.');
      return { isValid: false, reasons, introducedSkills, unsupportedMetrics, unsupportedClaims };
    }

    // Check referenced evidence IDs exist and (if item-scoped) do not reference another project/experience
    const registryKeys = Object.keys(evidenceRegistry);
    if (registryKeys.length > 0 && evidenceIds.length > 0) {
      for (const evId of evidenceIds) {
        const entry = evidenceRegistry[evId];
        if (!entry) {
          reasons.push(`Referenced evidence ID "${evId}" does not exist in the original resume.`);
        } else if (!isSummary && expectedParentId && entry.parentId && entry.parentId !== expectedParentId) {
          reasons.push(`Evidence ID "${evId}" belongs to a different item (${entry.parentId}) and cannot be cross-associated.`);
        }
      }
    }

    // 1. Check newly introduced technical skills
    // For experience/project bullets, scope check prevents associating an unrelated
    // skill from another project/internship into this bullet!
    const skillSourceText = isSummary ? fullResumeText : `${scopedEvidenceText}\n${originalText}`;
    for (const term of MONITORED_TECH_TERMS) {
      if (term.regex.test(optimizedText)) {
        if (!term.regex.test(skillSourceText)) {
          // Determine whether it wasn't in the resume at all, or wasn't in this item's evidence
          const inFullResume = term.regex.test(fullResumeText);
          introducedSkills.push(term.label);
          reasons.push(
            inFullResume
              ? `Skill "${term.label}" is in the resume elsewhere, but is not supported by this specific item's evidence.`
              : `Fabricated skill "${term.label}" is not present in the original resume.`
          );
        }
      }
    }

    // 2. Check unsupported numerical claims / metrics
    const originalNumbers = this.extractNumericTokens(`${originalText}\n${scopedEvidenceText}`);
    const optimizedNumbers = this.extractNumericTokens(optimizedText);
    for (const num of optimizedNumbers) {
      if (!originalNumbers.has(num)) {
        unsupportedMetrics.push(num);
        reasons.push(`Unsupported numerical claim or metric "${num}" not found in original evidence.`);
      }
    }

    // 3. Check fabricated responsibilities / claims
    const claimScope = isSummary ? fullResumeText : `${scopedEvidenceText}\n${originalText}`;
    for (const rule of FABRICATED_CLAIM_RULES) {
      if (rule.regex.test(optimizedText) && !rule.regex.test(claimScope)) {
        unsupportedClaims.push(rule.label);
        reasons.push(`Unsupported claim (${rule.label}) not present in original resume evidence.`);
      }
    }

    // 4. Check forbidden learning/willingness statements
    if (LEARNING_STATEMENT_REGEX.test(optimizedText) && !LEARNING_STATEMENT_REGEX.test(fullResumeText)) {
      unsupportedClaims.push('Unsupported learning/willingness statement');
      reasons.push('Statements such as "Currently learning..." or "Willing to learn..." are prohibited unless in the original resume.');
    }

    // 5. Check that original core numbers/metrics were not accidentally dropped
    const coreOriginalNumbers = this.extractNumericTokens(originalText);
    for (const num of coreOriginalNumbers) {
      if (!optimizedNumbers.has(num)) {
        reasons.push(`Original numerical achievement "${num}" was omitted during rewriting.`);
      }
    }

    return {
      isValid: reasons.length === 0,
      reasons,
      introducedSkills,
      unsupportedMetrics,
      unsupportedClaims,
    };
  }

  verifyImmutableFields(
    original: StructuredResume,
    candidate: StructuredResume
  ): { verified: boolean; issues: string[] } {
    const issues: string[] = [];

    if (original.contact.name !== candidate.contact.name) issues.push('Candidate name modified.');
    if (original.contact.email !== candidate.contact.email) issues.push('Email address modified.');
    if (original.contact.phone !== candidate.contact.phone) issues.push('Phone number modified.');
    if (original.contact.linkedin !== candidate.contact.linkedin) issues.push('LinkedIn URL modified.');
    if (original.contact.github !== candidate.contact.github) issues.push('GitHub URL modified.');
    if (original.contact.portfolio !== candidate.contact.portfolio) issues.push('Portfolio URL modified.');

    if (original.skills.rawText !== candidate.skills.rawText ||
        JSON.stringify(original.skills.allSkills) !== JSON.stringify(candidate.skills.allSkills)) {
      issues.push('Technical skills section must remain unchanged.');
    }

    if (JSON.stringify(original.education) !== JSON.stringify(candidate.education)) {
      issues.push('Education details were modified.');
    }

    if (JSON.stringify(original.certifications) !== JSON.stringify(candidate.certifications)) {
      issues.push('Certifications were modified.');
    }

    if (original.experience.length !== candidate.experience.length) {
      issues.push('Experience entries count changed.');
    } else {
      for (let i = 0; i < original.experience.length; i++) {
        const a = original.experience[i];
        const b = candidate.experience[i];
        if (a.company !== b.company || a.title !== b.title || a.dates !== b.dates) {
          issues.push(`Immutable fields altered in experience "${a.company}".`);
        }
      }
    }

    if (original.projects.length !== candidate.projects.length) {
      issues.push('Projects count changed.');
    } else {
      for (let i = 0; i < original.projects.length; i++) {
        const a = original.projects[i];
        const b = candidate.projects[i];
        if (a.name !== b.name || a.url !== b.url || a.dates !== b.dates) {
          issues.push(`Immutable fields altered in project "${a.name}".`);
        }
      }
    }

    return {
      verified: issues.length === 0,
      issues,
    };
  }

  private extractNumericTokens(text: string): Set<string> {
    const matches = text.match(/(?<![A-Za-z0-9])\d+(?:[.,]\d+)?(?:\+|%|x|k|m|b|st|nd|rd|th)?(?![A-Za-z0-9])/gi) || [];
    const tokens = new Set<string>();
    for (const m of matches) {
      tokens.add(m.toLowerCase());
      // Also store bare numeric root so "50%" and "50 percent" align if "50" was there
      const bare = m.replace(/(?:\+|%|x|st|nd|rd|th)$/i, '');
      if (bare) tokens.add(bare.toLowerCase());
    }
    return tokens;
  }

  private resolveEvidenceTexts(
    evidenceIds: string[],
    registry: Record<string, EvidenceEntry>
  ): string[] {
    return evidenceIds
      .map(id => registry[id]?.text)
      .filter((t): t is string => Boolean(t));
  }

  private collectFullResumeText(resume: StructuredResume): string {
    return [
      resume.summary.text,
      resume.skills.rawText,
      ...resume.skills.allSkills,
      ...resume.experience.flatMap(e => [e.company, e.title, e.dates, ...e.bullets.map(b => b.text)]),
      ...resume.projects.flatMap(p => [p.name, p.techStack || '', ...p.bullets.map(b => b.text)]),
      ...resume.education.flatMap(e => [e.institution, e.degree, e.dates, e.gpaOrPercentage || '', e.details || '']),
      ...resume.certifications.map(c => c.text),
      ...resume.awards.map(a => a.text),
      ...(resume.otherSections || []).flatMap(o => [o.title, ...o.items]),
    ].join('\n');
  }

  private normalizeForMatch(s: string): string {
    return s.toLowerCase().replace(/\s+/g, ' ').trim();
  }

  private cloneResume(resume: StructuredResume): StructuredResume {
    return JSON.parse(JSON.stringify(resume)) as StructuredResume;
  }
}
