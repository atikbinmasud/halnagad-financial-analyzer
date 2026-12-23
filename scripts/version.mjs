// Works out the version of the next release and writes it into every file that carries it.
//   node scripts/version.mjs          stamp the next version (used by the release workflow)
//   node scripts/version.mjs 1.4.0    stamp this version
// The version in package.json is used if it is newer than every release; otherwise the last number goes up by one.
import { execFileSync } from 'node:child_process';
import { readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const parse = (s) => { const m = /^v?(\d+)\.(\d+)(?:\.(\d+))?$/.exec(s.trim()); return m && [Number(m[1]), Number(m[2]), Number(m[3] ?? 0)]; };
const cmp = (a, b) => a[0] - b[0] || a[1] - b[1] || a[2] - b[2];

export function nextVersion(wanted, tags) {
  const want = parse(wanted);
  if (!want) throw new Error(`package.json version "${wanted}" must look like 1.2.3`);
  const last = tags.map(parse).filter(Boolean).sort(cmp).pop();
  return (!last || cmp(want, last) > 0 ? want : [last[0], last[1], last[2] + 1]).join('.');
}

function stamp(version) {
  const root = fileURLToPath(new URL('..', import.meta.url));
  const edit = (file, pairs) => {
    let s = readFileSync(root + file, 'utf8');
    for (const [re, to] of pairs) {
      if (!re.test(s)) throw new Error(`${file}: ${re} not found`);
      s = s.replace(re, to);
    }
    writeFileSync(root + file, s);
  };
  edit('package.json', [[/"version": "[^"]+"/, `"version": "${version}"`]]);
  edit('linux/halnagad.py', [[/^VERSION = '[^']+'/m, `VERSION = '${version}'`]]);
  edit('launcher/Halnagad.cs', [
    [/AssemblyVersion\("[^"]+"\)/, `AssemblyVersion("${version}.0")`],
    [/AssemblyFileVersion\("[^"]+"\)/, `AssemblyFileVersion("${version}.0")`],
    [/const string Version = "[^"]+"/, `const string Version = "${version}"`],
  ]);
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const pkg = JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8'));
  const tags = execFileSync('git', ['tag', '--list', 'v*'], { encoding: 'utf8' }).split('\n').filter(Boolean);
  const v = process.argv[2] ? nextVersion(process.argv[2], []) : nextVersion(pkg.version, tags);
  stamp(v);
  console.log(v);
}
