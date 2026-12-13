import { readFileSync } from 'node:fs';
const s = readFileSync(new URL('../exec/site.txt', import.meta.url), 'utf8').trim();
export const SITE = s.startsWith('http') ? s : `https://${s}`;
