import { z } from 'zod';

// ── Structured Resume Schemas ────────────────────────────────────────────────

export const ResumeLinkSchema = z.object({
  label: z.string(),
  url: z.string(),
});

export const ResumeContactSchema = z.object({
  name: z.string(),
  email: z.string().optional().default(''),
  phone: z.string().optional().default(''),
  location: z.string().optional().default(''),
  linkedin: z.string().optional().default(''),
  github: z.string().optional().default(''),
  portfolio: z.string().optional().default(''),
  links: z.array(ResumeLinkSchema).optional().default([]),
});

export const ResumeBulletSchema = z.object({
  id: z.string(),
  text: z.string(),
  evidenceId: z.string(),
  evidenceIds: z.array(z.string()).optional(),
  keywordsUsed: z.array(z.string()).optional(),
});

export const ResumeExperienceItemSchema = z.object({
  id: z.string(),
  company: z.string(),
  title: z.string(),
  dates: z.string(),
  location: z.string().optional().default(''),
  isInternship: z.boolean().optional().default(false),
  bullets: z.array(ResumeBulletSchema),
});

export const ResumeProjectItemSchema = z.object({
  id: z.string(),
  name: z.string(),
  url: z.string().optional().default(''),
  techStack: z.string().optional().default(''),
  dates: z.string().optional().default(''),
  bullets: z.array(ResumeBulletSchema),
});

export const ResumeEducationItemSchema = z.object({
  id: z.string(),
  institution: z.string(),
  degree: z.string(),
  dates: z.string(),
  gpaOrPercentage: z.string().optional().default(''),
  details: z.string().optional().default(''),
});

export const ResumeSkillCategorySchema = z.object({
  label: z.string(),
  items: z.array(z.string()),
});

export const ResumeSkillsSchema = z.object({
  rawText: z.string(),
  categories: z.array(ResumeSkillCategorySchema),
  allSkills: z.array(z.string()),
});

export const ResumeAwardItemSchema = z.object({
  id: z.string(),
  text: z.string(),
  evidenceId: z.string(),
});

export const ResumeOtherSectionSchema = z.object({
  id: z.string(),
  title: z.string(),
  items: z.array(z.string()),
});

export const EvidenceEntrySchema = z.object({
  id: z.string(),
  section: z.string(),
  parentId: z.string().optional(),
  text: z.string(),
});

export const ExtractionStatusSchema = z.object({
  isComplete: z.boolean(),
  missingFields: z.array(z.string()),
  warnings: z.array(z.string()),
});

export const StructuredResumeSchema = z.object({
  contact: ResumeContactSchema,
  summary: z.object({
    id: z.string().default('summary'),
    text: z.string(),
    evidenceIds: z.array(z.string()).default([]),
  }),
  skills: ResumeSkillsSchema,
  experience: z.array(ResumeExperienceItemSchema),
  projects: z.array(ResumeProjectItemSchema),
  education: z.array(ResumeEducationItemSchema),
  certifications: z.array(z.object({ id: z.string(), text: z.string() })),
  awards: z.array(ResumeAwardItemSchema),
  otherSections: z.array(ResumeOtherSectionSchema).optional().default([]),
  evidenceRegistry: z.record(z.string(), EvidenceEntrySchema).optional().default({}),
  extractionStatus: ExtractionStatusSchema.optional().default({
    isComplete: true,
    missingFields: [],
    warnings: [],
  }),
});

export type ResumeContact = z.infer<typeof ResumeContactSchema>;
export type ResumeBullet = z.infer<typeof ResumeBulletSchema>;
export type ResumeExperienceItem = z.infer<typeof ResumeExperienceItemSchema>;
export type ResumeProjectItem = z.infer<typeof ResumeProjectItemSchema>;
export type ResumeEducationItem = z.infer<typeof ResumeEducationItemSchema>;
export type ResumeAwardItem = z.infer<typeof ResumeAwardItemSchema>;
export type EvidenceEntry = z.infer<typeof EvidenceEntrySchema>;
export type StructuredResume = z.infer<typeof StructuredResumeSchema>;

// ── Keyword Classification ───────────────────────────────────────────────────

export interface ClassifiedKeyword {
  keyword: string;
  category: 'directly_supported' | 'semantically_supported' | 'unsupported' | 'ambiguous';
  verified: boolean;
  evidenceIds: string[];
  reason: string;
  similarity?: number;
}

export interface KeywordClassification {
  directlySupported: ClassifiedKeyword[];
  semanticallySupported: ClassifiedKeyword[];
  unsupported: ClassifiedKeyword[];
  ambiguous: ClassifiedKeyword[];
  allowedKeywords: string[];
  forbiddenKeywords: string[];
}

// ── LLM Optimization Output Schema (Zod) ─────────────────────────────────────

export const LLMOptimizedBulletSchema = z.object({
  id: z.string().optional(),
  original: z.string(),
  optimized: z.string(),
  evidenceIds: z.array(z.string()).default([]),
  keywordsUsed: z.array(z.string()).default([]),
});

export const LLMOptimizationOutputSchema = z.object({
  summary: z.object({
    original: z.string(),
    optimized: z.string(),
    evidenceIds: z.array(z.string()).default([]),
  }),
  experience: z.array(
    z.object({
      id: z.string(),
      bullets: z.array(LLMOptimizedBulletSchema),
    })
  ).default([]),
  projects: z.array(
    z.object({
      id: z.string(),
      bullets: z.array(LLMOptimizedBulletSchema),
    })
  ).default([]),
  achievements: z.array(LLMOptimizedBulletSchema).optional().default([]),
  changes: z.array(
    z.object({
      section: z.string(),
      reason: z.string(),
    })
  ).default([]),
});

export type LLMOptimizationOutput = z.infer<typeof LLMOptimizationOutputSchema>;

// ── Factual Validation Report ────────────────────────────────────────────────

export interface RejectedEdit {
  section: string;
  itemId: string;
  bulletId: string;
  original: string;
  attemptedOptimized: string;
  reasons: string[];
}

export interface ValidationReport {
  isValid: boolean;
  immutableFieldsVerified: boolean;
  revertedCount: number;
  acceptedCount: number;
  rejectedEdits: RejectedEdit[];
  introducedSkillsDetected: string[];
  unsupportedMetricsDetected: string[];
  unsupportedClaimsDetected: string[];
  warnings: string[];
}

// ── Comparison / Diff ────────────────────────────────────────────────────────

export type DiffSegmentType = 'unchanged' | 'added_keyword' | 'added_text' | 'removed' | 'rewritten';

export interface DiffSegment {
  text: string;
  type: DiffSegmentType;
}

export interface BulletComparison {
  id: string;
  section: 'summary' | 'experience' | 'projects' | 'achievements';
  parentId?: string;
  parentLabel: string;
  original: string;
  optimized: string;
  evidenceIds: string[];
  keywordsUsed: string[];
  reason: string;
  wasReverted: boolean;
  revertReasons?: string[];
  originalSegments: DiffSegment[];
  optimizedSegments: DiffSegment[];
}

// ── API Request Schemas ──────────────────────────────────────────────────────

export const GenerateTailoredResumeRequestSchema = z.object({
  resumeId: z.string().min(1, 'Resume ID is required'),
  jobDescriptionText: z.string().min(10, 'Job description is required'),
  analysisId: z.string().optional(),
  companyName: z.string().optional(),
  customStructuredResume: StructuredResumeSchema.optional(),
});

export const ValidateTailoredResumeRequestSchema = z.object({
  originalResume: StructuredResumeSchema,
  candidateResume: StructuredResumeSchema,
  allowedKeywords: z.array(z.string()).default([]),
});

export const RegenerateSectionRequestSchema = z.object({
  resumeId: z.string().min(1),
  jobDescriptionText: z.string().min(10),
  sectionType: z.enum(['summary', 'experience', 'projects', 'achievements']),
  itemId: z.string().optional(),
  currentResume: StructuredResumeSchema,
  originalResume: StructuredResumeSchema,
  allowedKeywords: z.array(z.string()).optional(),
});

export const DownloadResumeRequestSchema = z.object({
  resume: StructuredResumeSchema,
  companyName: z.string().optional(),
});

export const ReanalyzeResumeRequestSchema = z.object({
  tailoredResume: StructuredResumeSchema,
  jobDescriptionText: z.string().min(10),
  originalScore: z.number().min(0).max(100).optional(),
  originalMatchedSkills: z.array(z.string()).optional(),
  originalMatchedKeywords: z.array(z.string()).optional(),
});
