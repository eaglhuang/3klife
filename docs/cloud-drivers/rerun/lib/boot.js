// 強制打開大地圖（資料檔預設值另記在 RR_DEFAULT）
const W = require(process.cwd() + '/assets/scripts/core/world/CityStartOwners');
process.env.RR_DEFAULT = String(W.worldTableOn());
W.setWorldTableOnForTest(true);
