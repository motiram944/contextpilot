import type { DatabaseManager } from "../storage/database.js";

export interface AggregateFeedbackMetrics {
  totalEvents: number;
  averagePrecision: number;
  averageRecall: number;
  hitRate: number;
}

export class FeedbackEvaluator {
  private db: DatabaseManager;

  constructor(db: DatabaseManager) {
    this.db = db;
  }

  public getAggregateMetrics(): AggregateFeedbackMetrics {
    const rawDb = this.db.getRawDb();
    if (!rawDb) {
      return { totalEvents: 0, averagePrecision: 0, averageRecall: 0, hitRate: 0 };
    }

    try {
      const rows = rawDb.prepare("SELECT * FROM feedback_events ORDER BY created_at DESC LIMIT 100").all() as Array<{
        id: number;
        prompt: string;
        predicted_files: string;
        actual_files: string;
      }>;

      if (rows.length === 0) {
        return { totalEvents: 0, averagePrecision: 0, averageRecall: 0, hitRate: 0 };
      }

      let totalPrecision = 0;
      let totalRecall = 0;
      let hitCount = 0;
      let validEvents = 0;

      for (const row of rows) {
        const predicted: string[] = JSON.parse(row.predicted_files || "[]");
        const actual: string[] = JSON.parse(row.actual_files || "[]");

        if (actual.length === 0) continue;

        validEvents++;
        const intersection = predicted.filter((p) => actual.includes(p));

        const precision = predicted.length > 0 ? intersection.length / predicted.length : 0;
        const recall = actual.length > 0 ? intersection.length / actual.length : 0;

        totalPrecision += precision;
        totalRecall += recall;
        if (intersection.length > 0) hitCount++;
      }

      return {
        totalEvents: rows.length,
        averagePrecision: validEvents > 0 ? Number((totalPrecision / validEvents).toFixed(3)) : 0,
        averageRecall: validEvents > 0 ? Number((totalRecall / validEvents).toFixed(3)) : 0,
        hitRate: validEvents > 0 ? Number((hitCount / validEvents).toFixed(3)) : 0,
      };
    } catch {
      return { totalEvents: 0, averagePrecision: 0, averageRecall: 0, hitRate: 0 };
    }
  }
}
