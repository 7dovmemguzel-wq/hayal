/**
 * Uçtan uca duman testi: kulüp seç → hazırlık → maç → devre arası müdahale → sonuç → taktik laboratuvarı.
 * Önce `npm run dev` çalışmalı. Çalıştır: npm run e2e  (CHROME_PATH ve HAYAL_URL ile özelleştirilebilir)
 * Ekran görüntüleri: e2e-shots/ (git'e girmez)
 */
import { chromium } from 'playwright-core';
import { mkdirSync } from 'node:fs';
const OUT = 'e2e-shots'; mkdirSync(OUT, { recursive: true });
const b = await chromium.launch({ executablePath: process.env.CHROME_PATH ?? (process.platform === 'darwin' ? '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome' : '/usr/bin/google-chrome'), args: ['--no-sandbox'] });
const p = await b.newPage({ viewport: { width: 1440, height: 950 } });
const errs = [];
p.on('console', m => { if (m.type() === 'error') errs.push(m.text()); });
p.on('pageerror', e => errs.push(String(e)));
await p.goto(process.env.HAYAL_URL ?? 'http://127.0.0.1:5173/');
await p.click('[data-club="club_yesilvadi"]');
await p.click('[data-club="club_liman"]');
await p.screenshot({ path: OUT + '/1-club.jpg', quality: 60 });
await p.click('#go');
await p.waitForSelector('#form');
// change a tactic + swap a player
await p.click('[data-instr="Pres"][data-v="high"]');
await p.screenshot({ path: OUT + '/2-prep.jpg', quality: 60, fullPage: true });
await p.click('#play');
await p.waitForFunction(() => document.querySelector('.small.muted')?.textContent?.includes('Motor'), null, { timeout: 15000 });
await p.waitForTimeout(1500);
await p.screenshot({ path: OUT + '/3-match.jpg', quality: 60 });
await p.click('#skip');
await p.waitForSelector('.modal');
await p.screenshot({ path: OUT + '/4-ht.jpg', quality: 60 });
await p.click('.modal [data-instr="Anlayış"][data-v="attacking"]');
await p.click('#addSub');
await p.click('#apply');
await p.waitForTimeout(1500);
await p.screenshot({ path: OUT + '/5-2nd.jpg', quality: 60 });
await p.click('#skip');
await p.waitForSelector('#toResult');
await p.click('#toResult');
await p.waitForSelector('#runLab');
await p.click('[data-lab="pressing:low"]');
await p.click('#runLab');
await p.waitForFunction(() => document.body.textContent.includes('Maç başı puan'), null, { timeout: 60000 });
await p.screenshot({ path: OUT + '/6-result.jpg', quality: 60, fullPage: true });
console.log('Konsol hataları:', errs.length ? errs : 'yok');
if (errs.length) process.exitCode = 1;
await b.close();
