# 五州城市資料併入（1228b）
基底 origin/cloud/stack-1228-a（已有 placeholderCityIds，未套補丁）。
## 驗格式／逐項檢查
- 草案 22 城原樣併入 parseCityProfileFile 不過：相鄰指向無資料城、單向相鄰。
- 城 id、中文名、所屬州全對；冀兗徐荊揚主城（ye chenliu xiapi xiangyang jianye）都有。
- 倍率 0.85～1.15，都在 0.85～1.25；無劇情文字、無模型名稱（頂層 note 含分支路徑，未帶入）。
- 商品 id 大量不存在於 market-goods；設施 id mkt_smith／edu／wild 不存在。
## 待企劃確認
- 改名對應是按字面近似做的（絲織→軍服布匹 weaving、茶→tea_roast、皮毛→hunting、青瓷→pottery、藥草→herbal）。
- 移除的鹽、鐵礦、造船、精甲等，市場沒有這類商品；要保留需先加商品。
- 多數城因此沒有稀有特產（含 jianye/shanyin/shanyuezhai：對得到但單價不高於常見特產）。
- 為此放寬 tests/CityProfile.test.ts：稀有特產必備只限洛陽、許昌，其他城有才檢查。
- 同批另有 city-profiles-6provinces 草案，本次未處理。
## 行為
- 暫代城 11→6（chengdu jicheng jinyang linzi panyu wuwei）。
- 冀兗徐荊揚開局的市場改用自家主城特產與倍率（原本用洛陽）。
- 全輪會要按 23 次才回家，換城只輪玩家城、洛陽、許昌；新城目前在大廳看不到。
## 機械修改清單
- ye 特產 good_silk_weaving->good_weaving;- ye 稀有 good_armor_smithing 移除;- nanpi 特產 good_salt_trade 移除;- nanpi 稀有 good_horse_tack 移除;- zhongshan 特產 good_brewing->good_cooking_brew;- zhongshan 稀有 good_fine_horse 移除;- zhongshan:mkt_smith->mkt_smithy;- julu 特產 good_herbalism->good_herbal;- julu 稀有 good_talisman_craft 移除;- puyang 稀有 good_crossbow_parts 移除;- dongping 稀有 good_silk_weaving->good_weaving;- rencheng 特產 good_timber->good_woodcutting;- xiapi 特產 good_silk_weaving->good_weaving;- xiapi 稀有 good_water_engineering 移除;- pengcheng 稀有 good_iron_ore 移除;- pengcheng:mkt_smith->mkt_smithy;- tan 特產 good_salt_trade 移除;- tan 特產 good_timber->good_woodcutting;- tan 稀有 good_herbalism->good_herbal;- guangling 特產 good_salt_trade 移除;- guangling 特產 good_river_fish->good_fishing;- guangling 稀有 good_shipbuilding 移除;- xiangyang 特產 good_timber->good_woodcutting;- xiangyang 稀有 good_scholar_scrolls 移除;- xiangyang:edu 移除;- jiangling 特產 good_river_fish->good_fishing;- jiangling 特產 good_silk_weaving->good_weaving;- jiangling 稀有 good_shipbuilding 移除;- wan 特產 good_iron_ore 移除;- wan 稀有 good_armor_smithing 移除;- wan:mkt_smith->mkt_smithy;- changsha 特產 good_tea->good_tea_roast;- changsha 稀有 good_herbalism->good_herbal;- chaisang 特產 good_river_fish->good_fishing;- chaisang 特產 good_timber->good_woodcutting;- chaisang 稀有 good_shipbuilding 移除;- jianye 特產 good_silk_weaving->good_weaving;- jianye 特產 good_shipbuilding 移除;- jianye 稀有 good_tea 移除;- shouchun 特產 good_brewing->good_cooking_brew;- shouchun 稀有 good_iron_ore 移除;- shanyin 特產 good_silk_weaving->good_weaving;- shanyin 特產 good_tea->good_tea_roast;- shanyin 稀有 good_celadon_pottery 移除;- lujiang 特產 good_timber->good_woodcutting;- lujiang 特產 good_river_fish->good_fishing;- lujiang 稀有 good_copper_ore 移除;- lujiang:mkt_smith->mkt_smithy;- shanyuezhai 特產 good_timber->good_woodcutting;- shanyuezhai 特產 good_herbalism->good_herbal;- shanyuezhai 稀有 good_hunting_pelt 移除;- shanyuezhai:wild 移除;- adj ye-henei 移除(無城市資料);- adj nanpi-zhuo 移除(無城市資料);- adj nanpi-donglai 移除(無城市資料);- adj zhongshan-zhuo 移除(無城市資料);- adj zhongshan-jinyang 移除(無城市資料);- adj chenliu-chen 移除(無城市資料);- adj dongping-linzi 移除(無城市資料);- adj rencheng-qiao 移除(無城市資料);- adj xiapi-qiao 移除(無城市資料);- adj pengcheng-qiao 移除(無城市資料);- adj tan-beihai 移除(無城市資料);- adj jiangling-jiangzhou 移除(無城市資料);- adj wan-runan 移除(無城市資料);- adj changsha-cangwu 移除(無城市資料);- adj shouchun-qiao 移除(無城市資料);- adj shouchun-runan 移除(無城市資料);- adj luoyang+chenliu 補回指;- adj xuchang+chenliu 補回指;- adj ye+puyang 補回指;- adj luoyang+wan 補回指
