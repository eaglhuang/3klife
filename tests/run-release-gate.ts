/** 每次出包必跑：下一代整條路（含少主 7 歲→15 歲入學府→結業→出戰）。npm run test:release */
import { TestRunner } from './TestRunner';
import { createNextGenerationE2ESuite } from './NextGenerationE2E.test';

void (async () => {
    const runner = new TestRunner();
    runner.register(createNextGenerationE2ESuite());
    const summary = await runner.runAll();
    process.exit(summary.failed > 0 || summary.passed === 0 ? 1 : 0);
})();
