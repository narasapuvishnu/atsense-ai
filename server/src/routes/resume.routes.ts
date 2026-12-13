import { Router } from 'express';
import { uploadResume as uploadMiddleware } from '../middleware/upload';
import { uploadResume } from '../controllers/resume.controller';
import {
  downloadTailoredDocx,
  downloadTailoredPdf,
  generateTailoredResume,
  getTailoredResumeStatus,
  reanalyzeTailoredResume,
  regenerateResumeSection,
  startTailoredResumeGeneration,
  validateTailoredResume,
} from '../controllers/tailoredResume.controller';

export const resumeRouter = Router();

resumeRouter.post('/upload', (req, res, next) => {
  uploadMiddleware(req, res, (err) => {
    if (err) {
      return next(err);
    }
    return uploadResume(req, res, next);
  });
});

resumeRouter.post('/generate', generateTailoredResume);
resumeRouter.post('/generate/start', startTailoredResumeGeneration);
resumeRouter.get('/generate/:jobId', getTailoredResumeStatus);
resumeRouter.post('/validate', validateTailoredResume);
resumeRouter.post('/regenerate-section', regenerateResumeSection);
resumeRouter.post('/download/pdf', downloadTailoredPdf);
resumeRouter.post('/download/docx', downloadTailoredDocx);
resumeRouter.post('/reanalyze', reanalyzeTailoredResume);
