/** 小執行檔：只跑 WorldSaveIsolation suite（照 run-cli.ts 的 TestRunner 用法） */
import { TestRunner } from './TestRunner';
import { createWorldSaveIsolationSuite } from './WorldSaveIsolation.test';

(async () => {
    const runner = new TestRunner();
    runner.register(createWorldSaveIsolationSuite());
    const summary = await runner.runAll();
    process.exit(summary.failed > 0 ? 1 : 0);
})();
