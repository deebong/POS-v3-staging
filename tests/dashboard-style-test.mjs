import assert from 'node:assert/strict';
import { emptyDb, saveSettings, replayOp } from '../js/data/engine.js';
import { DEFAULT_SETTINGS, SETTING_KEYS } from '../js/data/logic.js';

assert.equal(DEFAULT_SETTINGS.dashboardStyle, 'classic');
assert.ok(SETTING_KEYS.includes('dashboardStyle'));
const db=emptyDb();
for(const style of ['contour','prism','classic']) {
  assert.equal(saveSettings(db,{settings:{dashboardStyle:style}}).settings.dashboardStyle,style);
  const restored=emptyDb();
  replayOp(restored,{type:'settings',payload:{settings:{dashboardStyle:style}}});
  assert.equal(restored.settings.dashboardStyle,style);
}
assert.throws(()=>saveSettings(db,{settings:{dashboardStyle:'unknown'}}),/Invalid dashboard style/);
console.log('Dashboard style save, offline replay and validation passed.');
