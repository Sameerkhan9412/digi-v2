// Emits dist/tokens.json from the compiled tokens, for Android (Compose) and site templates.
import { writeFileSync } from 'node:fs';
import { tokens } from '../dist/tokens.js';

const out = new URL('../dist/tokens.json', import.meta.url);
writeFileSync(out, `${JSON.stringify(tokens, null, 2)}\n`);
process.stdout.write('wrote dist/tokens.json\n');
