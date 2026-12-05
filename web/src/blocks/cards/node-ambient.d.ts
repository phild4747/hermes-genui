// The real-Chrome test (Cards.chrome.test.ts) runs under Node; the project has no @types/node, so declare just what it uses.
declare module "node:child_process" { export const spawn: (...a: any[]) => any; }
declare module "node:fs" { export const existsSync: (...a: any[]) => boolean; export const mkdirSync: (...a: any[]) => any; export const mkdtempSync: (...a: any[]) => string; export const rmSync: (...a: any[]) => void; export const writeFileSync: (...a: any[]) => void; }
declare module "node:path" { export const dirname: (p: string) => string; export const join: (...p: string[]) => string; }
declare module "node:url" { export const fileURLToPath: (u: string) => string; }
declare const process: { env: Record<string, string | undefined> };

declare module "node:os" { export const tmpdir: () => string; }
