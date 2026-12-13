export type RequirementMode =
  | 'mandatory'
  | 'alternative'
  | 'multiple_mandatory'
  | 'preferred'
  | 'examples';

export interface JobRequirement {
  text: string;
  type: 'required_skill' | 'preferred_skill' | 'responsibility' | 'experience' | 'education';
  importance: 'high' | 'medium' | 'low';
  mode?: RequirementMode;
  alternatives?: string[];
  requiredItems?: string[];
}

export interface RequirementGroup {
  text: string;
  mode: RequirementMode;
  skills: string[];
  section: 'required' | 'preferred' | 'responsibility' | 'experience' | 'education';
}

export interface ParsedJobDescription {
  rawText: string;
  requiredSkills: string[];
  preferredSkills: string[];
  responsibilities: string[];
  experienceRequirements: string[];
  educationRequirements: string[];
  allRequirements: JobRequirement[];
  requirementGroups: RequirementGroup[];
  keywords: string[];
}

const TECH_SKILLS_PATTERN = /(?<![A-Za-z0-9_])(?:\.NET(?:\s+Core)?|ASP\.NET|C\+\+|C#|Node\.js|React\.js|Express\.js|Next\.js|Vue\.js|JavaScript|TypeScript|Python|Java|React Native|React|Angular|Vue|Express|Django|Flask|FastAPI|Spring Boot|Spring|AWS|Azure|GCP|Docker|Kubernetes|Git|SQL|PostgreSQL|MySQL|MongoDB|Redis|GraphQL|RESTful(?:\s+APIs?)?|REST\s*APIs?|REST|API|HTML5?|CSS3?|Sass|Webpack|Vite|Jest|Cypress|CI\/CD|DevOps|Linux|Agile|Scrum|Android|iOS|Flutter|Machine Learning|ML|AI|TensorFlow|PyTorch|scikit-learn|pandas|NumPy|Go|Golang|Rust|PHP|Ruby|Swift|Kotlin|Scala|Spark|Hadoop|Kafka|Elasticsearch|Jenkins|Terraform|Ansible|Bash|PowerShell|NestJS|Tailwind(?:\s+CSS)?|Bootstrap|Material UI|Redux|tRPC|Prisma|Sequelize|Mongoose|Firebase|Supabase|Vercel|Netlify|Heroku|Microservices|Serverless|OpenAI|LangChain|RAG|Vector|Embedding|NLP|Computer Vision|SDLC|Software Development Life Cycle|MERN|Full Stack|Data Structures|Algorithms|OOP|Object[- ]Oriented(?:\s+Programming)?|DBMS|Operating Systems|Computer Networks|TCP\/IP|Unit Testing|Code Review)(?![A-Za-z0-9_])/gi;

const SOFT_SKILLS_PATTERN = /\b(communication|leadership|teamwork|collaboration|problem[- ]solving|critical[- ]thinking|time[- ]management|adaptability|creativity|mentoring|analytical|detail[- ]oriented|interpersonal)\b/gi;

/**
 * Patterns that identify sections which should be SKIPPED entirely during
 * skill/responsibility extraction. These sections contain eligibility criteria,
 * company information, work-location lists, etc. that are NOT job requirements.
 */
const SKIP_SECTION_PATTERNS = [
  /eligibility\s*criteria/i,
  /work\s*location/i,
  /about\s+(the\s+company|us|ibm|google|microsoft|amazon|meta|apple|american\s+express|amex)/i,
  /^about\s+\w+/i,
  /why\s+(join\s+us|american\s+express|work\s+(here|with\s+us))/i,
  /company\s*(overview|description|profile|culture|benefits)/i,
  /equal\s*opportunity/i,
  /benefits|perks|compensation|salary\s+range/i,
  /what\s+we\s+offer/i,
];

/**
 * Headings, section titles, and promotional taglines that should NEVER be
 * treated as requirements or responsibilities.
 */
const HEADING_OR_TAGLINE_PATTERNS = [
  /^(job|position|role)\s*(description|summary|overview|details|title|profile)\s*:?$/i,
  /^join\s+(the|our)\s+team\b/i,
  /\bmake\s+an\s+impact\s+(right\s+away|today|with\s+us)\b/i,
  /^(how|what)\s+you['’]?ll\s+(do|make\s+an\s+impact|bring|need|get)\s*:?$/i,
  /^(about\s+the\s+role|role\s+overview|who\s+we\s+are|who\s+you\s+are|what\s+we['’]?re\s+looking\s+for)\s*:?$/i,
  /^(key\s+)?(qualifications|requirements|responsibilities|skills|competencies)\s*:?$/i,
  /^(basic|minimum|required|preferred|desired|bonus|additional)\s+(qualifications|requirements|skills|expertise)\s*:?$/i,
  /^you\s+(will|have|bring|are)\s*:?$/i,
  /^apply\s+now\b/i,
];

/**
 * Lines that look like eligibility noise (batch year, branch lists, location
 * lists, backlog requirements, etc.) and should be filtered out even if they
 * appear inside a "required" section.
 */
const ELIGIBILITY_NOISE_PATTERNS = [
  /graduating\s*batch/i,
  /\b\d{4}\b\s*(graduating|batch|passout)/i,
  /branches?\s*:/i,
  /allied\s*branches/i,
  /\b(CSE|AIML|CSBS|IOT|DS)\b.*\b(branch|stream)/i,
  /all\s*cs\s*branches/i,
  /no\s*active\s*backlogs?/i,
  /must\s*(be\s*in|obtain)\s*(their|your)\s*(final|last)\s*year/i,
  /entry\s*level\s*(on.campus|hiring|position)/i,
  /on.campus\s*hiring/i,
  /minimum\s*academic\s*score/i,
  /CGPA\s*\d|GPA\s*\d|\d+\s*%\s*and\s*above/i,
  /flexible\s*to\s*work\s*from\s*anywhere/i,
  /work\s*location\s*[-–:]/i,
  /^(Mysore|Ahmedabad|Coimbatore|Lucknow|Hyderabad|Kolkata|Mumbai|Pune|Bangalore|Chennai|Noida)/i,
  /fluent\s*communication/i,
  /good\s*interpersonal/i,
];

export class JobAnalyzerService {
  parseJobDescription(text: string): ParsedJobDescription {
    const lines = text.split('\n').map(l => l.trim()).filter(l => l.length > 0);

    const requiredSkills: string[] = [];
    const preferredSkills: string[] = [];
    const responsibilities: string[] = [];
    const experienceRequirements: string[] = [];
    const educationRequirements: string[] = [];
    const requirementGroups: RequirementGroup[] = [];

    let currentContext: 'required' | 'preferred' | 'responsibilities' | 'experience' | 'education' | 'skip' | 'general' = 'general';

    for (const line of lines) {
      const lower = line.toLowerCase();
      const cleaned = line.replace(/^[-•*►▸◦·]\s*/, '').replace(/^\d+\.\s*/, '').trim();
      const cleanedLower = cleaned.toLowerCase();

      // --- Section header detection (order matters) ---

      // Skip sections that contain eligibility / company info / locations
      if (this.isSkipSection(cleanedLower)) {
        currentContext = 'skip';
        continue;
      }

      // Detect section context based on cleaned text to avoid matching inline bullet labels
      if (/^(required\s*(professional|technical)?\s*(expertise|skills|qualifications)|must have|essential|minimum qualifications|basic qualifications)/i.test(cleanedLower) && cleanedLower.length < 80) {
        currentContext = 'required';
        continue;
      } else if (/^(preferred\s*(professional|technical)?\s*(expertise|skills|qualifications)|nice to have|bonus|desired|plus)/i.test(cleanedLower) && cleanedLower.length < 80) {
        currentContext = 'preferred';
        continue;
      } else if (/^(responsibilities|duties|what you['’]?ll do|what you will do|your\s*role|you will|primary\s*responsibilities|key responsibilities)/i.test(cleanedLower) && cleanedLower.length < 100) {
        currentContext = 'responsibilities';
        continue;
      } else if (/^(experience|background)/i.test(cleanedLower) && cleanedLower.length < 60) {
        currentContext = 'experience';
        continue;
      } else if (/^(education|academic\s+background|qualifications)/i.test(cleanedLower) && cleanedLower.length < 60) {
        currentContext = 'education';
        continue;
      }

      // Exclude headings, section labels, and promotional taglines (e.g., "Job Description",
      // "Join the team and make an impact right away") from requirements scoring.
      if (this.isHeadingOrTagline(cleaned)) {
        continue;
      }

      // If we're in a skip section, ignore lines
      if (currentContext === 'skip') {
        continue;
      }

      if (cleaned.length < 10) continue;

      // Filter out eligibility noise lines (batch year, branch lists, etc.)
      if (this.isEligibilityNoise(cleaned)) {
        continue;
      }

      const lineSkills = this.extractKeywordsFromLine(cleaned);
      const detectedMode = this.detectRequirementMode(cleaned, currentContext, lineSkills);

      // Handle "preferably" / "is a plus" qualifier — route to preferred instead of required
      if (detectedMode === 'preferred' && currentContext !== 'preferred') {
        if (lineSkills.length > 0) {
          requirementGroups.push({
            text: cleaned,
            mode: 'preferred',
            skills: lineSkills,
            section: 'preferred',
          });
        }
        const extractedSkills = this.extractInlineSkills(cleaned);
        if (extractedSkills.length > 0 && !this.hasAlternativeCue(cleaned)) {
          for (const skill of extractedSkills) {
            if (preferredSkills.length < 15 && !preferredSkills.includes(skill)) {
              preferredSkills.push(skill);
            }
          }
        } else if (preferredSkills.length < 15) {
          preferredSkills.push(cleaned);
        }
        continue;
      }

      // Handle alternative / examples lines (e.g. "Write code with one or more
      // programming languages (e.g., Java, JavaScript, .NET, Python)" or "Java or Python").
      // Keep as a single requirement group instead of splitting every alternative into
      // separate mandatory skills.
      if ((detectedMode === 'alternative' || detectedMode === 'examples') && lineSkills.length >= 2) {
        const targetSection = currentContext === 'preferred' ? 'preferred' : 'required';
        requirementGroups.push({
          text: cleaned,
          mode: detectedMode,
          skills: lineSkills,
          section: targetSection,
        });
        if (targetSection === 'preferred') {
          if (preferredSkills.length < 15 && !preferredSkills.includes(cleaned)) {
            preferredSkills.push(cleaned);
          }
        } else {
          if (requiredSkills.length < 20 && !requiredSkills.includes(cleaned)) {
            requiredSkills.push(cleaned);
          }
        }
        continue;
      }

      // Categorize based on context and content
      if (this.isEducationLine(lower) && !this.isBranchListLine(lower)) {
        educationRequirements.push(cleaned);
      } else if (this.isExperienceLine(lower)) {
        experienceRequirements.push(cleaned);
      } else if (currentContext === 'responsibilities' || this.isResponsibilityLine(lower)) {
        if (responsibilities.length < 15) responsibilities.push(cleaned);
        if (lineSkills.length > 0) {
          requirementGroups.push({
            text: cleaned,
            mode: detectedMode,
            skills: lineSkills,
            section: 'responsibility',
          });
        }
      } else if (currentContext === 'preferred') {
        if (lineSkills.length > 0) {
          requirementGroups.push({
            text: cleaned,
            mode: 'preferred',
            skills: lineSkills,
            section: 'preferred',
          });
        }
        const extractedSkills = this.extractInlineSkills(cleaned);
        if (extractedSkills.length > 1) {
          for (const skill of extractedSkills) {
            if (preferredSkills.length < 15 && !preferredSkills.includes(skill)) {
              preferredSkills.push(skill);
            }
          }
        } else if (preferredSkills.length < 15) {
          preferredSkills.push(cleaned);
        }
      } else if (currentContext === 'required' || this.isSkillLine(cleaned)) {
        if (lineSkills.length > 0) {
          requirementGroups.push({
            text: cleaned,
            mode: detectedMode,
            skills: lineSkills,
            section: 'required',
          });
        }
        const extractedSkills = this.extractInlineSkills(cleaned);
        if (extractedSkills.length > 1 && detectedMode !== 'multiple_mandatory') {
          for (const skill of extractedSkills) {
            if (requiredSkills.length < 20 && !requiredSkills.includes(skill)) {
              requiredSkills.push(skill);
            }
          }
        } else if (extractedSkills.length > 1 && detectedMode === 'multiple_mandatory') {
          for (const skill of extractedSkills) {
            if (requiredSkills.length < 20 && !requiredSkills.includes(skill)) {
              requiredSkills.push(skill);
            }
          }
        } else if (requiredSkills.length < 20) {
          requiredSkills.push(cleaned);
        }
      } else if (lineSkills.length > 0 || this.looksLikeActionableRequirement(cleaned)) {
        if (responsibilities.length < 15) responsibilities.push(cleaned);
      }
    }

    // Extract keywords
    const keywords = this.extractKeywords(text);

    // Build structured requirements for RAG with mode & alternatives metadata
    const groupByText = new Map<string, RequirementGroup>();
    for (const g of requirementGroups) {
      groupByText.set(g.text, g);
    }

    const allRequirements: JobRequirement[] = [
      ...requiredSkills.slice(0, 10).map(s => {
        const g = groupByText.get(s);
        return {
          text: s,
          type: 'required_skill' as const,
          importance: 'high' as const,
          mode: g?.mode ?? this.detectRequirementMode(s, 'required', this.extractKeywordsFromLine(s)),
          ...(g?.mode === 'alternative' || g?.mode === 'examples'
            ? { alternatives: g.skills }
            : g?.mode === 'multiple_mandatory'
            ? { requiredItems: g.skills }
            : {}),
        };
      }),
      ...preferredSkills.slice(0, 8).map(s => ({
        text: s,
        type: 'preferred_skill' as const,
        importance: 'medium' as const,
        mode: 'preferred' as const,
      })),
      ...responsibilities.slice(0, 8).map(r => {
        const g = groupByText.get(r);
        return {
          text: r,
          type: 'responsibility' as const,
          importance: 'high' as const,
          ...(g ? { mode: g.mode } : {}),
          ...(g && (g.mode === 'alternative' || g.mode === 'examples') ? { alternatives: g.skills } : {}),
        };
      }),
      ...experienceRequirements.slice(0, 5).map(e => ({
        text: e,
        type: 'experience' as const,
        importance: 'high' as const,
      })),
      ...educationRequirements.slice(0, 3).map(e => ({
        text: e,
        type: 'education' as const,
        importance: 'medium' as const,
      })),
    ];

    return {
      rawText: text,
      requiredSkills,
      preferredSkills,
      responsibilities,
      experienceRequirements,
      educationRequirements,
      allRequirements,
      requirementGroups,
      keywords,
    };
  }

  extractKeywords(text: string): string[] {
    const techMatches = text.match(new RegExp(TECH_SKILLS_PATTERN.source, 'gi')) || [];
    const softMatches = text.match(new RegExp(SOFT_SKILLS_PATTERN.source, 'gi')) || [];

    const canonicalMap = new Map<string, string>();
    for (const raw of [...techMatches, ...softMatches]) {
      const normalized = raw.trim();
      const key = normalized.toLowerCase();
      if (!canonicalMap.has(key)) {
        canonicalMap.set(key, this.canonicalizeKeyword(normalized));
      }
    }

    return Array.from(canonicalMap.values());
  }

  private extractKeywordsFromLine(line: string): string[] {
    return this.extractKeywords(line);
  }

  private canonicalizeKeyword(raw: string): string {
    const lower = raw.toLowerCase();
    const special: Record<string, string> = {
      '.net': '.NET',
      '.net core': '.NET Core',
      'asp.net': 'ASP.NET',
      'c++': 'C++',
      'c#': 'C#',
      'node.js': 'Node.js',
      'react.js': 'React.js',
      'express.js': 'Express.js',
      'next.js': 'Next.js',
      'vue.js': 'Vue.js',
      'javascript': 'JavaScript',
      'typescript': 'TypeScript',
      'sql': 'SQL',
      'postgresql': 'PostgreSQL',
      'mysql': 'MySQL',
      'mongodb': 'MongoDB',
      'aws': 'AWS',
      'gcp': 'GCP',
      'ci/cd': 'CI/CD',
      'rest': 'REST',
      'rest api': 'REST API',
      'rest apis': 'REST APIs',
      'restful': 'RESTful',
      'api': 'API',
      'html': 'HTML',
      'html5': 'HTML5',
      'css': 'CSS',
      'css3': 'CSS3',
      'oop': 'OOP',
      'sdlc': 'SDLC',
      'dsa': 'DSA',
      'dbms': 'DBMS',
      'mern': 'MERN',
      'nlp': 'NLP',
      'ml': 'ML',
      'ai': 'AI',
      'ios': 'iOS',
      'tcp/ip': 'TCP/IP',
    };
    if (special[lower]) return special[lower];
    return raw.charAt(0).toUpperCase() + raw.slice(1);
  }

  private hasAlternativeCue(line: string): boolean {
    return /\b(one or more|any of|either\b|\be\.?g\.?|such as|including|for example)\b/i.test(line) ||
      /\b[A-Za-z0-9.+#]+\s+or\s+[A-Za-z0-9.+#]+\b/i.test(line);
  }

  private detectRequirementMode(
    line: string,
    context: string,
    skills: string[]
  ): RequirementMode {
    if (
      context === 'preferred' ||
      /\b(preferably|preferred|ideally|is a plus|a plus|nice to have|bonus|optional|desired|advantageous?)\b/i.test(line)
    ) {
      return 'preferred';
    }

    if (/\b(one or more|any of|either\b|\bor\b)\b/i.test(line) && skills.length >= 2) {
      return 'alternative';
    }

    if (/\b(such as|e\.?g\.?|for example|like)\b/i.test(line) && skills.length >= 2) {
      return 'examples';
    }

    if (skills.length >= 2 && /\b(and|both)\b/i.test(line)) {
      return 'multiple_mandatory';
    }

    return 'mandatory';
  }

  private isHeadingOrTagline(line: string): boolean {
    if (HEADING_OR_TAGLINE_PATTERNS.some(p => p.test(line))) {
      return true;
    }
    const words = line.split(/\s+/);
    const hasTech = new RegExp(TECH_SKILLS_PATTERN.source, 'i').test(line);
    const hasActionVerb = this.isResponsibilityLine(line.toLowerCase());
    // Short title-like headings ending in ':' or with <= 5 words and no tech/action cues
    if (line.endsWith(':') && words.length <= 6 && !hasTech) {
      return true;
    }
    if (words.length <= 4 && !hasTech && !hasActionVerb && !this.isExperienceLine(line.toLowerCase()) && !this.isEducationLine(line.toLowerCase())) {
      return true;
    }
    return false;
  }

  private looksLikeActionableRequirement(line: string): boolean {
    const words = line.split(/\s+/);
    if (words.length < 4) return false;
    return /\b(experience|knowledge|proficiency|understanding|ability|skills?|build|develop|design|implement|maintain|collaborate|architect|write|create|debug|test|deploy)\b/i.test(line);
  }

  /**
   * Extract individual skills from a line that contains a comma/slash-separated
   * skill list, e.g. "Programming (preferably in Java, C++, Python, Node.js)."
   * Returns an empty array if the line doesn't look like a skill list.
   */
  private extractInlineSkills(line: string): string[] {
    const parenMatch = line.match(/\((?:preferably\s+(?:in\s+)?|e\.?g\.?,?\s*)?([^)]+)\)/i);
    const candidate = parenMatch ? parenMatch[1] : line;

    if (!/[,\/]/.test(candidate)) return [];

    const parts = candidate
      .split(/[,\/]/)
      .map(s => s.replace(/^[-•*►▸◦·]\s*/, '').replace(/^(?:and|or)\s+/i, '').replace(/[.)]+$/, '').trim())
      .filter(s => s.length >= 2 && s.length < 60);

    if (parts.length >= 2 && parts.every(p => p.split(/\s+/).length <= 6)) {
      return parts;
    }

    return [];
  }

  private isSkipSection(line: string): boolean {
    return SKIP_SECTION_PATTERNS.some(p => p.test(line));
  }

  private isEligibilityNoise(line: string): boolean {
    return ELIGIBILITY_NOISE_PATTERNS.some(p => p.test(line));
  }

  private isBranchListLine(line: string): boolean {
    return /branches?\s*:/i.test(line) || /all\s*cs\s*branches/i.test(line) ||
      /allied\s*branches/i.test(line) || /\b(CSE|CSBS|AIML)\b/i.test(line);
  }

  private isSkillLine(line: string): boolean {
    return new RegExp(TECH_SKILLS_PATTERN.source, 'i').test(line) ||
      /proficiency|experience with|knowledge of|familiar with|write code/i.test(line);
  }

  private isResponsibilityLine(line: string): boolean {
    return /^(develop|build|design|implement|maintain|collaborate|work with|create|manage|lead|ensure|support|provide|analyze|optimize|write|architect|integrate)/i.test(line);
  }

  private isExperienceLine(line: string): boolean {
    return /\d+\+?\s*(years?|yrs?)\s*(of\s*)?(experience|exp)/i.test(line) ||
      /years?\s+of\s+(experience|exp)/i.test(line);
  }

  private isEducationLine(line: string): boolean {
    return /bachelor|master|phd|doctorate|degree|computer science|engineering|diploma|b\.s\.|m\.s\.|b\.e\.|m\.e\.|b\.tech|m\.tech/i.test(line);
  }
}
