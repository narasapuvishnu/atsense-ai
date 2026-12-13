import {
  ClassifiedKeyword,
  KeywordClassification,
  StructuredResume,
} from '../schemas/tailoredResume.schema';
import { ParsedJobDescription } from './jobAnalyzer.service';
import { RAGResult } from './rag.service';

const SKILL_ALIASES: Record<string, string[]> = {
  javascript: ['js', 'ecmascript', 'es6'],
  typescript: ['ts'],
  'react.js': ['react', 'reactjs'],
  react: ['react.js', 'reactjs'],
  'node.js': ['node', 'nodejs'],
  node: ['node.js', 'nodejs'],
  'express.js': ['express', 'expressjs'],
  express: ['express.js', 'expressjs'],
  'next.js': ['nextjs'],
  'vue.js': ['vue', 'vuejs'],
  postgresql: ['postgres', 'psql'],
  mongodb: ['mongo'],
  sql: ['mysql', 'postgresql', 'sqlite', 'tsql', 'pl/sql', 'structured query language'],
  sdlc: ['software development life cycle', 'software development lifecycle'],
  'software development life cycle': ['sdlc'],
  oop: ['object-oriented programming', 'object oriented programming', 'object-oriented'],
  'object-oriented programming': ['oop'],
  dsa: ['data structures and algorithms', 'data structures & algorithms'],
  'data structures': ['dsa', 'data structures and algorithms'],
  algorithms: ['dsa', 'data structures and algorithms'],
  'rest api': ['restful', 'rest apis', 'restful apis', 'rest'],
  'rest apis': ['restful', 'rest api', 'restful apis', 'rest'],
  restful: ['rest api', 'rest apis', 'restful apis'],
  'ci/cd': ['continuous integration', 'continuous deployment', 'continuous delivery'],
  'machine learning': ['ml'],
  ml: ['machine learning'],
  nlp: ['natural language processing'],
  'full stack': ['fullstack', 'full-stack'],
  mern: ['mongodb, express, react, node'],
};

/**
 * Semantic concept verifiers: semantic similarity alone is NEVER treated as proof.
 * A semantic match from Qdrant is only marked verified=true when explicit lexical
 * evidence in the resume confirms the concept.
 */
const VERIFIED_SEMANTIC_PROOFS: Record<string, RegExp> = {
  'rest api': /\b(rest|restful|api\s*endpoints?|http\s*(?:get|post|put|delete)|express|routes?)\b/i,
  'rest apis': /\b(rest|restful|api\s*endpoints?|http\s*(?:get|post|put|delete)|express|routes?)\b/i,
  restful: /\b(rest|restful|api\s*endpoints?|http\s*(?:get|post|put|delete))\b/i,
  api: /\b(api|apis|endpoints?|rest|graphql|backend\s+services?)\b/i,
  'full stack': /\b(react|frontend|front-end).{0,120}(node|express|backend|back-end|mongodb|sql)/is,
  microservices: /\bmicroservices?\b/i,
  'problem solving': /\b(problem[- ]solving|debugg|troubleshoot|algorithm|optimi[sz]ed)\b/i,
  collaboration: /\b(collaborat|cross-functional|team\s+members?|worked\s+with\s+\w+)\b/i,
  teamwork: /\b(collaborat|team|paired|group\s+project)\b/i,
  communication: /\b(present|document|communicat|stakeholder)\b/i,
  analytical: /\b(analy[sz]|metrics|evaluate|diagnos)\b/i,
  'data structures': /\b(data\s+structures|dsa|trees?|graphs?|linked\s+lists?|hash\s*maps?)\b/i,
  algorithms: /\b(algorithms?|dsa|sorting|searching|dynamic\s+programming|complexity)\b/i,
  oop: /\b(oop|object[- ]oriented|classes|inheritance|polymorphism|encapsulation)\b/i,
  sdlc: /\b(sdlc|software\s+development\s+life\s*cycle|requirements?.{0,40}design.{0,40}develop)/i,
  'unit testing': /\b(unit\s+tests?|jest|mocha|junit|pytest|vitest|test\s+cases?)\b/i,
  testing: /\b(unit\s+tests?|integration\s+tests?|e2e|jest|cypress|playwright|junit|pytest|qa)\b/i,
  agile: /\b(agile|scrum|sprint|kanban|stand-?ups?)\b/i,
  scrum: /\b(scrum|sprint|agile)\b/i,
  'code review': /\b(code\s+reviews?|pull\s+requests?|pr\s+reviews?|peer\s+reviews?)\b/i,
  deployment: /\b(deploy|deployed|deployment|ci\/cd|docker|kubernetes|aws|vercel|heroku|production)\b/i,
  'ci/cd': /\b(ci\/cd|github\s+actions|jenkins|gitlab\s+ci|pipeline)\b/i,
  mobile: /\b(android|ios|react\s+native|flutter|swift|kotlin|mobile\s+app)\b/i,
  android: /\b(android|kotlin|jetpack)\b/i,
  ios: /\b(ios|swift|xcode)\b/i,
  python: /\bpython\b/i,
  '.net': /(?<![A-Za-z0-9_])\.net(?![A-Za-z0-9_])|\basp\.net\b|\bc#\b/i,
  java: /\bjava\b(?!script)/i,
  javascript: /\bjavascript\b|\bjs\b/i,
};

const AMBIGUOUS_STANDALONE_TERMS = new Set([
  'ai',
  'ml',
  'r',
  'c',
  'go',
  'vector',
  'embedding',
  'leadership',
  'mentoring',
  'design',
  'architecture',
]);

export class KeywordMatcherService {
  classifyKeywords(
    parsedJd: ParsedJobDescription,
    structuredResume: StructuredResume,
    ragResult?: RAGResult
  ): KeywordClassification {
    const directlySupported: ClassifiedKeyword[] = [];
    const semanticallySupported: ClassifiedKeyword[] = [];
    const unsupported: ClassifiedKeyword[] = [];
    const ambiguous: ClassifiedKeyword[] = [];

    const evidenceEntries = Object.values(structuredResume.evidenceRegistry || {});
    const fullResumeCorpus = this.buildSearchCorpus(structuredResume);

    // Build candidate keyword list from JD keywords + extracted skills
    const candidateMap = new Map<string, string>();
    for (const kw of [...parsedJd.keywords, ...parsedJd.requiredSkills, ...parsedJd.preferredSkills]) {
      const trimmed = kw.trim();
      if (!trimmed || trimmed.length > 45) continue;
      const lower = trimmed.toLowerCase();
      if (!candidateMap.has(lower)) {
        candidateMap.set(lower, trimmed);
      }
    }

    for (const [lowerKw, displayKw] of candidateMap.entries()) {
      // 1. Check direct support in the complete structured resume & evidence registry
      const directMatches = this.findDirectEvidenceIds(lowerKw, structuredResume, evidenceEntries, fullResumeCorpus);
      if (directMatches.length > 0) {
        directlySupported.push({
          keyword: displayKw,
          category: 'directly_supported',
          verified: true,
          evidenceIds: directMatches,
          reason: `Explicitly supported in resume evidence (${directMatches.slice(0, 3).join(', ')}).`,
        });
        continue;
      }

      // 2. Check ambiguous standalone terms before semantic fallback
      if (AMBIGUOUS_STANDALONE_TERMS.has(lowerKw)) {
        ambiguous.push({
          keyword: displayKw,
          category: 'ambiguous',
          verified: false,
          evidenceIds: [],
          reason: `"${displayKw}" is ambiguous without explicit context in the resume.`,
        });
        continue;
      }

      // 3. Check RAG semantic similarity + deterministic proof requirement
      const ragMatch = this.findBestRagMatch(lowerKw, ragResult);
      const proofRegex = VERIFIED_SEMANTIC_PROOFS[lowerKw];

      if (proofRegex) {
        const matchingEvIds = evidenceEntries
          .filter(ev => proofRegex.test(ev.text))
          .map(ev => ev.id);

        if (matchingEvIds.length > 0) {
          semanticallySupported.push({
            keyword: displayKw,
            category: 'semantically_supported',
            verified: true,
            evidenceIds: matchingEvIds,
            similarity: ragMatch?.similarity,
            reason: `Verified via resume evidence (${matchingEvIds.slice(0, 3).join(', ')}) matching concept "${displayKw}".`,
          });
          continue;
        }
      }

      // If Qdrant had high similarity but NO deterministic verification passed -> ambiguous / unverified
      if (ragMatch && ragMatch.similarity >= 0.45) {
        ambiguous.push({
          keyword: displayKw,
          category: 'ambiguous',
          verified: false,
          evidenceIds: [],
          similarity: ragMatch.similarity,
          reason: `High semantic similarity (${ragMatch.similarity.toFixed(2)}) alone is insufficient without explicit resume proof.`,
        });
        continue;
      }

      // 4. Otherwise unsupported
      unsupported.push({
        keyword: displayKw,
        category: 'unsupported',
        verified: false,
        evidenceIds: [],
        reason: `No supporting evidence for "${displayKw}" found in the original resume.`,
      });
    }

    const allowedKeywords = [
      ...directlySupported.map(k => k.keyword),
      ...semanticallySupported.filter(k => k.verified).map(k => k.keyword),
    ];

    const forbiddenKeywords = [
      ...unsupported.map(k => k.keyword),
      ...ambiguous.map(k => k.keyword),
    ];

    return {
      directlySupported,
      semanticallySupported,
      unsupported,
      ambiguous,
      allowedKeywords,
      forbiddenKeywords,
    };
  }

  extractCompanyNameFromJD(jdText: string): string {
    const patterns = [
      /(?:about|join|welcome to|at)\s+([A-Z][A-Za-z0-9&.\- ]{1,35}?)(?:\s+(?:is|we|as|team|career|job|role)|[.,\n])/m,
      /company\s*[:\-]\s*([A-Z][A-Za-z0-9&.\- ]{1,35})/im,
      /^([A-Z][A-Za-z0-9&.\- ]{2,30})\s+(?:is hiring|is looking for|careers)/im,
    ];
    for (const p of patterns) {
      const m = jdText.match(p);
      if (m && m[1]) {
        const cleaned = m[1].trim();
        if (!/^(the|our|this|a|an|job|role|position|software|engineer)$/i.test(cleaned)) {
          return cleaned;
        }
      }
    }
    return 'TargetCompany';
  }

  private buildSearchCorpus(resume: StructuredResume): string {
    const parts: string[] = [
      resume.summary.text,
      resume.skills.rawText,
      ...resume.skills.allSkills,
      ...resume.experience.flatMap(e => [e.title, e.company, ...e.bullets.map(b => b.text)]),
      ...resume.projects.flatMap(p => [p.name, p.techStack || '', ...p.bullets.map(b => b.text)]),
      ...resume.education.flatMap(e => [e.degree, e.details || '']),
      ...resume.certifications.map(c => c.text),
      ...resume.awards.map(a => a.text),
      ...(resume.otherSections || []).flatMap(o => [o.title, ...o.items]),
    ];
    return parts.join('\n');
  }

  private findDirectEvidenceIds(
    lowerKw: string,
    resume: StructuredResume,
    evidenceEntries: Array<{ id: string; text: string }>,
    fullCorpus: string
  ): string[] {
    const variants = [lowerKw, ...(SKILL_ALIASES[lowerKw] || [])];
    const matchedIds = new Set<string>();

    const matchesVariant = (text: string): boolean => {
      for (const variant of variants) {
        if (this.hasExactSkillToken(text, variant)) {
          return true;
        }
      }
      return false;
    };

    for (const entry of evidenceEntries) {
      if (matchesVariant(entry.text)) {
        matchedIds.add(entry.id);
      }
    }

    // Also check skills list & project techStack even if evidenceIds didn't cover every item
    if (matchedIds.size === 0) {
      if (resume.skills.allSkills.some(s => matchesVariant(s)) || matchesVariant(resume.skills.rawText)) {
        matchedIds.add('ev_skill_1');
      } else if (matchesVariant(fullCorpus)) {
        matchedIds.add('ev_resume_text');
      }
    }

    return Array.from(matchedIds);
  }

  private hasExactSkillToken(text: string, skillLower: string): boolean {
    if (!skillLower) return false;
    // Prevent "java" matching "javascript"
    if (skillLower === 'java') {
      return /\bjava\b(?!script)/i.test(text);
    }
    if (skillLower === 'c') {
      return /(?<![A-Za-z0-9_+#])c(?![A-Za-z0-9_+#])/i.test(text);
    }
    const escaped = skillLower.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    return new RegExp(`(?<![A-Za-z0-9_])${escaped}(?![A-Za-z0-9_])`, 'i').test(text);
  }

  private findBestRagMatch(
    lowerKw: string,
    ragResult?: RAGResult
  ): { similarity: number; text: string } | null {
    if (!ragResult) return null;
    let best: { similarity: number; text: string } | null = null;

    for (const ev of ragResult.evidence) {
      if (ev.requirement.toLowerCase().includes(lowerKw)) {
        for (const chunk of ev.retrievedChunks) {
          if (!best || chunk.similarity > best.similarity) {
            best = { similarity: chunk.similarity, text: chunk.text };
          }
        }
      }
    }
    return best;
  }
}
