/** 重現檔執行器：跑指定檔匯出的 create*Suite()，列出失敗案例。用法見同夾 README.md */
declare const require: any;
declare const process: any;
(async () => {
    const path = require('path');
    let failed = 0;
    for (const file of process.argv.slice(2)) {
        const mod = require(path.resolve(file));
        for (const key of Object.keys(mod)) {
            if (!/^create.*Suite$/.test(key)) continue;
            for (const r of await mod[key]().run()) {
                if (r.passed) continue;
                failed++;
                process.stdout.write(`X ${path.basename(file)} :: ${r.caseName}\n    ${r.error}\n`);
            }
        }
    }
    process.stdout.write(`失敗 ${failed} 案\n`);
    process.exit(0);
})();
