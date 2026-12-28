// 測試假件把第一年改造開關壓成關；隨包設定是開。走查要照隨包設定，在假件之後再蓋回去。
const Module = require('module');
const load = Module._load;
Module._load = function (request, parent, isMain) {
  const out = load.call(this, request, parent, isMain);
  return /first-year-flow\.json$/.test(request) ? { ...(out.default ?? out), firstYearRework: true } : out;
};
