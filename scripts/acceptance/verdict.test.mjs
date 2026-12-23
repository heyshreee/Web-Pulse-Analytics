import test from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';

const moduleUrl = new URL('./verdict.mjs', import.meta.url);
for (const [name, mutation] of Object.entries({
  clean: '',
  activeOnly: 's.includeBeta=false;s.steps=s.steps.filter(step=>step.name!=="beta")',
  missingBeta: 's.includeBeta=true;s.steps=s.steps.filter(step=>step.name!=="beta")',
  mandatory: 's.steps[0].ok=false',
  server: 's.networkFailures.push({status:500})',
  unexpectedClientError: 's.networkFailures.push({status:429})',
  offline: 's.networkFailures.push({error:"connection refused"})',
  redirect: 'checkRoute("/login","/dashboard",true,true)',
  absent: 'checkRoute("/dashboard","/dashboard",false,true)',
  overflow: 's.overflows.push({scrollWidth:400,innerWidth:360})',
  skipped: 's.steps.pop()',
  skippedNano: 's.edition="cloud"',
  skippedProvider: 's.hosted=true',
  skippedAudit: 's.audit=true',
  failedAudit: 's.audit=true;s.steps.push({name:"accessibility",ok:false})',
  console: 's.consoleErrors.push("unexpected")',
  uncaught: 's.pageErrors.push("unexpected")',
  production: 's.blockedProductionAttempts.push("external")',
})) {
  test(name, () => {
    const result = spawnSync(
      process.execPath,
      [
        '--input-type=module',
        '-e',
        `
      import {required,finish,checkRoute} from '${moduleUrl}';
      const s={steps:[...required,'beta'].map(name=>({name,ok:true})),networkFailures:[],
        consoleErrors:[],pageErrors:[],overflows:[],blockedProductionAttempts:[]};
      try { ${mutation} } catch(e) { s.failure=e.name; }
      console.log(JSON.stringify(finish(s)));
    `,
      ],
      { encoding: 'utf8' },
    );
    assert.equal(result.status, ['clean', 'activeOnly'].includes(name) ? 0 : 1, result.stderr);
    assert.equal(JSON.parse(result.stdout).passed, ['clean', 'activeOnly'].includes(name));
  });
}
