import { describe, it, expect, vi } from 'vitest';
import pdfParse from 'pdf-parse';
import mammoth from 'mammoth';
import { ResumeExtractorService } from '../services/resumeExtractor.service';
import { JobAnalyzerService } from '../services/jobAnalyzer.service';
import { KeywordMatcherService } from '../services/keywordMatcher.service';
import { FactualValidatorService } from '../services/factualValidator.service';
import { ResumeComparisonService } from '../services/resumeComparison.service';
import { PdfGeneratorService } from '../services/pdfGenerator.service';
import { DocxGeneratorService } from '../services/docxGenerator.service';
import { GroqService } from '../services/groq.service';
import { LLMOptimizationOutput, StructuredResume } from '../schemas/tailoredResume.schema';

const SAMPLE_RESUME_TEXT = `
Vishnuvardhan Rao
vishnu.rao@example.com | +91 9876543210 | Bengaluru, India
https://linkedin.com/in/vishnu-rao | https://github.com/vishnu-rao | https://vishnurao.dev

PROFESSIONAL SUMMARY
Computer Science graduate skilled in Java, JavaScript, React.js, Node.js, Express.js, MongoDB, and SQL.

TECHNICAL SKILLS
Languages: Java, JavaScript
Frontend: React.js
Backend: Node.js, Express.js
Databases: MongoDB, SQL

EXPERIENCE
Software Engineer Intern | Acme Tech Solutions | May 2024 - Aug 2024
- Built REST API endpoints in Node.js and Express.js for user authentication and profile management.
- Created responsive React.js components integrated with MongoDB and SQL data queries.

PROJECTS
TaskFlow Manager | React.js, Node.js, Express.js, MongoDB | https://github.com/vishnu-rao/taskflow
- Developed a task tracking web application with JavaScript, React.js, and Node.js serving 120 active users.
- Designed MongoDB schemas and Express.js controllers for real-time task updates.

EDUCATION
B.Tech in Computer Science and Engineering | ABC Institute of Technology | 2021 - 2025 | CGPA: 8.8/10

CERTIFICATIONS
- Oracle Certified Foundations Associate (Java)

ACHIEVEMENTS & AWARDS
- Secured 2nd place out of 45 teams in Campus Full-Stack Hackathon 2024.
`;

const SAMPLE_AMEX_STYLE_JD = `
Job Description
Join the team and make an impact right away

Required Qualifications:
- Write code with one or more programming languages (e.g., Java, JavaScript, .NET, Python)
- Experience with React.js, Node.js, Express.js, MongoDB, SQL
- Experience with Agile methodologies and Android mobile development

Preferred Qualifications:
- Knowledge of Python is a plus
`;

describe('ATSense AI-Tailored Resume & JD Requirement Scoring', () => {
  const extractor = new ResumeExtractorService();
  const jobAnalyzer = new JobAnalyzerService();
  const keywordMatcher = new KeywordMatcherService();
  const validator = new FactualValidatorService();
  const comparator = new ResumeComparisonService();
  const pdfGen = new PdfGeneratorService();
  const docxGen = new DocxGeneratorService();

  it('extracts structured resume preserving immutable contact, hyperlinks, skills, dates, and education', () => {
    const structured = extractor.extractStructuredResume(SAMPLE_RESUME_TEXT);

    expect(structured.contact.name).toBe('Vishnuvardhan Rao');
    expect(structured.contact.email).toBe('vishnu.rao@example.com');
    expect(structured.contact.phone).toContain('9876543210');
    expect(structured.contact.linkedin).toBe('https://linkedin.com/in/vishnu-rao');
    expect(structured.contact.github).toBe('https://github.com/vishnu-rao');
    expect(structured.contact.portfolio).toBe('https://vishnurao.dev');
    expect(structured.skills.allSkills).toEqual([
      'Java',
      'JavaScript',
      'React.js',
      'Node.js',
      'Express.js',
      'MongoDB',
      'SQL',
    ]);
    expect(structured.experience[0].dates).toBe('May 2024 - Aug 2024');
    expect(structured.experience[0].company).toBe('Acme Tech Solutions');
    expect(structured.experience[0].isInternship).toBe(true);
    expect(structured.projects[0].url).toBe('https://github.com/vishnu-rao/taskflow');
    expect(structured.education[0].dates).toBe('2021 - 2025');
    expect(structured.education[0].gpaOrPercentage).toContain('8.8/10');
  });

  it('classifies JD keywords strictly: optimizes Java/JavaScript and blocks Python, .NET, Agile, Android', () => {
    const structured = extractor.extractStructuredResume(SAMPLE_RESUME_TEXT);
    const parsedJd = jobAnalyzer.parseJobDescription(SAMPLE_AMEX_STYLE_JD);
    const classification = keywordMatcher.classifyKeywords(parsedJd, structured);

    const allowedLower = classification.allowedKeywords.map(k => k.toLowerCase());
    const forbiddenLower = classification.forbiddenKeywords.map(k => k.toLowerCase());

    expect(allowedLower).toContain('java');
    expect(allowedLower).toContain('javascript');
    expect(allowedLower).toContain('react.js');
    expect(allowedLower).toContain('node.js');
    expect(allowedLower).toContain('express.js');
    expect(allowedLower).toContain('mongodb');
    expect(allowedLower).toContain('sql');

    expect(forbiddenLower).toContain('python');
    expect(forbiddenLower).toContain('.net');
    expect(forbiddenLower).toContain('agile');
    expect(forbiddenLower).toContain('android');
    expect(allowedLower).not.toContain('python');
    expect(allowedLower).not.toContain('.net');
    expect(allowedLower).not.toContain('agile');
    expect(allowedLower).not.toContain('android');
  });

  it('excludes headings like "Job Description" and taglines like "Join the team and make an impact right away" and handles "one or more" alternatives', () => {
    const parsedJd = jobAnalyzer.parseJobDescription(SAMPLE_AMEX_STYLE_JD);

    const allTextsLower = [
      ...parsedJd.requiredSkills,
      ...parsedJd.preferredSkills,
      ...parsedJd.responsibilities,
      ...parsedJd.allRequirements.map(r => r.text),
    ].map(t => t.toLowerCase());

    expect(allTextsLower).not.toContain('job description');
    expect(allTextsLower.some(t => t.includes('join the team and make an impact right away'))).toBe(false);

    const altGroup = parsedJd.requirementGroups.find(
      g => g.mode === 'alternative' && g.skills.some(s => s.toLowerCase() === 'java')
    );
    expect(altGroup).toBeDefined();
    expect(altGroup?.skills.map(s => s.toLowerCase())).toEqual(
      expect.arrayContaining(['java', 'javascript', '.net', 'python'])
    );

    // Verify GroqService.postProcessRequirements removes unselected alternatives (Python, .NET)
    // when candidate already satisfies Java & JavaScript
    process.env.GROQ_API_KEY = process.env.GROQ_API_KEY || 'test-key';
    const groqService = new GroqService();
    const cleanedAnalysis = groqService.postProcessRequirements(
      {
        overallScore: 78,
        matchLevel: 'Good Match',
        summary: 'Strong match on Java and JavaScript.',
        categoryScores: {
          requiredSkills: 24,
          experience: 14,
          responsibilities: 12,
          technicalKeywords: 12,
          projects: 8,
          education: 4,
          atsReadability: 4,
        },
        matchedSkills: ['Java', 'JavaScript', 'React.js', 'Node.js', 'Express.js', 'MongoDB', 'SQL'],
        missingSkills: ['Python', '.NET', 'Agile', 'Android'],
        strengths: ['Matches Java and JavaScript'],
        weaknesses: ['Missing Agile and Android'],
        recommendations: ['Highlight Java and JavaScript projects'],
        evidence: [
          {
            requirement: 'Job Description',
            matchScore: 0,
            status: 'not_found',
            resumeEvidence: [],
            sourceSection: 'general',
            similarity: 0.1,
          },
          {
            requirement: 'Join the team and make an impact right away',
            matchScore: 0,
            status: 'not_found',
            resumeEvidence: [],
            sourceSection: 'general',
            similarity: 0.1,
          },
          {
            requirement: 'Write code with one or more programming languages (e.g., Java, JavaScript, .NET, Python)',
            matchScore: 95,
            status: 'strong_match',
            resumeEvidence: ['Java, JavaScript'],
            sourceSection: 'skills',
            similarity: 0.9,
          },
        ],
        keywordAnalysis: {
          matched: ['Java', 'JavaScript'],
          missing: ['Python', '.NET', 'Agile', 'Android'],
          suggested: [],
        },
      },
      parsedJd,
      SAMPLE_RESUME_TEXT
    );

    expect(cleanedAnalysis.missingSkills).not.toContain('Python');
    expect(cleanedAnalysis.missingSkills).not.toContain('.NET');
    expect(cleanedAnalysis.missingSkills).toEqual(['Agile', 'Android']);
    expect(cleanedAnalysis.keywordAnalysis?.missing).toEqual(['Agile', 'Android']);
    expect(cleanedAnalysis.evidence.map(e => e.requirement)).not.toContain('Job Description');
    expect(cleanedAnalysis.evidence.map(e => e.requirement)).not.toContain(
      'Join the team and make an impact right away'
    );
  });

  it('rejects missing skills, fabricated metrics, unsupported responsibilities, and unsupported achievements while keeping original data unchanged', () => {
    const original = extractor.extractStructuredResume(SAMPLE_RESUME_TEXT);
    const originalSnapshot = JSON.stringify(original);

    const maliciousLlmOutput: LLMOptimizationOutput = {
      summary: {
        original: original.summary.text,
        optimized:
          'Full-stack developer with 4+ years of experience in Java, JavaScript, Python, .NET, and Agile Scrum. Currently learning Kubernetes.',
        evidenceIds: ['ev_summary'],
      },
      experience: [
        {
          id: original.experience[0].id,
          bullets: [
            {
              id: original.experience[0].bullets[0].id,
              original: original.experience[0].bullets[0].text,
              // Truthful rewrite preserving Java/Node.js/Express.js facts
              optimized:
                'Engineered REST API endpoints using Node.js and Express.js to power user authentication and profile management.',
              evidenceIds: [original.experience[0].bullets[0].evidenceId],
              keywordsUsed: ['Node.js', 'Express.js', 'REST API'],
            },
            {
              id: original.experience[0].bullets[1].id,
              original: original.experience[0].bullets[1].text,
              // Hallucinated metric (45%) + Agile + Unit Testing + Android
              optimized:
                'Built React.js components and Android screens in Agile sprints with unit testing, boosting speed by 45%.',
              evidenceIds: [original.experience[0].bullets[1].evidenceId],
              keywordsUsed: ['React.js'],
            },
          ],
        },
      ],
      projects: [
        {
          id: original.projects[0].id,
          bullets: [
            {
              id: original.projects[0].bullets[0].id,
              original: original.projects[0].bullets[0].text,
              // Cross-associates Java (not in this project's evidence) + fabricated team size
              optimized:
                'Led a team of 5 engineers to build a Java and React.js task tracking platform for 120 active users.',
              evidenceIds: [original.projects[0].bullets[0].evidenceId],
              keywordsUsed: ['Java', 'React.js'],
            },
            {
              id: original.projects[0].bullets[1].id,
              original: original.projects[0].bullets[1].text,
              // Hallucinated deployment & code review
              optimized:
                'Architected MongoDB schemas and Express.js controllers, conducting code reviews and CI/CD deployment.',
              evidenceIds: [original.projects[0].bullets[1].evidenceId],
              keywordsUsed: ['MongoDB', 'Express.js'],
            },
          ],
        },
      ],
      achievements: [
        {
          id: original.awards[0].id,
          original: original.awards[0].text,
          // Fabricated 1st place metric instead of 2nd place
          optimized: 'Won 1st place out of 100 teams in Campus Full-Stack Hackathon 2024.',
          evidenceIds: [original.awards[0].evidenceId],
          keywordsUsed: [],
        },
      ],
      changes: [{ section: 'experience', reason: 'Improved action verbs' }],
    };

    const { validatedResume, report } = validator.validateAndMerge(
      original,
      maliciousLlmOutput,
      ['Java', 'JavaScript', 'React.js', 'Node.js', 'Express.js', 'MongoDB', 'SQL']
    );

    // 1. Original structured resume object was never mutated
    expect(JSON.stringify(original)).toBe(originalSnapshot);

    // 2. Immutable fields remain identical
    expect(validatedResume.skills).toEqual(original.skills);
    expect(validatedResume.education).toEqual(original.education);
    expect(validatedResume.experience[0].dates).toBe(original.experience[0].dates);
    expect(validatedResume.contact).toEqual(original.contact);
    expect(validatedResume.projects[0].url).toBe(original.projects[0].url);

    // 3. Truthful Node.js/Express.js rewrite was accepted
    expect(validatedResume.experience[0].bullets[0].text).toBe(
      'Engineered REST API endpoints using Node.js and Express.js to power user authentication and profile management.'
    );

    // 4. All hallucinated/unsupported edits were automatically restored to original
    expect(validatedResume.summary.text).toBe(original.summary.text);
    expect(validatedResume.experience[0].bullets[1].text).toBe(original.experience[0].bullets[1].text);
    expect(validatedResume.projects[0].bullets[0].text).toBe(original.projects[0].bullets[0].text);
    expect(validatedResume.projects[0].bullets[1].text).toBe(original.projects[0].bullets[1].text);
    expect(validatedResume.awards[0].text).toBe(original.awards[0].text);

    // 5. Validation report recorded the rejections
    expect(report.revertedCount).toBe(5);
    expect(report.acceptedCount).toBe(1);
    expect(report.introducedSkillsDetected).toEqual(
      expect.arrayContaining(['Python', '.NET', 'Agile', 'Android'])
    );
    expect(report.unsupportedMetricsDetected).toEqual(expect.arrayContaining(['45%', '1st', '100']));
    expect(report.immutableFieldsVerified).toBe(true);
  });

  it('supports rejecting individual changes and reflecting manual edits in selectable PDF and editable DOCX downloads', async () => {
    const original = extractor.extractStructuredResume(SAMPLE_RESUME_TEXT);
    const llmOutput: LLMOptimizationOutput = {
      summary: {
        original: original.summary.text,
        optimized:
          'Software engineering graduate experienced in Java, JavaScript, React.js, Node.js, Express.js, MongoDB, and SQL.',
        evidenceIds: ['ev_summary'],
      },
      experience: [
        {
          id: original.experience[0].id,
          bullets: [
            {
              id: original.experience[0].bullets[0].id,
              original: original.experience[0].bullets[0].text,
              optimized:
                'Engineered REST API endpoints in Node.js and Express.js to support user authentication and profile management.',
              evidenceIds: [original.experience[0].bullets[0].evidenceId],
              keywordsUsed: ['Node.js', 'Express.js', 'REST API'],
            },
          ],
        },
      ],
      projects: [],
      achievements: [],
      changes: [{ section: 'summary', reason: 'Sharpened summary wording' }],
    };

    const { validatedResume, report } = validator.validateAndMerge(original, llmOutput, [
      'Java',
      'JavaScript',
      'Node.js',
      'Express.js',
    ]);
    const comparisons = comparator.buildComparison({
      originalResume: original,
      validatedResume,
      llmOutput,
      validationReport: report,
      allowedKeywords: ['Java', 'JavaScript', 'Node.js', 'Express.js'],
    });

    // Reject individual change (reject summary, keep experience bullet)
    const afterIndividualReject: StructuredResume = JSON.parse(JSON.stringify(validatedResume));
    afterIndividualReject.summary.text = comparisons.find(c => c.id === 'summary')!.original;
    expect(afterIndividualReject.summary.text).toBe(original.summary.text);
    expect(afterIndividualReject.experience[0].bullets[0].text).toContain('Engineered REST API endpoints');

    // Apply a manual edit and validate
    const manuallyEdited: StructuredResume = JSON.parse(JSON.stringify(afterIndividualReject));
    const manualPhrase = 'Architected scalable Node.js and Express.js REST API endpoints for user authentication.';
    manuallyEdited.experience[0].bullets[0].text = manualPhrase;

    const revalidated = validator.validateEditedResume(original, manuallyEdited, ['Node.js', 'Express.js']);
    expect(revalidated.validatedResume.experience[0].bullets[0].text).toBe(manualPhrase);

    // Generate PDF & verify text is selectable/extractable and contains manual edit + hyperlinks + no ATSense watermark
    const pdfBuffer = await pdfGen.generatePdfBuffer(revalidated.validatedResume);
    expect(pdfBuffer.length).toBeGreaterThan(1000);
    const parsedPdf = await pdfParse(pdfBuffer);
    expect(parsedPdf.text).toContain('Vishnuvardhan Rao');
    expect(parsedPdf.text).toContain('Architected scalable Node.js and Express.js REST API endpoints');
    expect(parsedPdf.text).toContain('linkedin.com/in/vishnu-rao');
    expect(parsedPdf.text).toContain('github.com/vishnu-rao/taskflow');
    expect(parsedPdf.text).not.toContain('ATSense');
    expect(parsedPdf.text).not.toContain('ATS Score');

    // Generate DOCX & verify document is editable and contains manual edit + preserved links
    const docxBuffer = await docxGen.generateDocxBuffer(revalidated.validatedResume);
    expect(docxBuffer.length).toBeGreaterThan(1000);
    const extractedDocx = await mammoth.extractRawText({ buffer: docxBuffer });
    expect(extractedDocx.value).toContain('Vishnuvardhan Rao');
    expect(extractedDocx.value).toContain('Architected scalable Node.js and Express.js REST API endpoints');
    expect(extractedDocx.value).toContain('B.Tech in Computer Science and Engineering');
    expect(extractedDocx.value).not.toContain('ATSense');
  });

  it('re-analyzes tailored resume against the EXACT same job description without artificially inflating score', async () => {
    const original = extractor.extractStructuredResume(SAMPLE_RESUME_TEXT);
    const plainText = extractor.toPlainText(original);
    expect(plainText).toContain('Vishnuvardhan Rao');
    expect(plainText).toContain('Java, JavaScript');

    // Verify controller uses exact same jobDescriptionText & returns raw score difference without artificial boost
    process.env.QDRANT_URL = process.env.QDRANT_URL || 'http://localhost:6333';
    process.env.GROQ_API_KEY = process.env.GROQ_API_KEY || 'test-key';
    const { reanalyzeTailoredResume } = await import('../controllers/tailoredResume.controller');
    const { QdrantService } = await import('../services/qdrant.service');
    const { EmbeddingService } = await import('../services/embedding.service');

    const qdrant = QdrantService.getInstance();
    const embedder = EmbeddingService.getInstance();

    const embedSpy = vi.spyOn(embedder, 'generateEmbeddings').mockResolvedValue([[0.1, 0.2], [0.1, 0.2], [0.1, 0.2]]);
    const singleEmbedSpy = vi.spyOn(embedder, 'generateEmbedding').mockResolvedValue([0.1, 0.2]);
    const upsertSpy = vi.spyOn(qdrant, 'upsertChunks').mockResolvedValue(undefined);
    const searchSpy = vi.spyOn(qdrant, 'searchSimilar').mockResolvedValue([
      {
        id: 1,
        score: 0.88,
        similarity: 0.88,
        section: 'skills',
        text: 'Languages: Java, JavaScript',
        payload: {
          documentId: 'temp',
          section: 'skills',
          chunkIndex: 0,
          text: 'Languages: Java, JavaScript',
          documentType: 'resume',
        },
      },
    ]);
    const countSpy = vi.spyOn(qdrant, 'countDocumentChunks').mockResolvedValue(3);
    const deleteSpy = vi.spyOn(qdrant, 'deleteDocumentChunks').mockResolvedValue(undefined);
    const groqSpy = vi.spyOn(GroqService.prototype, 'evaluateResumeMatch').mockResolvedValue({
      overallScore: 76, // Unchanged or lower than 80 — must NOT be artificially inflated
      matchLevel: 'Good Match',
      summary: 'Re-analyzed objectively.',
      categoryScores: {
        requiredSkills: 24,
        experience: 14,
        responsibilities: 11,
        technicalKeywords: 11,
        projects: 8,
        education: 4,
        atsReadability: 4,
      },
      matchedSkills: ['Java', 'JavaScript', 'React.js', 'Node.js'],
      missingSkills: ['Agile', 'Android'],
      strengths: ['Strong JavaScript and Node.js background'],
      weaknesses: ['Missing Agile and Android'],
      recommendations: [],
      evidence: [],
      keywordAnalysis: {
        matched: ['Java', 'JavaScript', 'REST API'],
        missing: ['Agile', 'Android'],
        suggested: [],
      },
    });

    const req = {
      body: {
        tailoredResume: original,
        jobDescriptionText: SAMPLE_AMEX_STYLE_JD,
        originalScore: 80,
        originalMatchedSkills: ['Java', 'JavaScript'],
        originalMatchedKeywords: ['Java', 'JavaScript'],
      },
    } as unknown as import('express').Request;

    let jsonPayload: Record<string, unknown> | undefined;
    const res = {
      status: vi.fn().mockReturnThis(),
      json: vi.fn((payload: Record<string, unknown>) => {
        jsonPayload = payload;
      }),
    } as unknown as import('express').Response;
    const next = vi.fn();

    await reanalyzeTailoredResume(req, res, next);

    expect(next).not.toHaveBeenCalled();
    expect(groqSpy).toHaveBeenCalledTimes(1);
    const passedJd = groqSpy.mock.calls[0][0];
    expect(passedJd.rawText).toBe(SAMPLE_AMEX_STYLE_JD);
    expect(jsonPayload?.originalScore).toBe(80);
    expect(jsonPayload?.optimizedScore).toBe(76);
    expect(jsonPayload?.scoreDifference).toBe(-4);
    expect(jsonPayload?.newlyMatchedSupportedKeywords).toEqual(
      expect.arrayContaining(['React.js', 'Node.js', 'REST API'])
    );
    expect(deleteSpy).toHaveBeenCalledTimes(1);

    embedSpy.mockRestore();
    singleEmbedSpy.mockRestore();
    upsertSpy.mockRestore();
    searchSpy.mockRestore();
    countSpy.mockRestore();
    deleteSpy.mockRestore();
    groqSpy.mockRestore();
  });
});
