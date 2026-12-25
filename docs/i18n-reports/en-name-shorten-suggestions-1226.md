# 英文武將名縮寫建議（2026-12-26）

來源清單：[en-name-overwidth-1225.md](en-name-overwidth-1225.md)。本檔只是建議，`en.json` 未修改。
注意：來源清單載明「譯名不改」，若要套用下表縮寫，需先確認放寬該決定。

## 縮寫規則（依序套用，取第一個放得下的寫法）

- R2 稱謂與親屬詞縮寫：Empress → `Emp.`、Princess → `Pss.`、Consort → `Cons.`、Mother → `Mom`、Chieftess → `Chief`、省略所有格或括號。
- R3 去掉姓與名（或 Lady 與姓）之間的空格，保留大寫分界：`Zhang Bao` → `ZhangBao`。
- R4 姓縮為拼音聲母首字母加句點（Zh 開頭的姓用 `Zh.`），不加空格，名保持完整：`Zhang Jiao` → `Zh.Jiao`。
- 特例：同名人物需保留區別字樣時（張寶、張嶷；張翼依 R3 保留字），另行處理並在備註說明。

寬度算法：ASCII 字元 0.5、其他 1。

## 統計

- 共 55 筆，全部都有放得下的寫法。
- 其中 29 筆原本只超出 0.5；若畫面能加寬 0.5，這些可保留原譯名（含空格）。
- 7 筆雖放得下但辨識度差，建議改為加寬（見備註）。

## 建議表

| 鍵 | 繁中 | 現行英文 | maxWidth | 建議短名 | 寬度 | 備註 |
|---|---|---|---|---|---|---|
| `life.find.name.zhangbaoenemy` | 張寶 | Zhang Bao (Yellow Turban) | 4 | Zh.BaoYT | 4 | 特例：YT = Yellow Turban 黃巾，用以區別張苞 ZhangBao。辨識度偏低，建議優先加寬至 6.5（ZhangBao (YT)） |
| `life.find.name.hefurenmei` | 張讓子婦 | Zhang Rang's Daughter-in-law | 6 | Zh.Rang DIL | 5.5 | R2+R4：省略 's；DIL = daughter-in-law，玩家未必看得懂；建議改為加寬至 14（保留原文） |
| `life.find.name.zhangyi` | 張嶷 | Zhang Yi (Boqi) | 4 | Yi(Boqi) | 4 | 特例：捨姓、保留字 Boqi 以區別張翼；建議優先加寬至 6（ZhangYi Boqi） |
| `life.find.name.houzhanghuanghou` | 後張皇后 | Later Empress Zhang | 6 | Emp.Zhang II | 6 | R2：II 表示第二位張皇后（後張皇后），與敬哀張皇后區別 |
| `life.find.name.angmuliushi` | 昂母劉氏 | Cao Ang's Mother | 6 | CaoAng's Mom | 6 | R2+R3：Mother 縮為 Mom |
| `life.find.name.xianbeigongzhu` | 鮮卑公主 | Xianbei Princess | 6 | Xianbei Pss. | 6 | R2 |
| `life.find.name.zhangliangenemy` | 張梁 | Zhang Liang | 4 | Zh.Liang | 4 | R4：仍可能被讀成諸葛亮 Zhuge Liang；建議改為加寬至 5（ZhangLiang） |
| `life.find.name.zhangchangpu` | 張昌蒲 | Zhang Changpu | 5 | Zh.Changpu | 5 | R4：姓 Zhang 縮為 Zh. |
| `life.find.name.xuyunqi` | 許允妻 | Xu Yun's Wife | 5 | XuYun Wife | 5 | R2+R3：省略所有格 's |
| `life.find.name.wangshuang` | 王雙 | Wang Shuang | 4 | W.Shuang | 4 | R4：姓 Wang 縮為 W. |
| `life.find.name.zhangyishu` | 張翼（蜀） | Zhang Yi (Bogong) | 7 | ZhangYi Bogong | 7 | R3：保留字 Bogong（去括號），與張嶷區別 |
| `life.find.name.wuhuangongzhu` | 烏桓公主 | Wuhuan Princess | 6 | Wuhuan Pss. | 5.5 | R2 |
| `life.find.name.shanyuenvshou` | 山越女首領 | Shanyue Chieftess | 7 | Shanyue Chief | 6.5 | R2：Chieftess 縮為 Chief，英文不再表明女性 |
| `life.find.name.huangquan` | 黃權 | Huang Quan | 4 | H.Quan | 3 | R4：姓 Huang 縮為 H. |
| `life.find.name.chengbing` | 程秉 | Cheng Bing | 4 | C.Bing | 3 | R4：姓 Cheng 縮為 C. |
| `life.find.name.zhangjue` | 張角 | Zhang Jiao | 4 | Zh.Jiao | 3.5 | R4：姓 Zhang 縮為 Zh. |
| `life.find.name.zhangxian` | 張羨 | Zhang Xian | 4 | Zh.Xian | 3.5 | R4：姓 Zhang 縮為 Zh. |
| `life.find.name.yuanshang` | 袁尚 | Yuan Shang | 4 | Y.Shang | 3.5 | R4：姓 Yuan 縮為 Y. |
| `life.find.name.zhangning` | 張寧 | Zhang Ning | 4 | Zh.Ning | 3.5 | R4：姓 Zhang 縮為 Zh. |
| `life.find.name.jinhuansanjie` | 金環三結 | Jinhuan Sanjie | 6 | J.Sanjie | 4 | R4：人名非「姓＋名」結構，J. 辨識度低；建議改為加寬至 7 |
| `life.find.name.gongsunyuan` | 公孫淵 | Gongsun Yuan | 5 | G.Yuan | 3 | R4：複姓縮成 G. 辨識度較低；建議改為加寬至 5.5（GongsunYuan） |
| `life.find.name.zhenjiang` | 甄薑 | Zhen Jiang | 4 | Zh.Jiang | 4 | R4：Zh. 易被讀成 Zhang；建議改為加寬至 4.5（ZhenJiang） |
| `life.find.name.dongguiren` | 董貴人 | Consort Dong | 5 | Cons. Dong | 5 | R2 |
| `life.find.name.tengfanglan` | 滕芳蘭 | Teng Fanglan | 5 | T.Fanglan | 4.5 | R4：姓 Teng 縮為 T. |
| `life.find.name.xiqianggongzhu` | 西羌公主 | Qiang Princess | 6 | Qiang Pss. | 5 | R2 |
| `life.find.name.nanxiongnugongzhu` | 南匈奴公主 | Xiongnu Princess | 7 | Xiongnu Pss. | 6 | R2 |
| `life.find.name.liuzhang` | 劉璋 | Liu Zhang | 4 | LiuZhang | 4 | R3：去空格 |
| `life.find.name.kongrong` | 孔融 | Kong Rong | 4 | KongRong | 4 | R3：去空格 |
| `life.find.name.panzhang` | 潘璋 | Pan Zhang | 4 | PanZhang | 4 | R3：去空格 |
| `life.find.name.wangping` | 王平 | Wang Ping | 4 | WangPing | 4 | R3：去空格 |
| `life.find.name.guanxing` | 關興 | Guan Xing | 4 | GuanXing | 4 | R3：去空格 |
| `life.find.name.caozhang` | 曹彰 | Cao Zhang | 4 | CaoZhang | 4 | R3：去空格 |
| `life.find.name.manchong` | 滿寵 | Man Chong | 4 | ManChong | 4 | R3：去空格 |
| `life.find.name.wanglang` | 王朗 | Wang Lang | 4 | WangLang | 4 | R3：去空格 |
| `life.find.name.zhangxiu` | 張繡 | Zhang Xiu | 4 | ZhangXiu | 4 | R3：去空格 |
| `life.find.name.tianfeng` | 田豐 | Tian Feng | 4 | TianFeng | 4 | R3：去空格 |
| `life.find.name.dongzhao` | 董昭 | Dong Zhao | 4 | DongZhao | 4 | R3：去空格 |
| `life.find.name.jiangwan` | 蔣琬 | Jiang Wan | 4 | JiangWan | 4 | R3：去空格 |
| `life.find.name.quancong` | 全琮 | Quan Cong | 4 | QuanCong | 4 | R3：去空格 |
| `life.find.name.guanning` | 管寧 | Guan Ning | 4 | GuanNing | 4 | R3：去空格 |
| `life.find.name.sunsheng` | 孫盛 | Sun Sheng | 4 | SunSheng | 4 | R3：去空格 |
| `life.find.name.xuelingyun` | 薛靈芸 | Xue Lingyun | 5 | XueLingyun | 5 | R3：去空格 |
| `life.find.name.lingtong` | 凌統 | Ling Tong | 4 | LingTong | 4 | R3：去空格 |
| `life.find.name.gongsunzan` | 公孫瓚 | Gongsun Zan | 5 | GongsunZan | 5 | R3：去空格 |
| `life.find.name.pengyang` | 彭羕 | Peng Yang | 4 | PengYang | 4 | R3：去空格 |
| `life.find.name.zhangbao` | 張苞 | Zhang Bao | 4 | ZhangBao | 4 | R3：去空格 |
| `life.find.name.yanliang` | 顏良 | Yan Liang | 4 | YanLiang | 4 | R3：去空格 |
| `life.find.name.jianyong` | 簡雍 | Jian Yong | 4 | JianYong | 4 | R3：去空格 |
| `life.find.name.tianchou` | 田疇 | Tian Chou | 4 | TianChou | 4 | R3：去空格 |
| `life.find.name.zhangnan` | 張南 | Zhang Nan | 4 | ZhangNan | 4 | R3：去空格 |
| `life.find.name.xiahoulingnv` | 夏侯令女 | Xiahou Lingnu | 6 | XiahouLingnu | 6 | R3：去空格 |
| `life.find.name.jingaizhang` | 敬哀張皇后 | Empress Jing'ai | 7 | Emp. Jing'ai | 6 | R2 |
| `life.find.name.maohuanghou` | 毛皇后 | Empress Mao | 5 | Emp. Mao | 4 | R2 |
| `life.find.name.fengshi` | 馮氏 | Lady Feng | 4 | LadyFeng | 4 | R3：去空格 |
| `life.find.name.quanhuijie` | 全惠解 | Quan Huijie | 5 | QuanHuijie | 5 | R3：去空格 |
