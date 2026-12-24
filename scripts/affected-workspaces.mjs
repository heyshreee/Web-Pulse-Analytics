import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';

// Advisory only. Changes outside a workspace may affect the entire monorepo.
export function affectedWorkspaces(packages, paths) {
  const workspaces = Object.entries(packages).filter(([dir]) => /^(packages|shared)\/[^/]+$/.test(dir));
  const affected = new Set();
  for (const path of paths) {
    const match = workspaces.find(([dir]) => path.startsWith(dir + '/'));
    if (!match) return workspaces.map(([dir]) => dir).sort();
    affected.add(match[1].name);
  }
  // Include transitive consumers regardless of manifest order.
  for (const name of affected) {
    for (const [, pkg] of workspaces) {
      if ([pkg.dependencies, pkg.devDependencies, pkg.peerDependencies, pkg.optionalDependencies]
        .some(deps => deps && Object.hasOwn(deps, name))) affected.add(pkg.name);
    }
  }
  return workspaces.filter(([, pkg]) => affected.has(pkg.name)).map(([dir]) => dir).sort();
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const { packages } = JSON.parse(readFileSync('package-lock.json', 'utf8'));
  const base = process.argv[2];
  // Multi-commit pushes can start outside the shallow checkout.
  let paths;
  try {
    if (!/^[a-f0-9]{40}$/.test(base)) throw new Error('Missing base commit');
    paths = execFileSync('git', ['diff', '--no-renames', '--name-only', '-z', base, 'HEAD'], {
      encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'],
    }).split('\0').filter(Boolean);
  } catch {
    console.log('Comparison unavailable. Treating all workspaces as affected.');
    paths = ['.'];
  }
  const affected = affectedWorkspaces(packages, paths);
  console.log('### Potentially affected workspaces');
  console.log(affected.map(dir => '- ' + dir).join('\n') || 'No file changes.');
  console.log('\nAll CI checks remain enabled.');
}
