import { initializeDatabase, SQLiteExecutor } from '@/db/schema';

interface NodeSqliteStatement {
  get(...params: unknown[]): unknown;
  all(...params: unknown[]): unknown[];
  run(...params: unknown[]): { changes: number | bigint; lastInsertRowid: number | bigint };
}

interface NodeSqliteDatabase {
  exec(sql: string): void;
  prepare(sql: string): NodeSqliteStatement;
  close(): void;
}

/**
 * Wraps Node 24's built-in node:sqlite DatabaseSync into the expo-sqlite
 * async interface so tests execute real SQLite DDL, constraints, and transactions.
 */
export class NodeSQLiteAdapter implements SQLiteExecutor {
  private readonly db: NodeSqliteDatabase;

  constructor(filename = ':memory:') {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const { DatabaseSync } = require('node:sqlite') as {
      DatabaseSync: new (path: string) => NodeSqliteDatabase;
    };
    this.db = new DatabaseSync(filename);
  }

  async execAsync(source: string): Promise<void> {
    this.db.exec(source);
  }

  async getFirstAsync<T>(source: string, ...params: unknown[]): Promise<T | null> {
    const stmt = this.db.prepare(source);
    const row = stmt.get(...params) as T | undefined;
    return row ?? null;
  }

  async getAllAsync<T>(source: string, ...params: unknown[]): Promise<T[]> {
    const stmt = this.db.prepare(source);
    return stmt.all(...params) as T[];
  }

  async runAsync(
    source: string,
    ...params: unknown[]
  ): Promise<{ changes: number; lastInsertRowId: number }> {
    const stmt = this.db.prepare(source);
    const res = stmt.run(...params);
    return {
      changes: Number(res.changes),
      lastInsertRowId: Number(res.lastInsertRowid),
    };
  }

  async withTransactionAsync(task: () => Promise<void>): Promise<void> {
    this.db.exec('BEGIN IMMEDIATE');
    try {
      await task();
      this.db.exec('COMMIT');
    } catch (err) {
      this.db.exec('ROLLBACK');
      throw err;
    }
  }

  close(): void {
    this.db.close();
  }
}

export async function createTestDatabase(): Promise<NodeSQLiteAdapter> {
  const adapter = new NodeSQLiteAdapter(':memory:');
  await initializeDatabase(adapter);
  return adapter;
}
