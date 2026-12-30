import { TestRunner } from '/tmp/claude-0/s/823060252966/scratchpad/3k/ts/wt/shell/tests/TestRunner';
import * as fs from 'fs';
(async () => {
    const files = fs.readFileSync(process.env.FOCUS_LIST as string, 'utf8').split('\n').filter(Boolean);
    const runner = new TestRunner();
    let loadErr = 0;
    for (const f of files) {
        let mod: any;
        try {
            // eslint-disable-next-line @typescript-eslint/no-require-imports
            mod = require(f);
        } catch (e: any) {
            loadErr++;
            console.log('LOADERR ' + f + ' :: ' + String(e && e.message).split('\n')[0]);
            continue;
        }
        const factories = Object.keys(mod).filter(k => /^create.*Suite$/.test(k) && typeof mod[k] === 'function');
        if (factories.length === 0) { console.log('NOSUITE ' + f); continue; }
        for (const k of factories) runner.register(mod[k]());
    }
    const summary = await runner.runAll();
    console.log('FOCUS_TOTAL', summary.total, 'PASSED', summary.passed, 'FAILED', summary.failed, 'SKIPPED', summary.skipped, 'LOADERR', loadErr);
    process.exit(summary.failed > 0 || loadErr > 0 ? 1 : 0);
})();
