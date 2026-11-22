#!/usr/bin/env node
/**
 * RTL guard: fails if physical-direction Tailwind utilities appear in src/.
 * Use logical ones instead: ms-/me-, ps-/pe-, start-/end-, text-start/text-end,
 * border-s/border-e, rounded-s/rounded-e. Classes behind an explicit `ltr:` or
 * `rtl:` variant are allowed (they are intentionally direction-specific).
 */
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';

const ROOT = new URL('../src', import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1');
const FORBIDDEN = [
  /(?<![\w:-])-?m[lr]-[\w./[\]]+/g,
  /(?<![\w:-])p[lr]-[\w./[\]]+/g,
  /(?<![\w:-])-?(?:left|right)-[\w./[\]]+/g,
  /(?<![\w:-])text-(?:left|right)\b/g,
  /(?<![\w:-])border-[lr](?:-[\w./[\]]+)?\b/g,
  /(?<![\w:-])rounded-(?:[lr]|tl|tr|bl|br)(?:-[\w./[\]]+)?\b/g,
  /(?<![\w:-])space-x-[\w./[\]]+/g,
  /(?<![\w:-])float-(?:left|right)\b/g,
];

const files = [];
(function walk(dir) {
  for (const name of readdirSync(dir)) {
    const p = join(dir, name);
    if (statSync(p).isDirectory()) walk(p);
    else if (/\.(tsx?|css)$/.test(name)) files.push(p);
  }
})(ROOT);

let problems = 0;
for (const file of files) {
  const lines = readFileSync(file, 'utf8').split('\n');
  lines.forEach((line, i) => {
    // Only inspect string/template literal content (class names live there).
    const strings = line.match(/(['"`])(?:\\.|(?!\1).)*\1/g) ?? [];
    for (const s of strings) {
      for (const re of FORBIDDEN) {
        for (const m of s.matchAll(re)) {
          problems++;
          console.error(`${file}:${i + 1}  physical utility "${m[0]}" — use a logical equivalent`);
        }
      }
    }
  });
}
if (problems) {
  console.error(`\n✖ ${problems} RTL problem(s)`);
  process.exit(1);
}
console.log(`✔ RTL check passed (${files.length} files)`);
