import { Request, Response, NextFunction } from 'express';
import { v4 as uuidv4 } from 'uuid';
import {
  DownloadResumeRequestSchema,
  GenerateTailoredResumeRequestSchema,
  ReanalyzeResumeRequestSchema,
  RegenerateSectionRequestSchema,
  StructuredResume,
  ValidateTailoredResumeRequestSchema,
} from '../schemas/tailoredResume.schema';
import { ResumeStoreService } from '../services/resumeStore.service';
import { QdrantService } from '../services/qdrant.service';
import { ResumeExtractorService } from '../services/resumeExtractor.service';
import { JobAnalyzerService } from '../services/jobAnalyzer.service';
import { RAGService } from '../services/rag.service';
import { KeywordMatcherService } from '../services/keywordMatcher.service';
import { ResumeOptimizerService } from '../services/resumeOptimizer.service';
import { FactualValidatorService } from '../services/factualValidator.service';
import { ResumeComparisonService } from '../services/resumeComparison.service';
import { PdfGeneratorService } from '../services/pdfGenerator.service';
import { DocxGeneratorService } from '../services/docxGenerator.service';
import { DocumentChunkerService } from '../services/documentChunker.service';
import { EmbeddingService } from '../services/embedding.service';
import { GroqService } from '../services/groq.service';
import { ATSScoringService } from '../services/atsScoring.service';

const resumeStore = ResumeStoreService.getInstance();
const resumeExtractor = new ResumeExtractorService();
const jobAnalyzer = new JobAnalyzerService();
const keywordMatcher = new KeywordMatcherService();
const factualValidator = new FactualValidatorService();
const resumeComparison = new ResumeComparisonService();
const pdfGenerator = new PdfGeneratorService();
const docxGenerator = new DocxGeneratorService();
const documentChunker = new DocumentChunkerService();
const embeddingService = EmbeddingService.getInstance();
const atsScoringService = new ATSScoringService();

// Lazily instantiated so server startup or tests without env keys don't crash on import
let qdrantService: QdrantService | null = null;
let ragService: RAGService | null = null;
let resumeOptimizer: ResumeOptimizerService | null = null;
let groqService: GroqService | null = null;

function getQdrantService(): QdrantService {
  if (!qdrantService) {
    qdrantService = QdrantService.getInstance();
  }
  return qdrantService;
}

function getRagService(): RAGService {
  if (!ragService) {
    ragService = new RAGService();
  }
  return ragService;
}

function getResumeOptimizer(): ResumeOptimizerService {
  if (!resumeOptimizer) {
    resumeOptimizer = new ResumeOptimizerService();
  }
  return resumeOptimizer;
}

function getGroqService(): GroqService {
  if (!groqService) {
    groqService = new GroqService();
  }
  return groqService;
}

export const GENERATION_STEPS = [
  'Extracting resume information',
  'Identifying relevant keywords',
  'Optimizing professional summary',
  'Enhancing experience descriptions',
  'Optimizing project descriptions',
  'Validating factual accuracy',
  'Preparing downloadable resume',
] as const;

interface GenerationJobRecord {
  status: 'processing' | 'completed' | 'error';
  currentStep: number;
  stepLabel: string;
  sessionId?: string;
  result?: unknown;
  error?: string;
  createdAt: number;
}

const generationJobs = new Map<string, GenerationJobRecord>();

function extractSessionId(req: Request): string | undefined {
  const header = req.headers['x-session-id'];
  return typeof header === 'string' && header.trim() ? header.trim() : undefined;
}

function sanitizeFilenamePart(raw: string, fallback: string): string {
  const cleaned = raw
    .trim()
    .replace(/[^A-Za-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '');
  return cleaned || fallback;
}

function buildResumeFilename(resume: StructuredResume, companyName: string | undefined, ext: 'pdf' | 'docx'): string {
  const candidate = sanitizeFilenamePart(resume.contact.name || 'Candidate', 'Candidate');
  const company = sanitizeFilenamePart(companyName || 'TargetCompany', 'TargetCompany');
  return `${candidate}_${company}_Resume.${ext}`;
}

async function loadResumeTextAndLinks(
  resumeId: string,
  sessionId?: string
): Promise<{ rawText: string; extractedLinks: string[] }> {
  if (!resumeStore.hasAccess(resumeId, sessionId)) {
    const err = new Error('Access denied for this resume.') as Error & { statusCode?: number };
    err.statusCode = 403;
    throw err;
  }

  const stored = resumeStore.get(resumeId, sessionId);
  if (stored) {
    return { rawText: stored.rawText, extractedLinks: stored.extractedLinks };
  }

  const chunkCount = await getQdrantService().countDocumentChunks(resumeId);
  if (chunkCount === 0) {
    const err = new Error('Resume not found. Please upload your resume first.') as Error & { statusCode?: number };
    err.statusCode = 404;
    throw err;
  }

  const rawText = await getQdrantService().getDocumentText(resumeId);
  return { rawText, extractedLinks: [] };
}

async function runGenerationPipeline(
  params: {
    resumeId: string;
    jobDescriptionText: string;
    companyName?: string;
    customStructuredResume?: StructuredResume;
    sessionId?: string;
  },
  onProgress?: (stepIndex: number, stepLabel: string) => void
) {
  const { resumeId, jobDescriptionText, companyName, customStructuredResume, sessionId } = params;

  // Step 0: Extracting resume information
  onProgress?.(0, GENERATION_STEPS[0]);
  let structuredOriginal: StructuredResume;
  if (customStructuredResume) {
    structuredOriginal = customStructuredResume;
  } else {
    const { rawText, extractedLinks } = await loadResumeTextAndLinks(resumeId, sessionId);
    structuredOriginal = resumeExtractor.extractStructuredResume(rawText, extractedLinks);
  }

  // Step 1: Identifying relevant keywords (reusing existing JD analyzer + Qdrant RAG)
  onProgress?.(1, GENERATION_STEPS[1]);
  const parsedJd = jobAnalyzer.parseJobDescription(jobDescriptionText);
  const topK = parseInt(process.env.TOP_K || '5', 10);
  const ragResult = await getRagService().retrieveEvidenceForRequirements(
    resumeId,
    parsedJd.allRequirements,
    topK
  );
  const keywordClassification = keywordMatcher.classifyKeywords(
    parsedJd,
    structuredOriginal,
    ragResult
  );

  // Steps 2, 3, 4: Optimizing professional summary, experience, and project descriptions via Groq
  onProgress?.(2, GENERATION_STEPS[2]);
  const optimizer = getResumeOptimizer();
  // Emit step progression around optimization phase
  const expTimer = setTimeout(() => onProgress?.(3, GENERATION_STEPS[3]), 900);
  const projTimer = setTimeout(() => onProgress?.(4, GENERATION_STEPS[4]), 1800);

  let llmOutput;
  try {
    llmOutput = await optimizer.optimizeResume({
      structuredResume: structuredOriginal,
      parsedJd,
      keywordClassification,
    });
  } finally {
    clearTimeout(expTimer);
    clearTimeout(projTimer);
  }

  // Step 5: Validating factual accuracy
  onProgress?.(5, GENERATION_STEPS[5]);
  const { validatedResume, report: validationReport } = factualValidator.validateAndMerge(
    structuredOriginal,
    llmOutput,
    keywordClassification.allowedKeywords
  );

  // Step 6: Preparing downloadable resume & comparison data
  onProgress?.(6, GENERATION_STEPS[6]);
  const comparisons = resumeComparison.buildComparison({
    originalResume: structuredOriginal,
    validatedResume,
    llmOutput,
    validationReport,
    allowedKeywords: keywordClassification.allowedKeywords,
  });

  const resolvedCompanyName =
    companyName?.trim() || keywordMatcher.extractCompanyNameFromJD(jobDescriptionText);

  return {
    tailoredResumeId: uuidv4(),
    companyName: resolvedCompanyName,
    structuredOriginal,
    structuredOptimized: validatedResume,
    keywordClassification,
    validationReport,
    comparisons,
    changes: llmOutput.changes,
  };
}

// ── POST /api/resume/generate (Synchronous) ──────────────────────────────────
export const generateTailoredResume = async (
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> => {
  try {
    const parsed = GenerateTailoredResumeRequestSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({
        success: false,
        error: 'Invalid request payload for resume generation.',
        details: parsed.error.flatten().fieldErrors,
      });
      return;
    }

    const sessionId = extractSessionId(req);
    const result = await runGenerationPipeline({
      ...parsed.data,
      sessionId,
    });

    res.status(200).json({
      success: true,
      ...result,
    });
  } catch (err) {
    next(err);
  }
};

// ── POST /api/resume/generate/start (Async with real backend step progress) ──
export const startTailoredResumeGeneration = async (
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> => {
  try {
    const parsed = GenerateTailoredResumeRequestSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({
        success: false,
        error: 'Invalid request payload for resume generation.',
        details: parsed.error.flatten().fieldErrors,
      });
      return;
    }

    const sessionId = extractSessionId(req);
    if (!resumeStore.hasAccess(parsed.data.resumeId, sessionId)) {
      res.status(403).json({ success: false, error: 'Access denied for this resume.' });
      return;
    }

    const jobId = uuidv4();
    generationJobs.set(jobId, {
      status: 'processing',
      currentStep: 0,
      stepLabel: GENERATION_STEPS[0],
      sessionId,
      createdAt: Date.now(),
    });

    res.status(202).json({
      success: true,
      jobId,
      steps: GENERATION_STEPS,
    });

    runGenerationPipeline(
      { ...parsed.data, sessionId },
      (stepIndex, stepLabel) => {
        const job = generationJobs.get(jobId);
        if (job && job.status === 'processing') {
          job.currentStep = stepIndex;
          job.stepLabel = stepLabel;
        }
      }
    )
      .then(result => {
        generationJobs.set(jobId, {
          status: 'completed',
          currentStep: GENERATION_STEPS.length,
          stepLabel: 'Completed',
          sessionId,
          result,
          createdAt: Date.now(),
        });
      })
      .catch(err => {
        const message = err instanceof Error ? err.message : 'Failed to generate tailored resume.';
        generationJobs.set(jobId, {
          status: 'error',
          currentStep: -1,
          stepLabel: 'Error',
          sessionId,
          error: message,
          createdAt: Date.now(),
        });
      });
  } catch (err) {
    next(err);
  }
};

// ── GET /api/resume/generate/:jobId ──────────────────────────────────────────
export const getTailoredResumeStatus = async (
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> => {
  try {
    const { jobId } = req.params;
    const job = generationJobs.get(jobId);
    if (!job) {
      res.status(404).json({ success: false, error: 'Tailored resume generation job not found.' });
      return;
    }

    const sessionId = extractSessionId(req);
    if (job.sessionId && job.sessionId !== sessionId) {
      res.status(403).json({ success: false, error: 'Access denied for this generation job.' });
      return;
    }

    if (job.status === 'processing') {
      res.json({
        success: true,
        status: 'processing',
        currentStep: job.currentStep,
        stepLabel: job.stepLabel,
      });
      return;
    }

    if (job.status === 'error') {
      res.status(500).json({
        success: false,
        status: 'error',
        error: job.error || 'Resume generation failed.',
      });
      return;
    }

    res.json({
      success: true,
      status: 'completed',
      currentStep: GENERATION_STEPS.length,
      result: job.result,
    });
  } catch (err) {
    next(err);
  }
};

// ── POST /api/resume/validate ────────────────────────────────────────────────
export const validateTailoredResume = async (
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> => {
  try {
    const parsed = ValidateTailoredResumeRequestSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({
        success: false,
        error: 'Invalid validation payload.',
        details: parsed.error.flatten().fieldErrors,
      });
      return;
    }

    const { originalResume, candidateResume, allowedKeywords } = parsed.data;
    const { validatedResume, report } = factualValidator.validateEditedResume(
      originalResume,
      candidateResume,
      allowedKeywords
    );

    res.json({
      success: true,
      validatedResume,
      validationReport: report,
    });
  } catch (err) {
    next(err);
  }
};

// ── POST /api/resume/regenerate-section ──────────────────────────────────────
export const regenerateResumeSection = async (
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> => {
  try {
    const parsed = RegenerateSectionRequestSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({
        success: false,
        error: 'Invalid section regeneration payload.',
        details: parsed.error.flatten().fieldErrors,
      });
      return;
    }

    const { resumeId, jobDescriptionText, sectionType, itemId, currentResume, originalResume, allowedKeywords } = parsed.data;
    const sessionId = extractSessionId(req);
    if (!resumeStore.hasAccess(resumeId, sessionId)) {
      res.status(403).json({ success: false, error: 'Access denied for this resume.' });
      return;
    }

    const parsedJd = jobAnalyzer.parseJobDescription(jobDescriptionText);
    const classification = keywordMatcher.classifyKeywords(parsedJd, originalResume);
    const effectiveAllowed = allowedKeywords?.length ? allowedKeywords : classification.allowedKeywords;

    const llmOutput = await getResumeOptimizer().regenerateSection({
      structuredResume: originalResume,
      parsedJd,
      keywordClassification: classification,
      sectionType,
      itemId,
    });

    const { validatedResume: sectionValidated, report } = factualValidator.validateAndMerge(
      originalResume,
      llmOutput,
      effectiveAllowed
    );

    // Splice ONLY the regenerated section/item into currentResume
    const mergedResume: StructuredResume = JSON.parse(JSON.stringify(currentResume));
    if (sectionType === 'summary') {
      mergedResume.summary = sectionValidated.summary;
    } else if (sectionType === 'experience') {
      mergedResume.experience = mergedResume.experience.map(exp => {
        if (itemId && exp.id !== itemId) return exp;
        return sectionValidated.experience.find(e => e.id === exp.id) || exp;
      });
    } else if (sectionType === 'projects') {
      mergedResume.projects = mergedResume.projects.map(proj => {
        if (itemId && proj.id !== itemId) return proj;
        return sectionValidated.projects.find(p => p.id === proj.id) || proj;
      });
    } else if (sectionType === 'achievements') {
      mergedResume.awards = sectionValidated.awards;
    }

    const comparisons = resumeComparison.buildComparison({
      originalResume,
      validatedResume: mergedResume,
      llmOutput,
      validationReport: report,
      allowedKeywords: effectiveAllowed,
    });

    res.json({
      success: true,
      structuredOptimized: mergedResume,
      validationReport: report,
      comparisons,
    });
  } catch (err) {
    next(err);
  }
};

// ── POST /api/resume/download/pdf ────────────────────────────────────────────
export const downloadTailoredPdf = async (
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> => {
  try {
    const parsed = DownloadResumeRequestSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({
        success: false,
        error: 'Invalid resume data for PDF export.',
        details: parsed.error.flatten().fieldErrors,
      });
      return;
    }

    const { resume, companyName } = parsed.data;
    const pdfBuffer = await pdfGenerator.generatePdfBuffer(resume);
    const filename = buildResumeFilename(resume, companyName, 'pdf');

    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
    res.setHeader('X-Filename', filename);
    res.send(pdfBuffer);
  } catch (err) {
    next(err);
  }
};

// ── POST /api/resume/download/docx ───────────────────────────────────────────
export const downloadTailoredDocx = async (
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> => {
  try {
    const parsed = DownloadResumeRequestSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({
        success: false,
        error: 'Invalid resume data for DOCX export.',
        details: parsed.error.flatten().fieldErrors,
      });
      return;
    }

    const { resume, companyName } = parsed.data;
    const docxBuffer = await docxGenerator.generateDocxBuffer(resume);
    const filename = buildResumeFilename(resume, companyName, 'docx');

    res.setHeader(
      'Content-Type',
      'application/vnd.openxmlformats-officedocument.wordprocessingml.document'
    );
    res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
    res.setHeader('X-Filename', filename);
    res.send(docxBuffer);
  } catch (err) {
    next(err);
  }
};

// ── POST /api/resume/reanalyze ───────────────────────────────────────────────
export const reanalyzeTailoredResume = async (
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> => {
  const tempDocId = `temp_reanalyze_${uuidv4()}`;
  let indexedInQdrant = false;

  try {
    const parsed = ReanalyzeResumeRequestSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({
        success: false,
        error: 'Invalid request payload for re-analysis.',
        details: parsed.error.flatten().fieldErrors,
      });
      return;
    }

    const {
      tailoredResume,
      jobDescriptionText,
      originalScore,
      originalMatchedSkills = [],
      originalMatchedKeywords = [],
    } = parsed.data;

    // 1. Serialize the tailored resume to clean ATS plain text
    const tailoredText = resumeExtractor.toPlainText(tailoredResume);
    const chunks = documentChunker.chunkResume(tailoredText);
    if (chunks.length === 0) {
      res.status(400).json({
        success: false,
        error: 'Tailored resume text is too short to re-analyze.',
      });
      return;
    }

    // 2. Embed and temporarily index in Qdrant for genuine RAG re-scoring
    const embeddings = await embeddingService.generateEmbeddings(chunks.map(c => c.text));
    await getQdrantService().upsertChunks(tempDocId, chunks, embeddings, 'tailored_resume.txt');
    indexedInQdrant = true;

    // 3. Run the EXACT same job description & scoring pipeline (no artificial inflation)
    const jobDescription = jobAnalyzer.parseJobDescription(jobDescriptionText);
    const topK = parseInt(process.env.TOP_K || '5', 10);
    const ragResult = await getRagService().retrieveEvidenceForRequirements(
      tempDocId,
      jobDescription.allRequirements,
      topK
    );

    let optimizedAnalysis = await getGroqService().evaluateResumeMatch(
      jobDescription,
      ragResult,
      tailoredText
    );
    optimizedAnalysis = atsScoringService.validateCategoryScores(optimizedAnalysis);

    optimizedAnalysis.ragInsights = {
      totalChunksIndexed: ragResult.totalChunksIndexed,
      chunksRetrieved: ragResult.chunksRetrieved,
      topSimilarity: ragResult.topSimilarity,
      averageSimilarity: ragResult.averageSimilarity,
      embeddingModel: 'all-MiniLM-L6-v2',
      vectorDatabase: 'Qdrant',
      topK: ragResult.topK,
    };

    const enrichedAnalysis = {
      ...optimizedAnalysis,
      categoryPercentages: atsScoringService.getCategoryPercentages(optimizedAnalysis.categoryScores),
      scoreBreakdown: atsScoringService.getScoreBreakdown(optimizedAnalysis.overallScore),
    };

    const prevKeywordsLower = new Set(
      [...originalMatchedSkills, ...originalMatchedKeywords].map(k => k.toLowerCase())
    );
    const currentMatchedAll = Array.from(
      new Set([
        ...optimizedAnalysis.matchedSkills,
        ...(optimizedAnalysis.keywordAnalysis?.matched || []),
      ])
    );
    const newlyMatchedSupportedKeywords = currentMatchedAll.filter(
      k => !prevKeywordsLower.has(k.toLowerCase())
    );

    const remainingSkillGaps = Array.from(
      new Set([
        ...optimizedAnalysis.missingSkills,
        ...(optimizedAnalysis.keywordAnalysis?.missing || []),
      ])
    );

    const baseScore = typeof originalScore === 'number' ? originalScore : optimizedAnalysis.overallScore;
    const scoreDifference = optimizedAnalysis.overallScore - baseScore;

    res.json({
      success: true,
      originalScore: baseScore,
      optimizedScore: optimizedAnalysis.overallScore,
      scoreDifference,
      newlyMatchedSupportedKeywords,
      remainingSkillGaps,
      optimizedAnalysis: enrichedAnalysis,
    });
  } catch (err) {
    next(err);
  } finally {
    // Clean up temporary vector chunks so we avoid unnecessary permanent storage
    if (indexedInQdrant) {
      getQdrantService().deleteDocumentChunks(tempDocId).catch(cleanupErr => {
        console.warn('[Reanalyze] Failed to clean up temporary Qdrant chunks:', cleanupErr);
      });
    }
  }
};
