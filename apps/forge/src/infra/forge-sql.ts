import { migrationRunner, sql, type UpdateQueryResponse } from '@forge/sql';
import { MIGRATIONS, type SqlRunner } from './sql';

export const forgeSql: SqlRunner = {
  async rows(statement, params = []) {
    const result = await sql
      .prepare<Record<string, unknown>>(statement)
      .bindParams(...params)
      .execute();
    return result.rows;
  },
  async run(statement, params = []) {
    const result = await sql
      .prepare<UpdateQueryResponse>(statement)
      .bindParams(...params)
      .execute();
    return Number((result.rows as Partial<UpdateQueryResponse> | undefined)?.affectedRows ?? 0);
  },
};

let ready: Promise<void> | null = null;

/** Runs pending migrations once per function instance; a failure is retried on the next call. */
export function ensureSchema(): Promise<void> {
  if (!ready) {
    for (const [name, statement] of MIGRATIONS) migrationRunner.enqueue(name, statement);
    ready = migrationRunner.run().then(
      (applied) => {
        if (applied.length > 0) {
          console.log(JSON.stringify({ level: 'info', message: 'migrations applied', applied }));
        }
      },
      (error: unknown) => {
        ready = null;
        throw error;
      },
    );
  }
  return ready;
}
