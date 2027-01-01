// Minimal Node typings for the headless test scripts only (the project does not install @types/node).
// Only what the scripts use: node:sqlite DatabaseSync and process.exit / process.env.
declare module 'node:sqlite' {
  type SQLInputValue = null | number | bigint | string | Uint8Array;
  class DatabaseSync {
    constructor(location: string);
    exec(sql: string): void;
    prepare(sql: string): StatementSync;
  }
  interface StatementSync {
    run(...params: SQLInputValue[]): { changes: number | bigint };
    get(...params: SQLInputValue[]): Record<string, unknown> | undefined;
    all(...params: SQLInputValue[]): Record<string, unknown>[];
  }
}
declare const process: {
  exit(code?: number): never;
  env: Record<string, string | undefined>;
};
