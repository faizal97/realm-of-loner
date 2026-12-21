// This week banners must open on the first tap. Any style on .wk-banner:active (a 1px shift, a brightness) made the
// browser jump the banner list on press, so the tap landed in the gap and a second tap opened the banner above.
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');

test('This week banners have no press style that moves the list', () => {
  const css = fs.readFileSync(path.join(__dirname, '..', 'src', 'style.css'), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
  assert.ok(!/\.wk-(banner|feature|day):active/.test(css), 'style.css has a press rule on a This week card or day');
  const row = css.match(/\.wk-rows \.wk-row:active \{([^}]*)\}/), rest = css.match(/(?:^|\n)\.row \{([^}]*)\}/);
  assert.ok(row, 'the rows pin their press colour (.row:active would change it)');
  assert.ok(!/transform|filter|margin|padding|border/.test(row[1]), 'a press moves nothing');
});
