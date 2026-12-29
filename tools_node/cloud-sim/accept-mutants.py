# 驗收自查：故意弄壞遊戲一處，accept.sh 必須回非 0。在丟棄用的工作樹根目錄執行，跑完用 git checkout -- assets 還原。
# 用法：python3 -I tools_node/cloud-sim/accept-mutants.py fame|throw|hole|act|noload|noyear|diplo|diplohang|maphang|nowar|notribute
#       SEEDS=2 CONFIGS=off EXTRA=' ' sh tools_node/cloud-sim/accept.sh . <新的輸出目錄>
# noload／noyear 只有對應的那道檢查抓得到；diplo、diplohang 只弄壞外交打法走得到的地方。
# 重複局的檢查不用改程式：WAR_REL= CONFIGS=on SEEDS=1 EXTRA=map EXTRA_SEEDS=1，map 局會和全開一模一樣。
import sys,re
p='assets/scripts/core/managers/GameSession.ts'
s=open(p,encoding='utf-8').read()
m=sys.argv[1]
def rep(a,b):
    global s
    assert s.count(a)==1,(a,s.count(a)); s=s.replace(a,b)
if m=='fame':   # 讀檔漏掉名聲
    rep("this._fame = clampResource('fame', normalizeFame(snapshot.resources?.fame));","")
if m=='throw':  # 第 3 年夏換季拋錯
    rep("if (this.isAcademyActive) throw new AcademyFrozenError();","if (this.gameTime.currentYear === 3 && this.gameTime.currentSeason === 2) throw new Error('MUTANT-Y3S2');\n        if (this.isAcademyActive) throw new AcademyFrozenError();")
if m=='hole':   # 讀檔弄丟「鍵名以 at 結尾」的欄位
    rep("    public async applySnapshot(snapshot: PlayerSaveSnapshot): Promise<void> {\n","    public async applySnapshot(snapshot: PlayerSaveSnapshot): Promise<void> {\n        for (const g of (snapshot as any).roster ?? []) for (const x of Object.values(g.skillMeta ?? {}) as any[]) x.at = 0;\n")
if m=='act':    # 第 3 年夏「打探」拋錯
    a=re.search(r"\n    (public )?scoutCity\([^\n]*\{\n",s); assert a
    s=s[:a.end()]+"        if (this.gameTime.currentYear === 3 && this.gameTime.currentSeason === 2) throw new Error('MUTANT-ACT');\n"+s[a.end():]
HANG = "await new Promise(() => {});"
if m=='noload':   # 讀檔其實套用了，但回報沒讀到
    rep("            resumeBackgroundSave();\n","            resumeBackgroundSave();\n            return false;\n")
if m=='maphang':  # 第 3 年夏換季永遠不回來
    rep("if (this.isAcademyActive) throw new AcademyFrozenError();","if (this.gameTime.currentYear === 3 && this.gameTime.currentSeason === 2) " + HANG + "\n        if (this.isAcademyActive) throw new AcademyFrozenError();")
open(p,'w',encoding='utf-8').write(s)
def other(path, a, b):
    t=open(path,encoding='utf-8').read(); assert t.count(a)==1,(a,t.count(a))
    open(path,'w',encoding='utf-8').write(t.replace(a,b))
if m=='noyear':   # 年份永遠不前進（季照走）
    other('assets/scripts/core/systems/GameClock.ts', "currentYear: yearEnded ? previous.currentYear + 1 : previous.currentYear,", "currentYear: previous.currentYear,")
if m in ('diplo','diplohang'):   # 送禮拋錯／不回來
    other('assets/scripts/ui/core/RivalDiplomacyController.ts', "public async gift(): Promise<void> {\n", "public async gift(): Promise<void> {\n        " + ("throw new Error('MUTANT-DIPLO');" if m=='diplo' else HANG) + "\n")
if m=='nowar':      # 諸侯永遠不向玩家宣戰
    other('assets/scripts/shared/lords/PlayerWarPace.ts', "export function playerWarOpen(input: PlayerWarInput): boolean {\n", "export function playerWarOpen(input: PlayerWarInput): boolean {\n    return false;\n")
if m=='notribute':  # cityTribute 怎麼開都是關的
    other('assets/scripts/core/systems/V66Switches.ts', "    const f = forced[name];\n", "    if (name === 'cityTribute') return false;\n    const f = forced[name];\n")
