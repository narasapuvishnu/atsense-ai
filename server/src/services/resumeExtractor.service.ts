import {
  EvidenceEntry,
  ResumeAwardItem,
  ResumeBullet,
  ResumeContact,
  ResumeEducationItem,
  ResumeExperienceItem,
  ResumeOtherSectionSchema,
  ResumeProjectItem,
  StructuredResume,
} from '../schemas/tailoredResume.schema';
import { z } from 'zod';

type OtherSection = z.infer<typeof ResumeOtherSectionSchema>;

interface SectionBlock {
  key: 'header' | 'summary' | 'skills' | 'experience' | 'projects' | 'education' | 'certifications' | 'awards' | 'other';
  title: string;
  lines: string[];
}

const SECTION_HEADER_RULES: Array<{
  key: SectionBlock['key'];
  regex: RegExp;
}> = [
  { key: 'summary', regex: /^(?:professional\s+summary|executive\s+summary|summary|profile|career\s+objective|objective|about\s+me)\s*:?$/i },
  { key: 'skills', regex: /^(?:technical\s+skills|core\s+competencies|skills|technologies|tools\s*(?:&|and)\s*technologies|key\s+skills|tech\s+stack)\s*:?$/i },
  { key: 'experience', regex: /^(?:work\s+experience|professional\s+experience|experience|employment\s+history|career\s+history|internships?|work\s+history)\s*:?$/i },
  { key: 'projects', regex: /^(?:projects|personal\s+projects|key\s+projects|academic\s+projects|notable\s+projects|selected\s+projects)\s*:?$/i },
  { key: 'education', regex: /^(?:education|academic\s+background|academic\s+qualifications|educational\s+qualifications)\s*:?$/i },
  { key: 'certifications', regex: /^(?:certifications|certificates|licenses(?:\s*(?:&|and)\s*certifications)?|credentials)\s*:?$/i },
  { key: 'awards', regex: /^(?:achievements|accomplishments|awards|honors|recognition)(?:\s*(?:&|and|\/)\s*(?:achievements|accomplishments|awards|honors|recognition))*\s*:?$/i },
  { key: 'other', regex: /^(?:publications|volunteer(?:\s+experience)?|extracurricular(?:\s+activities)?|leadership|relevant\s+coursework|coursework|languages|interests|activities)\s*:?$/i },
];

const DATE_RANGE_REGEX = /(?:(?:Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Sept|Oct|Nov|Dec)[a-z]*\.?\s+\d{4}|\b(?:19|20)\d{2}\b|\b\d{1,2}\/\d{4}\b)\s*(?:[-–—to]+\s*(?:(?:Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Sept|Oct|Nov|Dec)[a-z]*\.?\s+\d{4}|\b(?:19|20)\d{2}\b|\b\d{1,2}\/\d{4}\b|Present|Current|Ongoing|Till\s+Date))?/i;

export class ResumeExtractorService {
  extractStructuredResume(rawText: string, extractedLinks: string[] = []): StructuredResume {
    const normalizedText = rawText
      .replace(/\r\n/g, '\n')
      .replace(/\r/g, '\n')
      .trim();

    const blocks = this.segmentIntoSections(normalizedText);
    const evidenceRegistry: Record<string, EvidenceEntry> = {};

    const headerBlock = blocks.find(b => b.key === 'header');
    const contact = this.extractContact(headerBlock?.lines ?? [], normalizedText, extractedLinks);

    const summaryBlock = blocks.find(b => b.key === 'summary');
    const summaryText = summaryBlock ? this.joinParagraphLines(summaryBlock.lines) : '';
    if (summaryText) {
      evidenceRegistry['ev_summary'] = {
        id: 'ev_summary',
        section: 'summary',
        text: summaryText,
      };
    }

    const skillsBlocks = blocks.filter(b => b.key === 'skills');
    const skills = this.extractSkills(skillsBlocks.flatMap(b => b.lines), evidenceRegistry);

    const experienceBlocks = blocks.filter(b => b.key === 'experience');
    const experience = this.extractExperience(experienceBlocks.flatMap(b => b.lines), evidenceRegistry);

    const projectBlocks = blocks.filter(b => b.key === 'projects');
    const projects = this.extractProjects(projectBlocks.flatMap(b => b.lines), extractedLinks, evidenceRegistry);

    const educationBlocks = blocks.filter(b => b.key === 'education');
    const education = this.extractEducation(educationBlocks.flatMap(b => b.lines), evidenceRegistry);

    const certBlocks = blocks.filter(b => b.key === 'certifications');
    const certifications = this.extractSimpleList(certBlocks.flatMap(b => b.lines), 'cert');

    const awardBlocks = blocks.filter(b => b.key === 'awards');
    const awards = this.extractAwards(awardBlocks.flatMap(b => b.lines), evidenceRegistry);

    const otherBlocks = blocks.filter(b => b.key === 'other');
    const otherSections: OtherSection[] = otherBlocks.map((b, idx) => ({
      id: `other_${idx + 1}`,
      title: b.title,
      items: this.cleanBulletLines(b.lines),
    })).filter(s => s.items.length > 0);

    // Register remaining skills/education/cert facts into evidenceRegistry for validation
    certifications.forEach((c, idx) => {
      evidenceRegistry[`ev_cert_${idx + 1}`] = {
        id: `ev_cert_${idx + 1}`,
        section: 'certifications',
        text: c.text,
      };
    });

    const extractionStatus = this.evaluateCompleteness({
      contact,
      skills,
      experience,
      projects,
      education,
    });

    return {
      contact,
      summary: {
        id: 'summary',
        text: summaryText,
        evidenceIds: summaryText ? ['ev_summary'] : [],
      },
      skills,
      experience,
      projects,
      education,
      certifications,
      awards,
      otherSections,
      evidenceRegistry,
      extractionStatus,
    };
  }

  private segmentIntoSections(text: string): SectionBlock[] {
    const rawLines = text.split('\n').map(l => l.trim());
    const blocks: SectionBlock[] = [];
    let current: SectionBlock = { key: 'header', title: 'Header', lines: [] };

    for (const line of rawLines) {
      if (!line) continue;

      const matchedRule = this.matchSectionHeader(line);
      if (matchedRule) {
        if (current.lines.length > 0 || current.key === 'header') {
          blocks.push(current);
        }
        current = {
          key: matchedRule.key,
          title: line.replace(/:$/, '').trim(),
          lines: [],
        };
      } else {
        current.lines.push(line);
      }
    }

    if (current.lines.length > 0) {
      blocks.push(current);
    }

    return blocks;
  }

  private matchSectionHeader(line: string): { key: SectionBlock['key'] } | null {
    const cleaned = line.replace(/^[-•*►▸◦·#\s]+/, '').trim();
    if (cleaned.length > 55) return null;

    for (const rule of SECTION_HEADER_RULES) {
      if (rule.regex.test(cleaned)) {
        return { key: rule.key };
      }
    }
    return null;
  }

  private extractContact(
    headerLines: string[],
    fullText: string,
    extractedLinks: string[]
  ): ResumeContact {
    const headerText = headerLines.join(' \n ');
    const searchSpace = `${headerText}\n${extractedLinks.join('\n')}\n${fullText.slice(0, 600)}`;

    const emailMatch = searchSpace.match(/[\w.+-]+@[\w-]+\.[\w.-]+/);
    const email = emailMatch ? emailMatch[0] : '';

    const phoneMatch = headerText.match(/(?:\+?\d{1,3}[\s.-]?)?(?:\(?\d{2,5}\)?[\s.-]?)?\d{3,5}[\s.-]?\d{4}/);
    const phone = phoneMatch ? phoneMatch[0].trim() : '';

    const allUrls = Array.from(
      new Set([
        ...extractedLinks,
        ...(searchSpace.match(/(?:https?:\/\/|www\.)[^\s<>()|,;]+/gi) || []),
        ...(searchSpace.match(/(?:linkedin\.com\/in\/|github\.com\/)[A-Za-z0-9_.-]+/gi) || []),
      ])
    ).map(u => u.replace(/[.,;]+$/, ''));

    const normalizeUrl = (u: string): string => {
      if (!u) return '';
      if (/^mailto:/i.test(u)) return u;
      return /^https?:\/\//i.test(u) ? u : `https://${u}`;
    };

    const linkedinRaw = allUrls.find(u => /linkedin\.com/i.test(u)) || '';
    const githubRaw = allUrls.find(u => /github\.com/i.test(u)) || '';
    const portfolioRaw =
      allUrls.find(
        u =>
          !/linkedin\.com|github\.com|^mailto:/i.test(u) &&
          /\.(dev|io|me|com|org|net|app|site|xyz|tech|in)/i.test(u)
      ) || '';

    // Name heuristic: first header line that isn't email, phone, URL, or location-only
    let name = '';
    for (const line of headerLines) {
      const candidate = line.split(/[|•·]/)[0].trim();
      if (
        candidate.length >= 2 &&
        candidate.length <= 60 &&
        !/@/.test(candidate) &&
        !/https?:\/\/|linkedin\.com|github\.com|www\./i.test(candidate) &&
        !/^\+?\d[\d\s()-]{6,}$/.test(candidate) &&
        !/^(resume|curriculum vitae|cv)$/i.test(candidate)
      ) {
        name = candidate;
        break;
      }
    }

    // Location heuristic: check header lines for city, state / country or address token
    let location = '';
    for (const line of headerLines.slice(1, 6)) {
      const segments = line.split(/[|•·]/).map(s => s.trim());
      for (const seg of segments) {
        if (
          seg !== name &&
          !/@/.test(seg) &&
          !/https?:\/\/|linkedin|github|www\./i.test(seg) &&
          !/^\+?\d[\d\s()-]{6,}$/.test(seg) &&
          /,|\b(India|USA|United States|UK|Canada|Remote|Bengaluru|Bangalore|Hyderabad|Pune|Mumbai|Chennai|Delhi|Noida|New York|San Francisco|Austin|Seattle)\b/i.test(seg) &&
          seg.length <= 60
        ) {
          location = seg;
          break;
        }
      }
      if (location) break;
    }

    const links = allUrls
      .filter(u => !/^mailto:/i.test(u))
      .map(u => {
        const full = normalizeUrl(u);
        let label = 'Website';
        if (/linkedin\.com/i.test(full)) label = 'LinkedIn';
        else if (/github\.com/i.test(full)) label = 'GitHub';
        return { label, url: full };
      });

    return {
      name: name || 'Candidate',
      email,
      phone,
      location,
      linkedin: normalizeUrl(linkedinRaw),
      github: normalizeUrl(githubRaw),
      portfolio: normalizeUrl(portfolioRaw),
      links,
    };
  }

  private extractSkills(
    lines: string[],
    evidenceRegistry: Record<string, EvidenceEntry>
  ): StructuredResume['skills'] {
    const cleanedLines = lines.map(l => l.replace(/^[-•*►▸◦·]\s*/, '').trim()).filter(Boolean);
    const rawText = cleanedLines.join('\n');
    const categories: Array<{ label: string; items: string[] }> = [];
    const allSkillsSet = new Set<string>();

    cleanedLines.forEach((line, idx) => {
      evidenceRegistry[`ev_skill_${idx + 1}`] = {
        id: `ev_skill_${idx + 1}`,
        section: 'skills',
        text: line,
      };

      const colonIdx = line.indexOf(':');
      if (colonIdx > 0 && colonIdx < 35) {
        const label = line.slice(0, colonIdx).trim();
        const rest = line.slice(colonIdx + 1).trim();
        const items = rest
          .split(/[,|•·;]/)
          .map(s => s.trim())
          .filter(Boolean);
        if (items.length > 0) {
          categories.push({ label, items });
          items.forEach(item => allSkillsSet.add(item));
          return;
        }
      }

      const items = line
        .split(/[,|•·;]/)
        .map(s => s.trim())
        .filter(Boolean);
      if (items.length > 0) {
        if (categories.length === 0) {
          categories.push({ label: 'Technical Skills', items: [...items] });
        } else {
          categories[categories.length - 1].items.push(...items);
        }
        items.forEach(item => allSkillsSet.add(item));
      }
    });

    return {
      rawText,
      categories,
      allSkills: Array.from(allSkillsSet),
    };
  }

  private extractExperience(
    lines: string[],
    evidenceRegistry: Record<string, EvidenceEntry>
  ): ResumeExperienceItem[] {
    if (lines.length === 0) return [];

    const entries: ResumeExperienceItem[] = [];
    let current: ResumeExperienceItem | null = null;
    let entryCounter = 0;

    const flush = () => {
      if (current) {
        entries.push(current);
        current = null;
      }
    };

    for (let i = 0; i < lines.length; i++) {
      const line = lines[i];
      const isBullet = /^[-•*►▸◦·]\s+/.test(line);
      const hasDate = DATE_RANGE_REGEX.test(line);

      if (!isBullet && (hasDate || (!current && line.length < 100))) {
        // Could be a continuation subtitle (company/title on next line after title/company)
        if (
          current &&
          current.bullets.length === 0 &&
          (!current.dates || !current.company || current.company === current.title) &&
          line.length < 90
        ) {
          const dateMatch = line.match(DATE_RANGE_REGEX);
          if (dateMatch && !current.dates) {
            current.dates = dateMatch[0].trim();
            const remainder = line.replace(dateMatch[0], '').replace(/[|•·–—-]+$/, '').trim();
            if (remainder && !current.company) current.company = remainder;
          } else if (!current.company) {
            current.company = line;
          }
          current.isInternship = /intern|trainee|apprentice/i.test(`${current.title} ${current.company}`);
          continue;
        }

        flush();
        entryCounter++;
        const id = `exp_${entryCounter}`;
        const dateMatch = line.match(DATE_RANGE_REGEX);
        const dates = dateMatch ? dateMatch[0].trim() : '';
        const withoutDate = dates ? line.replace(dates, '').replace(/[|•·–—-]\s*$/, '').trim() : line;

        const parts = withoutDate.split(/\s*[|–—@]\s*|\s+at\s+/i).map(p => p.trim()).filter(Boolean);
        let title = parts[0] || withoutDate;
        let company = parts[1] || '';

        // Look ahead one line if company or dates missing
        if (!company && i + 1 < lines.length && !/^[-•*►▸◦·]\s+/.test(lines[i + 1]) && lines[i + 1].length < 90) {
          const nextLine = lines[i + 1];
          const nextDate = nextLine.match(DATE_RANGE_REGEX);
          if (!dates && nextDate) {
            current = {
              id,
              title,
              company: nextLine.replace(nextDate[0], '').replace(/[|•·–—-]+$/, '').trim() || title,
              dates: nextDate[0].trim(),
              location: '',
              isInternship: /intern|trainee|apprentice/i.test(line + ' ' + nextLine),
              bullets: [],
            };
            i++;
            continue;
          } else if (!nextDate && !DATE_RANGE_REGEX.test(nextLine)) {
            company = nextLine;
            i++;
          }
        }

        current = {
          id,
          title,
          company: company || title,
          dates,
          location: parts[2] || '',
          isInternship: /intern|trainee|apprentice/i.test(`${title} ${company}`),
          bullets: [],
        };
      } else {
        if (!current) {
          entryCounter++;
          current = {
            id: `exp_${entryCounter}`,
            title: 'Experience',
            company: '',
            dates: '',
            location: '',
            isInternship: false,
            bullets: [],
          };
        }

        const bulletText = line.replace(/^[-•*►▸◦·]\s*/, '').trim();
        if (!bulletText) continue;

        const bulletIdx = current.bullets.length + 1;
        const bulletId = `${current.id}_b${bulletIdx}`;
        const evidenceId = `ev_${bulletId}`;

        const bullet: ResumeBullet = {
          id: bulletId,
          text: bulletText,
          evidenceId,
          evidenceIds: [evidenceId],
        };
        current.bullets.push(bullet);

        evidenceRegistry[evidenceId] = {
          id: evidenceId,
          section: 'experience',
          parentId: current.id,
          text: bulletText,
        };
      }
    }

    flush();
    return entries;
  }

  private extractProjects(
    lines: string[],
    extractedLinks: string[],
    evidenceRegistry: Record<string, EvidenceEntry>
  ): ResumeProjectItem[] {
    if (lines.length === 0) return [];

    const projects: ResumeProjectItem[] = [];
    let current: ResumeProjectItem | null = null;
    let projectCounter = 0;

    const flush = () => {
      if (current) {
        projects.push(current);
        current = null;
      }
    };

    for (const line of lines) {
      const isBullet = /^[-•*►▸◦·]\s+/.test(line);
      const looksLikeProjectHeader =
        !isBullet &&
        (
          !current ||
          /\|/.test(line) ||
          DATE_RANGE_REGEX.test(line) ||
          /https?:\/\//i.test(line) ||
          (line.length < 85 && !/[.!?]$/.test(line) && current.bullets.length > 0)
        );

      if (looksLikeProjectHeader) {
        flush();
        projectCounter++;
        const id = `proj_${projectCounter}`;

        const urlMatch = line.match(/https?:\/\/[^\s|)]+/i);
        const dateMatch = line.match(DATE_RANGE_REGEX);
        let cleanedHeader = line;
        if (urlMatch) cleanedHeader = cleanedHeader.replace(urlMatch[0], '');
        if (dateMatch) cleanedHeader = cleanedHeader.replace(dateMatch[0], '');

        const segments = cleanedHeader.split(/\s*[|–—]\s*/).map(s => s.trim()).filter(Boolean);
        const name = (segments[0] || cleanedHeader).replace(/[:\-–—]+$/, '').trim();
        const techStack = segments.slice(1).join(', ').trim();

        // Try matching a repo/project URL from extractedLinks if none inline
        let url = urlMatch ? urlMatch[0].replace(/[.,;)]+$/, '') : '';
        if (!url && name) {
          const nameSlug = name.toLowerCase().replace(/[^a-z0-9]+/g, '');
          const matchedLink = extractedLinks.find(
            l =>
              !/linkedin\.com/i.test(l) &&
              nameSlug.length >= 4 &&
              l.toLowerCase().replace(/[^a-z0-9]+/g, '').includes(nameSlug.slice(0, 8))
          );
          if (matchedLink) url = matchedLink;
        }

        current = {
          id,
          name: name || `Project ${projectCounter}`,
          url,
          techStack,
          dates: dateMatch ? dateMatch[0].trim() : '',
          bullets: [],
        };
      } else {
        if (!current) {
          projectCounter++;
          current = {
            id: `proj_${projectCounter}`,
            name: `Project ${projectCounter}`,
            url: '',
            techStack: '',
            dates: '',
            bullets: [],
          };
        }

        const bulletText = line.replace(/^[-•*►▸◦·]\s*/, '').trim();
        if (!bulletText) continue;

        const bulletIdx = current.bullets.length + 1;
        const bulletId = `${current.id}_b${bulletIdx}`;
        const evidenceId = `ev_${bulletId}`;

        current.bullets.push({
          id: bulletId,
          text: bulletText,
          evidenceId,
          evidenceIds: [evidenceId],
        });

        evidenceRegistry[evidenceId] = {
          id: evidenceId,
          section: 'projects',
          parentId: current.id,
          text: bulletText,
        };
      }
    }

    flush();
    return projects;
  }

  private extractEducation(
    lines: string[],
    evidenceRegistry: Record<string, EvidenceEntry>
  ): ResumeEducationItem[] {
    if (lines.length === 0) return [];

    const items: ResumeEducationItem[] = [];
    let current: ResumeEducationItem | null = null;
    let counter = 0;

    const flush = () => {
      if (current) {
        items.push(current);
        current = null;
      }
    };

    for (const line of lines) {
      const cleaned = line.replace(/^[-•*►▸◦·]\s*/, '').trim();
      if (!cleaned) continue;

      const hasDegree = /\b(bachelor|master|b\.?tech|m\.?tech|b\.?e\.?|m\.?e\.?|b\.?s\.?|m\.?s\.?|b\.?sc|m\.?sc|ph\.?d|diploma|high school|secondary|xii|x)\b/i.test(cleaned);
      const hasInstitution = /\b(university|institute|college|school|academy|iit|nit|vit|bits)\b/i.test(cleaned);
      const gpaMatch = cleaned.match(/(?:CGPA|GPA|Percentage|Score)\s*[:\-]?\s*[\d.]+\s*(?:\/\s*\d+|%)?|\b\d{1,2}\.\d{1,2}\s*(?:\/\s*(?:10|4(?:\.0)?)|%)/i);
      const dateMatch = cleaned.match(DATE_RANGE_REGEX);

      if (!current || hasInstitution || (hasDegree && current.degree)) {
        if (current && !current.degree && hasDegree) {
          current.degree = dateMatch ? cleaned.replace(dateMatch[0], '').trim() : cleaned;
          if (dateMatch && !current.dates) current.dates = dateMatch[0].trim();
          if (gpaMatch && !current.gpaOrPercentage) current.gpaOrPercentage = gpaMatch[0].trim();
          continue;
        }
        flush();
        counter++;
        const id = `edu_${counter}`;
        let remainder = cleaned;
        if (dateMatch) remainder = remainder.replace(dateMatch[0], '');
        if (gpaMatch) remainder = remainder.replace(gpaMatch[0], '');
        const parts = remainder.split(/\s*[|–—]\s*/).map(p => p.trim()).filter(Boolean);

        current = {
          id,
          institution: hasInstitution ? (parts[0] || remainder.trim()) : (parts[1] || parts[0] || ''),
          degree: hasDegree ? (hasInstitution ? (parts[1] || '') : (parts[0] || '')) : (parts[1] || ''),
          dates: dateMatch ? dateMatch[0].trim() : '',
          gpaOrPercentage: gpaMatch ? gpaMatch[0].trim() : '',
          details: '',
        };
      } else {
        if (hasDegree && !current.degree) {
          current.degree = dateMatch ? cleaned.replace(dateMatch[0], '').replace(gpaMatch?.[0] ?? '', '').trim() : cleaned;
        } else if (hasInstitution && !current.institution) {
          current.institution = cleaned;
        } else {
          current.details = current.details ? `${current.details}; ${cleaned}` : cleaned;
        }
        if (dateMatch && !current.dates) current.dates = dateMatch[0].trim();
        if (gpaMatch && !current.gpaOrPercentage) current.gpaOrPercentage = gpaMatch[0].trim();
      }

      evidenceRegistry[`ev_edu_${counter}`] = {
        id: `ev_edu_${counter}`,
        section: 'education',
        text: [current.institution, current.degree, current.dates, current.gpaOrPercentage].filter(Boolean).join(' | '),
      };
    }

    flush();
    return items;
  }

  private extractSimpleList(lines: string[], prefix: string): Array<{ id: string; text: string }> {
    return this.cleanBulletLines(lines).map((text, idx) => ({
      id: `${prefix}_${idx + 1}`,
      text,
    }));
  }

  private extractAwards(
    lines: string[],
    evidenceRegistry: Record<string, EvidenceEntry>
  ): ResumeAwardItem[] {
    return this.cleanBulletLines(lines).map((text, idx) => {
      const id = `award_${idx + 1}`;
      const evidenceId = `ev_${id}`;
      evidenceRegistry[evidenceId] = {
        id: evidenceId,
        section: 'awards',
        text,
      };
      return { id, text, evidenceId };
    });
  }

  private cleanBulletLines(lines: string[]): string[] {
    return lines
      .map(l => l.replace(/^[-•*►▸◦·]\s*/, '').trim())
      .filter(Boolean);
  }

  private joinParagraphLines(lines: string[]): string {
    return lines.map(l => l.replace(/^[-•*►▸◦·]\s*/, '').trim()).filter(Boolean).join(' ');
  }

  private evaluateCompleteness(data: {
    contact: ResumeContact;
    skills: StructuredResume['skills'];
    experience: ResumeExperienceItem[];
    projects: ResumeProjectItem[];
    education: ResumeEducationItem[];
  }): StructuredResume['extractionStatus'] {
    const missingFields: string[] = [];
    const warnings: string[] = [];

    if (!data.contact.name || data.contact.name === 'Candidate') {
      missingFields.push('Candidate Name');
      warnings.push('Candidate name could not be confidently identified from the resume header.');
    }
    if (!data.contact.email) {
      missingFields.push('Email Address');
    }
    if (data.skills.allSkills.length === 0) {
      missingFields.push('Technical Skills');
      warnings.push('No technical skills section was detected. You can review or correct extracted details before exporting.');
    }
    if (data.education.length === 0) {
      missingFields.push('Education');
      warnings.push('Education section was not clearly detected.');
    }
    if (data.experience.length === 0 && data.projects.length === 0) {
      missingFields.push('Experience or Projects');
      warnings.push('Neither work/internship experience nor projects were clearly segmented.');
    }

    return {
      isComplete: missingFields.length === 0,
      missingFields,
      warnings,
    };
  }

  /**
   * Serializes a validated StructuredResume into clean, ATS-readable plain text
   * containing ONLY resume content (no scores, no AI notes, no comparison highlights).
   */
  toPlainText(resume: StructuredResume): string {
    const parts: string[] = [];

    // Header / Contact
    parts.push(resume.contact.name);
    const contactLine = [
      resume.contact.email,
      resume.contact.phone,
      resume.contact.location,
      resume.contact.linkedin,
      resume.contact.github,
      resume.contact.portfolio,
    ]
      .filter(Boolean)
      .join(' | ');
    if (contactLine) parts.push(contactLine);

    if (resume.summary.text.trim()) {
      parts.push('\nPROFESSIONAL SUMMARY');
      parts.push(resume.summary.text.trim());
    }

    if (resume.skills.categories.length > 0 || resume.skills.rawText.trim()) {
      parts.push('\nTECHNICAL SKILLS');
      if (resume.skills.categories.length > 0) {
        for (const cat of resume.skills.categories) {
          parts.push(`${cat.label}: ${cat.items.join(', ')}`);
        }
      } else {
        parts.push(resume.skills.rawText.trim());
      }
    }

    if (resume.experience.length > 0) {
      parts.push('\nEXPERIENCE');
      for (const exp of resume.experience) {
        parts.push([exp.title, exp.company, exp.dates, exp.location].filter(Boolean).join(' | '));
        for (const b of exp.bullets) {
          parts.push(`- ${b.text}`);
        }
      }
    }

    if (resume.projects.length > 0) {
      parts.push('\nPROJECTS');
      for (const proj of resume.projects) {
        parts.push([proj.name, proj.techStack, proj.dates, proj.url].filter(Boolean).join(' | '));
        for (const b of proj.bullets) {
          parts.push(`- ${b.text}`);
        }
      }
    }

    if (resume.education.length > 0) {
      parts.push('\nEDUCATION');
      for (const edu of resume.education) {
        parts.push([edu.institution, edu.degree, edu.dates, edu.gpaOrPercentage].filter(Boolean).join(' | '));
        if (edu.details) parts.push(edu.details);
      }
    }

    if (resume.certifications.length > 0) {
      parts.push('\nCERTIFICATIONS');
      for (const cert of resume.certifications) {
        parts.push(`- ${cert.text}`);
      }
    }

    if (resume.awards.length > 0) {
      parts.push('\nACHIEVEMENTS & AWARDS');
      for (const award of resume.awards) {
        parts.push(`- ${award.text}`);
      }
    }

    for (const other of resume.otherSections || []) {
      if (other.items.length > 0) {
        parts.push(`\n${other.title.toUpperCase()}`);
        for (const item of other.items) {
          parts.push(`- ${item}`);
        }
      }
    }

    return parts.join('\n');
  }
}
