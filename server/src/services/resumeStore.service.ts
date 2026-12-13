export interface StoredResumeRecord {
  documentId: string;
  rawText: string;
  extractedLinks: string[];
  filename: string;
  fileType: 'pdf' | 'docx' | 'unknown';
  sessionId?: string;
  createdAt: number;
}

const DEFAULT_TTL_MS = 4 * 60 * 60 * 1000; // 4 hours (ephemeral, no unnecessary permanent storage)

/**
 * Ephemeral in-memory store for uploaded resume raw text and extracted links.
 * Avoids permanent disk/DB storage of personal PII while preserving full
 * header/contact lines and hyperlinks that vector chunking may omit.
 */
export class ResumeStoreService {
  private static instance: ResumeStoreService;
  private store = new Map<string, StoredResumeRecord>();

  static getInstance(): ResumeStoreService {
    if (!ResumeStoreService.instance) {
      ResumeStoreService.instance = new ResumeStoreService();
    }
    return ResumeStoreService.instance;
  }

  save(record: Omit<StoredResumeRecord, 'createdAt'>): void {
    this.cleanupExpired();
    this.store.set(record.documentId, {
      ...record,
      createdAt: Date.now(),
    });
  }

  get(documentId: string, sessionId?: string): StoredResumeRecord | null {
    this.cleanupExpired();
    const record = this.store.get(documentId);
    if (!record) return null;

    // Enforce session isolation when session ownership was established
    if (record.sessionId && sessionId && record.sessionId !== sessionId) {
      return null;
    }
    if (record.sessionId && !sessionId) {
      return null;
    }

    return record;
  }

  hasAccess(documentId: string, sessionId?: string): boolean {
    const record = this.store.get(documentId);
    if (!record) return true; // Fallback for pre-existing Qdrant-only docs
    if (record.sessionId && record.sessionId !== sessionId) {
      return false;
    }
    return true;
  }

  delete(documentId: string): void {
    this.store.delete(documentId);
  }

  private cleanupExpired(): void {
    const now = Date.now();
    for (const [id, rec] of this.store.entries()) {
      if (now - rec.createdAt > DEFAULT_TTL_MS) {
        this.store.delete(id);
      }
    }
  }
}
