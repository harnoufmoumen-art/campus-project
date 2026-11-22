#!/usr/bin/env node
/**
 * RTL guard for React Native styles: physical left/right props are forbidden — use
 * marginStart/End, paddingStart/End, start/end, borderStartWidth, borderTopStartRadius…
 * A line ending with `// rtl-ok` is allowed (e.g. textAlign, which RN already flips).
 */
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';

const ROOT = new URL('..', import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1');
const DIRS = ['app', 'src'].map((d) => join(ROOT, d));
const FORBIDDEN = [
  /\b(margin|padding)(Left|Right)\s*:/g,
  /\b(left|right)\s*:\s*[-\d'"`{a-zA-Z]/g,
  /\bborder(Left|Right)(Width|Color|Style)?\s*:/g,
  /\bborder(Top|Bottom)(Left|Right)Radius\s*:/g,
  /textAlign\s*:\s*['"](left|right)['"]/g,
];

const files = [];
for (const d of DIRS)
  (function walk(dir) {
    for (const name of readdirSync(dir)) {
      const p = join(dir, name);
      if (statSync(p).isDirectory()) walk(p);
      else if (/\.tsx?$/.test(name) && !name.endsWith('.test.ts')) files.push(p);
    }
  })(d);

let problems = 0;
for (const file of files) {
  readFileSync(file, 'utf8')
    .split('\n')
    .forEach((line, i) => {
      if (line.includes('rtl-ok') || /^\s*(\/\/|\*)/.test(line)) return;
      for (const re of FORBIDDEN)
        for (const m of line.matchAll(re)) {
          problems++;
          console.error(`${file}:${i + 1}  "${m[0]}" — use a start/end equivalent`);
        }
    });
}
if (problems) {
  console.error(`\n✖ ${problems} RTL problem(s)`);
  process.exit(1);
}
console.log(`✔ RTL style check passed (${files.length} files)`);
