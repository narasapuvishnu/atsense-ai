import axios, { AxiosError } from 'axios';
import {
  ResumeUploadResponse,
  StartAnalysisResponse,
  AnalysisStatusResponse,
  StructuredResume,
  TailoredResumeResult,
  ValidationReport,
  BulletComparison,
  ReanalyzeResult,
} from '../types';

const BASE_URL = '/api';
const POLL_INTERVAL_MS = 2500;
const TAILOR_POLL_INTERVAL_MS = 1000;
const MAX_POLL_ATTEMPTS = 80; // ~3.3 min

function getSessionId(): string {
  const key = 'atsense_session_id';
  let id = sessionStorage.getItem(key);
  if (!id) {
    id = typeof crypto !== 'undefined' && crypto.randomUUID
      ? crypto.randomUUID()
      : `sess_${Date.now()}_${Math.random().toString(36).slice(2, 10)}`;
    sessionStorage.setItem(key, id);
  }
  return id;
}

const client = axios.create({
  baseURL: BASE_URL,
  timeout: 30000,
});

client.interceptors.request.use(config => {
  config.headers = config.headers || {};
  config.headers['X-Session-Id'] = getSessionId();
  return config;
});

// --- Error normalizer ---
const extractServerMessage = (data: unknown): string | null => {
  if (data && typeof data === 'object') {
    const d = data as { error?: unknown; message?: unknown };
    if (typeof d.error === 'string' && d.error.trim()) return d.error;
    if (typeof d.message === 'string' && d.message.trim()) return d.message;
  }
  return null;
};

const normalizeError = (err: unknown): string => {
  if (err instanceof AxiosError) {
    const serverMsg = err.response ? extractServerMessage(err.response.data) : null;
    if (serverMsg) return serverMsg;
    if (err.code === 'ECONNABORTED') return 'Request timed out. Please try again.';
    if (err.code === 'ERR_NETWORK') return 'Cannot reach the server. Make sure the backend is running.';

    // A 5xx without a JSON body usually means the server is unavailable or
    // crashed mid-request (e.g. the dev proxy returned an HTML error page).
    // Give the user an actionable hint instead of the cryptic axios default.
    const status = err.response?.status;
    if (status && status >= 500) {
      return `The server returned an error (HTTP ${status}). It may be restarting, overloaded, or unavailable. Check the backend console for details and try again.`;
    }
    return err.message;
  }
  if (err instanceof Error) return err.message;
  return 'An unexpected error occurred.';
};

// --- Health ---
export const checkHealth = async (): Promise<boolean> => {
  try {
    const res = await client.get('/health');
    return res.data?.status === 'healthy';
  } catch {
    return false;
  }
};

// --- Resume Upload ---
export const uploadResume = async (
  file: File,
  onProgress?: (pct: number) => void
): Promise<ResumeUploadResponse> => {
  const form = new FormData();
  form.append('resume', file);

  try {
    const res = await client.post<ResumeUploadResponse>('/resume/upload', form, {
      headers: { 'Content-Type': 'multipart/form-data' },
      timeout: 120000,
      onUploadProgress: e => {
        if (onProgress && e.total) {
          onProgress(Math.round((e.loaded / e.total) * 100));
        }
      },
    });
    return res.data;
  } catch (err) {
    throw new Error(normalizeError(err));
  }
};

// --- Job Description (file upload) ---
export const uploadJobDescription = async (file: File): Promise<{ extractedText: string }> => {
  const form = new FormData();
  form.append('jobDescription', file);

  try {
    const res = await client.post('/job-description/upload', form, {
      headers: { 'Content-Type': 'multipart/form-data' },
      timeout: 60000,
    });
    return { extractedText: res.data.extractedText ?? '' };
  } catch (err) {
    throw new Error(normalizeError(err));
  }
};

// --- Start Analysis ---
export const startAnalysis = async (
  resumeId: string,
  jobDescriptionText: string
): Promise<StartAnalysisResponse> => {
  try {
    const res = await client.post<StartAnalysisResponse>('/analysis/start', {
      resumeId,
      jobDescriptionText,
    });
    return res.data;
  } catch (err) {
    throw new Error(normalizeError(err));
  }
};

// --- Poll Analysis Result ---
export const pollAnalysisResult = async (
  analysisId: string,
  onStatusUpdate?: (msg: string) => void
): Promise<AnalysisStatusResponse> => {
  let attempts = 0;

  return new Promise((resolve, reject) => {
    const poll = async () => {
      attempts++;

      if (attempts > MAX_POLL_ATTEMPTS) {
        reject(new Error('Analysis timed out. The server may be busy. Please try again.'));
        return;
      }

      try {
        const res = await client.get<AnalysisStatusResponse>(`/analysis/${analysisId}`);
        const data = res.data;

        if (data.status === 'completed') {
          resolve(data);
          return;
        }

        if (data.status === 'error') {
          reject(new Error(data.error ?? 'Analysis failed on the server.'));
          return;
        }

        // Still processing
        if (onStatusUpdate && data.message) {
          onStatusUpdate(data.message);
        }

        setTimeout(poll, POLL_INTERVAL_MS);
      } catch (err) {
        reject(new Error(normalizeError(err)));
      }
    };

    poll();
  });
};

// --- Full pipeline convenience function ---
export const runFullAnalysis = async (
  resumeId: string,
  jobDescriptionText: string,
  onStatusUpdate?: (msg: string) => void
): Promise<AnalysisStatusResponse> => {
  const startRes = await startAnalysis(resumeId, jobDescriptionText);
  return pollAnalysisResult(startRes.analysisId, onStatusUpdate);
};

// --- AI-Tailored Resume APIs ---

export const generateTailoredResumeWithProgress = async (
  params: {
    resumeId: string;
    jobDescriptionText: string;
    companyName?: string;
    customStructuredResume?: StructuredResume;
  },
  onProgress?: (stepIndex: number, stepLabel: string) => void
): Promise<TailoredResumeResult> => {
  try {
    const startRes = await client.post<{
      success: boolean;
      jobId: string;
      steps: string[];
    }>('/resume/generate/start', params, { timeout: 30000 });

    const { jobId } = startRes.data;
    let attempts = 0;

    return await new Promise((resolve, reject) => {
      const poll = async () => {
        attempts++;
        if (attempts > 120) {
          reject(new Error('Tailored resume generation timed out. Please try again.'));
          return;
        }

        try {
          const res = await client.get<{
            success: boolean;
            status: 'processing' | 'completed' | 'error';
            currentStep: number;
            stepLabel?: string;
            result?: TailoredResumeResult;
            error?: string;
          }>(`/resume/generate/${jobId}`, { timeout: 30000 });

          const data = res.data;
          if (typeof data.currentStep === 'number' && data.stepLabel) {
            onProgress?.(data.currentStep, data.stepLabel);
          }

          if (data.status === 'completed' && data.result) {
            resolve(data.result);
            return;
          }
          if (data.status === 'error') {
            reject(new Error(data.error || 'Resume generation failed.'));
            return;
          }

          setTimeout(poll, TAILOR_POLL_INTERVAL_MS);
        } catch (err) {
          reject(new Error(normalizeError(err)));
        }
      };

      poll();
    });
  } catch (err) {
    throw new Error(normalizeError(err));
  }
};

export const validateTailoredResume = async (params: {
  originalResume: StructuredResume;
  candidateResume: StructuredResume;
  allowedKeywords: string[];
}): Promise<{ validatedResume: StructuredResume; validationReport: ValidationReport }> => {
  try {
    const res = await client.post('/resume/validate', params, { timeout: 30000 });
    return {
      validatedResume: res.data.validatedResume,
      validationReport: res.data.validationReport,
    };
  } catch (err) {
    throw new Error(normalizeError(err));
  }
};

export const regenerateResumeSection = async (params: {
  resumeId: string;
  jobDescriptionText: string;
  sectionType: 'summary' | 'experience' | 'projects' | 'achievements';
  itemId?: string;
  currentResume: StructuredResume;
  originalResume: StructuredResume;
  allowedKeywords?: string[];
}): Promise<{
  structuredOptimized: StructuredResume;
  validationReport: ValidationReport;
  comparisons: BulletComparison[];
}> => {
  try {
    const res = await client.post('/resume/regenerate-section', params, { timeout: 60000 });
    return {
      structuredOptimized: res.data.structuredOptimized,
      validationReport: res.data.validationReport,
      comparisons: res.data.comparisons,
    };
  } catch (err) {
    throw new Error(normalizeError(err));
  }
};

function triggerBlobDownload(blob: Blob, filename: string): void {
  const url = window.URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  link.remove();
  window.URL.revokeObjectURL(url);
}

function buildFallbackFilename(resume: StructuredResume, companyName: string | undefined, ext: 'pdf' | 'docx'): string {
  const clean = (s: string, fb: string) =>
    (s || fb).trim().replace(/[^A-Za-z0-9]+/g, '_').replace(/^_+|_+$/g, '') || fb;
  return `${clean(resume.contact.name, 'Candidate')}_${clean(companyName || 'TargetCompany', 'TargetCompany')}_Resume.${ext}`;
}

export const downloadTailoredPdf = async (
  resume: StructuredResume,
  companyName?: string
): Promise<string> => {
  try {
    const res = await client.post(
      '/resume/download/pdf',
      { resume, companyName },
      { responseType: 'blob', timeout: 60000 }
    );
    const filename =
      (res.headers['x-filename'] as string | undefined) ||
      buildFallbackFilename(resume, companyName, 'pdf');
    triggerBlobDownload(new Blob([res.data], { type: 'application/pdf' }), filename);
    return filename;
  } catch (err) {
    throw new Error(normalizeError(err));
  }
};

export const downloadTailoredDocx = async (
  resume: StructuredResume,
  companyName?: string
): Promise<string> => {
  try {
    const res = await client.post(
      '/resume/download/docx',
      { resume, companyName },
      { responseType: 'blob', timeout: 60000 }
    );
    const filename =
      (res.headers['x-filename'] as string | undefined) ||
      buildFallbackFilename(resume, companyName, 'docx');
    triggerBlobDownload(
      new Blob([res.data], {
        type: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
      }),
      filename
    );
    return filename;
  } catch (err) {
    throw new Error(normalizeError(err));
  }
};

export const reanalyzeTailoredResume = async (params: {
  tailoredResume: StructuredResume;
  jobDescriptionText: string;
  originalScore?: number;
  originalMatchedSkills?: string[];
  originalMatchedKeywords?: string[];
}): Promise<ReanalyzeResult> => {
  try {
    const res = await client.post<ReanalyzeResult & { success: boolean }>('/resume/reanalyze', params, {
      timeout: 90000,
    });
    return {
      originalScore: res.data.originalScore,
      optimizedScore: res.data.optimizedScore,
      scoreDifference: res.data.scoreDifference,
      newlyMatchedSupportedKeywords: res.data.newlyMatchedSupportedKeywords,
      remainingSkillGaps: res.data.remainingSkillGaps,
      optimizedAnalysis: res.data.optimizedAnalysis,
    };
  } catch (err) {
    throw new Error(normalizeError(err));
  }
};
