
const { chromium } = require('/workspace/pw-verify/node_modules/playwright');
const OUT = __dirname;
require('fs').mkdirSync(OUT + '/preview', { recursive: true });
(async () => {
  const b = await chromium.launch();
  const p = await b.newPage({ viewport: { width: 900, height: 1280 }, deviceScaleFactor: 1.5 });
  await p.goto('file://' + OUT + '/PedalBuddy-storyboard.html', { waitUntil: 'networkidle' });
  await p.evaluate(() => document.fonts.ready);
  await p.waitForTimeout(600);
  await p.pdf({ path: OUT + '/PedalBuddy-storyboard.pdf', format: 'A4', printBackground: true, preferCSSPageSize: true });
  const sections = await p.locator('section.page').all();
  console.log('Found', sections.length, 'pages');
  for (let i = 0; i < sections.length; i++) {
    const id = await sections[i].getAttribute('id');
    await sections[i].screenshot({ path: OUT + '/preview/' + id + '.png' });
  }
  const overflows = await p.evaluate(() => Array.from(document.querySelectorAll('section.page')).map((el) => {
    const cap = el.querySelector('.caption');
    const body = el.querySelector('.pbody');
    let spill = 0;
    if (cap && body) {
      const kids = Array.from(body.children).filter(c => c !== cap);
      const capTop = cap.getBoundingClientRect().top;
      for (const k of kids) spill = Math.max(spill, k.getBoundingClientRect().bottom - capTop);
    }
    return { id: el.id, overflowY: el.scrollHeight - el.clientHeight, overflowX: el.scrollWidth - el.clientWidth, spill: Math.round(spill) };
  }));
  console.log('Overflows:', JSON.stringify(overflows.filter(o => o.overflowY > 2 || o.overflowX > 2 || o.spill > 0)));
  await b.close();
})();
