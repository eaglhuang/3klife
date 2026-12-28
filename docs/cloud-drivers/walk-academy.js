// 學府：大廳 → 培育 → 學府 → 入學 → 36 回合 → 結業分配點數 → 回大廳
module.exports = async (h) => {
  const find = (re) => h.clickables().find(([n]) => re.test(n.name + ' ' + h.labelOf(n)));
  const byName = (re) => h.clickables().find(([n]) => re.test(n.name));
  const tap = async (c, tag) => { if (!c) return false; await h.tap(c[0], c[1]); await h.sleep(500); if (tag) h.dump(tag); return true; };
  for (let i = 0; i < 8; i++) { if (find(/BtnCatNurture/)) break; if (!(await tap(byName(/BtnCloseOpeningLetter/)))) await tap(find(/BtnNextTutorial|知道|領取|收下|確定|關閉|略過|BtnClose|Skip|返回|RewardScreen/i)); }
  // 前置（開局沒有）：三名 16 歲少年與一枚入學令
  const kids = h.services().session.roster.slice(0, 3);
  for (const x of kids) { x.age = 16; x.adoptSource = 'starter'; }
  h.services().session.breedingBirthRecords = () => kids.map((x) => ({ child: { UID: x.id } }));
  await h.services().session.addItem('ITEM_ADMISSION_TOKEN', 1);
  await tap(byName(/BtnCatNurture/)); await tap(byName(/hub\.nurture\.academy$/));
  for (let n = 0; n < 3 && !h.snap(); n++) { await tap(byName(/^AcEnrollConfirm$/)); await h.sleep(2500); }
  if (!h.snap()) { console.log('END enroll-failed notice=' + h.flow._notice); return; }
  let same = 0, last = '', trail = [], k = 0, seen = new Set();
  for (let i = 0; i < 900; i++) {
    const s = h.snap(), mode = h.flow._mode, list = h.clickables();
    const names = list.map(([n]) => n.name);
    const key = mode + '|' + s?.currentTurn + '|' + s?.pendingInterrupt + '|' + names.join(',');
    same = key === last ? same + 1 : 0; last = key;
    const sig = mode + '/' + (s?.pendingInterrupt || '-') + ' ' + names.join(' ').replace(/\d+/g, '#');
    if (!seen.has(sig)) { seen.add(sig); console.log('STEP new t=' + s?.currentTurn + ' ' + sig.slice(0, 420)); }
    if (!h.pages().some((p) => /Academy/i.test(p)) && !names.some((n) => /Ac|Wide|Session|UiPopup|Rival|Festival|Grad|Result|Review|Event/i.test(n))) { h.dump('STEP left-academy i=' + i + ' trail=' + trail.slice(-5).join('>')); break; }
    if (same >= 6) { h.dump('STEP stuck i=' + i + ' t=' + s?.currentTurn + ' pending=' + s?.pendingInterrupt + ' trail=' + trail.slice(-5).join('>')); break; }
    const pick = (re) => { const m = list.filter(([n]) => re.test(n.name)); return m.length ? m[same % m.length] : null; };
    let c = pick(/^(Btn)?(Ac|Wide|Session)?Confirm$|^WideNext$/i)
      || pick(/^(?!.*(Enroll|Back|Leave|Shop|Help|Menu|Outing|Prev|Ledger|Formation|Decline)).*(Confirm|Continue|Next|Claim|Accept|Close|Done|Skip|Ok$|Go$)/i)
      || pick(/Option|Choice|EventBtn|AcEvent|PickA|BtnA$/i);
    if (!c && names.includes('MobilePanel0')) c = list.filter(([n]) => /^MobilePanel/.test(n.name))[(k++) % 2];
    if (!c && names.includes('WideTrain')) { c = (k++ % 2 === 0) ? pick(/^SessionCourse/) : ((s?.stamina ?? 100) < 35 || k % 8 === 7 ? pick(/^WideRest$/) : pick(/^WideTrain$/)); }
    if (!c) { const rest = list.filter(([n]) => !/Back|Leave|Shop|Help|Menu|Outing|Prev|Ledger|Formation|Decline|backdrop/i.test(n.name)); c = rest[(i + same) % Math.max(1, rest.length)] || list[i % list.length]; }
    if (names.includes('EventConfirm')) { await tap(pick(/^EventOptA$/)); c = h.clickables().find(([n]) => n.name === 'EventConfirm') || c; }
    if (names.includes('AcademyInterruptConfirm')) { await tap(list.find(([n]) => /^AcademyInterruptOption/.test(n.name))); c = h.clickables().find(([n]) => n.name === 'AcademyInterruptConfirm') || c; }
    if (names.includes('WideCard0') && names.includes('WidePanel0')) { const full = () => { const p = h.clickables().find(([n]) => n.name === 'WidePanel0'); const m = p && (p[0].children ?? []).map((x) => h.labelOf(x)).join(' ').match(/(\d+)\/(\d+)/); return !m || m[1] === m[2]; }; for (let j = 0; j < 8 && !full(); j++) { const card = h.clickables().find(([n]) => n.name === 'WideCard' + (j % 4)); if (card) await tap(card); } c = h.clickables().find(([n]) => n.name === 'WidePanel0') || c; }
    trail.push(c[0].name);
    await tap(c);
    if (h.snap()?.graduated && h.flow._mode === 'graduated') { console.log('STEP graduated-screen t=' + h.snap().currentTurn + ' names=' + h.clickables().map(([n]) => n.name).join(' ')); for (let j = 0; j < 12; j++) { const l = h.clickables(); const b = l.find(([n]) => /Confirm|Continue|Next|Close|Done|Claim/i.test(n.name)); if (!b) break; trail.push(b[0].name); await tap(b); } h.dump('STEP after-grad trail=' + trail.slice(-6).join('>')); break; }
  }
  const e = h.snap(); h.dump('END turn=' + e?.currentTurn + ' grad=' + !!e?.graduated + ' pending=' + e?.pendingInterrupt);
};
