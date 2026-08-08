import type { DatabaseManager } from "../storage/database.js";

export interface FeedbackEvent {
  prompt: string;
  predictedFiles: string[];
  actualFiles: string[];
  timestamp: number;
}

export class FeedbackCollector {
  private db: DatabaseManager;

  constructor(db: DatabaseManager) {
    this.db = db;
  }

  public recordPrediction(prompt: string, predictedFiles: string[]): number {
    const rawDb = this.db.getRawDb();
    if (!rawDb) return 0;

    try {
      const stmt = rawDb.prepare(`
        INSERT INTO feedback_events (prompt, predicted_files, actual_files, created_at)
        VALUES (?, ?, ?, ?)
      `);
      const result = stmt.run(prompt, JSON.stringify(predictedFiles), JSON.stringify([]), Date.now());
      return Number(result.lastInsertRowid);
    } catch {
      return 0; // Fail open
    }
  }

  public recordActualAccess(eventId: number, actualFiles: string[]): void {
    const rawDb = this.db.getRawDb();
    if (!rawDb || eventId <= 0) return;

    try {
      const stmt = rawDb.prepare(`
        UPDATE feedback_events
        SET actual_files = ?
        WHERE id = ?
      `);
      stmt.run(JSON.stringify(actualFiles), eventId);
    } catch {
      // Fail open
    }
  }
}
