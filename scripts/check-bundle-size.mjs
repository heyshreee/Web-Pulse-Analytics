import { readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';

const app = process.argv[2];
if (!['marketing', 'web-v1', 'web-v2'].includes(app)) throw Error('Expected a frontend workspace');
const dir = join('packages', app, 'dist', 'assets');
const files = readdirSync(dir).filter(file => file.endsWith('.js'));
if (!files.length) throw Error('No production JavaScript found');
for (const file of files) {
  const bytes = statSync(join(dir, file)).size;
  let budget = 500000;
  if (file.startsWith('three.module-')) budget = 540000;
  if (file.startsWith('ProjectDetail-')) budget = 180000;
  if (file.startsWith('IntegrationTab-') || file.startsWith('CodeBlock-')) budget = 110000;
  if (bytes > budget) throw Error(file + ' uses ' + bytes + ' bytes, budget is ' + budget);
}
console.log(app, files.length, 'chunks within budget');
