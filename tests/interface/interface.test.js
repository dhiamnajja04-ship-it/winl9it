/**
 * Test de l'interface unique (http://localhost:3000) dans Microsoft Edge : le parcours complet, comme un vrai
 * utilisateur (inscription, publication avec photo, détail secret, notification, demande, modération, restitution,
 * administration, documentation), plus un essai d'injection de HTML et l'absence d'erreur dans la console.
 *
 *   cd tests && npm install && npm run interface        (pile Docker lancée, tokens : cd gateway && npm run token -- --postman)
 *
 * Captures d'écran : tests/interface/captures/ (jamais commitées). Les comptes créés sont supprimés à la fin.
 */
const path = require('path');
const fs = require('fs');
const { chromium } = require('playwright-core');

const ROOT = path.join(__dirname, '..', '..');
const GW = 'http://localhost:3000';
const SHOTS = path.join(__dirname, 'captures') + path.sep;
const TOKENS = Object.fromEntries(require(path.join(ROOT, 'gateway/postman/tokens.postman_globals.json')).values.map((v) => [v.key, v.value]));
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

/** Appel direct à l'API (préparation et nettoyage) */
async function api(method, url, { token, body } = {}) {
  const headers = {};
  if (token) headers.Authorization = `Bearer ${token}`;
  if (body !== undefined) headers['Content-Type'] = 'application/json';
  const r = await fetch(GW + url, { method, headers, body: body === undefined ? undefined : JSON.stringify(body) });
  return { status: r.status, body: await r.json().catch(() => ({})) };
}

let ok = 0;
let ko = 0;
const check = (cond, label, detail = '') => {
  cond ? ok++ : ko++;
  console.log(`  ${cond ? '✔' : '✖'} ${label}${detail ? `  → ${detail}` : ''}`);
};
const summary = () => { console.log(`
Résultat : ${ok} réussie(s), ${ko} échouée(s)`); return ko; };

const run = Date.now();
const PWD = 'MotDePasse1';
const users = {
  A: { name: 'Amira Test', email: `amira.ui.${run}@test.tn` },
  B: { name: 'Bilel Test', email: `bilel.ui.${run}@test.tn` },
  MOD: { name: 'Modo Test', email: `modo.ui.${run}@test.tn`, role: 'MODERATOR' },
  ADM: { name: 'Admin Test', email: `admin.ui.${run}@test.tn`, role: 'ADMIN' },
};

(async () => {
  fs.mkdirSync(SHOTS, { recursive: true });
  // Modérateur et administrateur : créés par un ADMIN (une inscription crée toujours un USER)
  for (const k of ['MOD', 'ADM']) {
    const r = await api('POST', '/api/users', { token: TOKENS.token_ADMIN, body: { ...users[k], password: PWD } });
    users[k].id = r.body.data._id;
  }
  const browser = await chromium.launch({ channel: 'msedge' });
  const page = await browser.newPage({ viewport: { width: 1280, height: 900 } });
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => { if (m.type() === 'error' && !m.text().includes('Failed to load resource')) errors.push(m.text()); });
  const toasts = [];
  await page.exposeFunction('__toast', (t) => toasts.push(t));
  await page.addInitScript(() => document.addEventListener('DOMContentLoaded', () => new MutationObserver((list) => list.forEach((m) => m.addedNodes.forEach((n) => {
    if (n.classList && n.classList.contains('error')) window.__toast(n.textContent);
  }))).observe(document.body, { childList: true, subtree: true })));
  let dialogs = 0; // boîtes natives du navigateur (alert, confirm, prompt), s'il en reste
  let dismissed = 0; // fenêtres du site (ask()) fermées avec « Annuler »
  page.on('dialog', async (d) => {
    dialogs++;
    await d.accept(d.type() === 'prompt' ? 'Détail secret vérifié' : undefined);
  });
  // Attendre la fin d'une navigation de l'interface (numéro #app[data-nav] plus grand, aria-busy = false)
  const nav = () => page.evaluate(() => Number((document.querySelector('#app') || {}).dataset?.nav || 0));
  const settled = (before) => page.waitForFunction((b) => {
    const m = document.querySelector('#app');
    return Number(m.dataset.nav) > b && m.getAttribute('aria-busy') === 'false';
  }, before);
  const go = async (hash) => {
    if (!page.url().startsWith(GW)) { await page.goto(`${GW}/${hash}`); return settled(0); }
    const before = await nav();
    if ((await page.evaluate(() => location.hash)) === (hash || '#/')) { await page.reload(); return settled(0); }
    await page.evaluate((h) => { location.hash = h; }, hash || '#/');
    return settled(before);
  };
  // Clic qui change de page : attendre la page suivante
  const clickAndWait = async (selector) => { const before = await nav(); await page.click(selector); await settled(before); };
  const shot = (name) => page.screenshot({ path: `${SHOTS}${name}.png`, fullPage: true });
  const text = () => page.locator('main').innerText();
  // Déconnexion avec le vrai bouton de la barre du haut
  const logout = async () => { if (await page.locator('#logout').count()) await clickAndWait('#logout'); };
  const login = async (u) => {
    await logout();
    await go('#/connexion');
    await page.fill('#email', u.email);
    await page.fill('#password', PWD);
    await clickAndWait('#f button');
  };
  const register = async (u) => {
    await logout();
    await go('#/inscription');
    await page.fill('#name', u.name);
    await page.fill('#email', u.email);
    await page.fill('#password', PWD);
    await clickAndWait('#f button');
  };
  const publish = async (kind, fields) => {
    await go('#/publier');
    if (kind === 'found') await page.check('input[name=kind][value=found]');
    await page.fill('input[name=title]', fields.title);
    await page.fill('textarea[name=description]', fields.description);
    await page.selectOption('select[name=category]', fields.category);
    await page.selectOption('#preset', { index: 1 });
    if (fields.secret) await page.fill('input[name=secretDetail]', fields.secret);
    if (fields.photo) await page.setInputFiles('input[name=photos]', path.join(ROOT, 'tests/files', fields.photo));
    await clickAndWait('#f button.btn-primary');
    return page.evaluate(() => location.hash.split('/').pop());
  };

  console.log('1. Accueil (visiteur)');
  await go('');
  check(await page.title() === 'WinL9it — Objets perdus et retrouvés', 'titre de la page');
  const menu = await page.locator('#nav').innerText();
  check(menu.includes('Objets perdus') && !menu.includes('Publier'), 'menu visiteur (sans « Publier »)', menu.replace(/\n/g, ' · '));
  await shot('1-accueil');

  console.log('2. Inscription de A, objet perdu avec photo');
  await register(users.A);
  check((await page.locator('.who').innerText()).includes('Amira Test'), 'A connecté (nom dans la barre)');
  const lostId = await publish('lost', { title: `Sac à dos Decathlon ${run}`, description: 'Sac à dos bleu Decathlon avec un ordinateur Lenovo et des écouteurs', category: 'Accessoires', photo: 'photo.jpg' });
  const img = page.locator('.photo img').first();
  await img.waitFor();
  check(await img.evaluate((i) => i.complete && i.naturalWidth > 0), 'photo affichée (servie par le Lost Item Service)');
  await shot('2-annonce-perdue');

  console.log('3. Inscription de B, objet retrouvé avec détail secret');
  await register(users.B);
  const foundId = await publish('found', { title: `Sac à dos bleu trouvé ${run}`, description: 'Sac à dos Decathlon bleu trouvé avec un ordinateur Lenovo et des écouteurs', category: 'Accessoires', secret: 'Autocollant Real Madrid sur l\'ordinateur', photo: 'photo.png' });
  check((await text()).includes('Autocollant Real Madrid'), 'l\'auteur voit son détail secret');

  console.log('4. B reçoit « Correspondance trouvée » (badge, page Notifications)');
  let count = 0;
  for (let i = 0; i < 20 && !count; i++) { await go('#/notifications'); count = await page.locator('.notif').count(); if (!count) await sleep(700); }
  check(count >= 1 && (await text()).includes('Correspondance trouvée'), 'notification affichée', `${count} notification(s)`);
  await page.waitForFunction(() => !document.querySelector('#unread').hidden);
  check(Number(await page.locator('#unread').innerText()) >= 1, 'badge 🔔 avec le nombre de non lues');
  await shot('4-notifications-B');

  console.log('5. A ouvre la notification, voit la correspondance, demande la restitution');
  await login(users.A);
  await go('#/notifications');
  // La notification « Correspondance trouvée » de cette annonce (A peut en avoir d'autres)
  const before5 = await nav();
  await page.locator('.notif', { hasText: 'Correspondance trouvée' }).first().locator('[data-open]').click();
  await settled(before5);
  const matchId = await page.evaluate(() => location.hash.split('/').pop());
  check((await text()).includes(`Sac à dos bleu trouvé ${run}`) && (await page.locator('.crit').count()) === 4, 'correspondance : les deux annonces et les 4 critères');
  check(!(await text()).includes('Autocollant Real Madrid'), 'A ne voit pas le détail secret de l\'objet retrouvé');
  await shot('5-correspondance');
  await page.fill('#request textarea', 'Il y a un autocollant du Real Madrid sur mon ordinateur');
  await clickAndWait('#request button');
  check((await text()).includes('EN ATTENTE'), 'demande EN_ATTENTE dans « Mes demandes »');

  console.log('6. Le modérateur compare la preuve au détail secret, approuve, puis l\'objet est remis');
  await login(users.MOD);
  check((await page.locator('#nav').innerText()).includes('Modération'), 'menu « Modération »');
  // « Écarter » ou « Confirmer », puis « Annuler » dans la fenêtre du commentaire (ask(), une <dialog> du site) :
  // aucune requête ne doit partir. Les requêtes …/status sont notées puis bloquées : la correspondance ne change pas.
  await go(`#/correspondance/${matchId}`);
  const sent = [];
  await page.route('**/api/matches/*/status', (route) => { sent.push(route.request().method()); return route.abort(); });
  for (const status of ['REJETÉ', 'CONFIRMÉ']) {
    await page.click(`[data-status="${status}"]`);
    await page.click('dialog[open] button[value=no]'); // le vrai bouton « Annuler » de la fenêtre
    await page.waitForSelector('dialog', { state: 'detached' }); // la fenêtre est fermée et retirée
    dismissed++;
    await sleep(800); // le temps qu'une requête parte, s'il y en a une
  }
  await page.unroute('**/api/matches/*/status');
  check(sent.length === 0 && dismissed === 2, '« Annuler » (Écarter, Confirmer) : aucune requête envoyée', `${sent.length} requête(s) …/status`);
  const stillProposed = (await api('GET', `/api/matches/${matchId}`)).body.data.status;
  check(stillProposed === 'PROPOSÉ', 'la correspondance est toujours PROPOSÉ', stillProposed);
  await go('#/demandes');
  const card = page.locator('.card', { hasText: `Sac à dos Decathlon ${run}` }).first();
  check((await card.innerText()).includes('Autocollant Real Madrid'), 'la preuve est affichée à côté du détail secret');
  await shot('6-moderation');
  await card.locator('[data-decide="APPROUVÉE"]').click();
  await page.waitForSelector('.toast.success');
  await page.click('[data-tab="APPROUVÉE"]');
  await page.locator('.tabs .active', { hasText: 'APPROUVÉE' }).waitFor(); // onglet affiché « APPROUVÉE »
  await page.locator('[data-decide="RESTITUÉE"]').first().waitFor();
  await page.locator('.card', { hasText: `Sac à dos Decathlon ${run}` }).locator('[data-decide="RESTITUÉE"]').click();
  await page.waitForSelector('.toast.success');

  console.log('7. A : notification « Demande approuvée », annonce FERMÉE');
  await login(users.A);
  let approved = false;
  for (let i = 0; i < 20 && !approved; i++) { await go('#/notifications'); approved = (await text()).includes('Demande approuvée'); if (!approved) await sleep(700); }
  check(approved, 'notification « Demande approuvée »');
  let closed = false;
  for (let i = 0; i < 20 && !closed; i++) { await go(`#/annonce/lost/${lostId}`); closed = (await page.locator('.badge').first().innerText()) === 'FERMÉE'; if (!closed) await sleep(700); }
  check(closed, 'annonce perdue FERMÉE après la remise');
  await go(`#/correspondance/${matchId}`);
  check((await page.locator('.badge').first().innerText()) === 'RESTITUÉ', 'correspondance RESTITUÉ');
  await shot('7-restitue');

  console.log('8. Sécurité de l\'affichage : un titre avec du HTML reste du texte');
  const xssId = await publish('lost', { title: `<img src=x onerror="window.pirate=1"> ${run}`, description: 'Test d\'injection de HTML dans le titre', category: 'Autre' });
  check((await page.locator('main h1').innerText()).includes('<img src=x'), 'le titre s\'affiche tel quel');
  check(!(await page.evaluate(() => window.pirate)) && (await page.locator('main img[src="x"]').count()) === 0, 'aucun script exécuté, aucune image injectée');

  console.log('9. Administration (ADMIN)');
  await login(users.ADM);
  await go('#/admin');
  check((await page.locator('#nav').innerText()).includes('Administration'), 'menu « Administration »');
  await page.fill('#filters input[name=q]', users.A.email);
  await page.click('#filters button');
  await page.locator('main table tr', { hasText: users.A.email }).waitFor();
  await page.selectOption(`[data-role="${(await api('GET', `/api/users?q=${users.A.email}`, { token: TOKENS.token_ADMIN })).body.data[0]._id}"]`, 'MODERATOR');
  await page.waitForSelector('.toast.success');
  const aNow = (await api('GET', `/api/users?q=${users.A.email}`, { token: TOKENS.token_ADMIN })).body.data[0];
  check(aNow.role === 'MODERATOR', 'changer le rôle de A depuis le tableau', aNow.role);
  await page.fill('#new-role input[name=name]', `UI_${String(run).slice(-6)}`);
  await page.click('#new-role button');
  await page.waitForSelector('.toast.success');
  check(await page.locator('main td b', { hasText: `UI_${String(run).slice(-6)}` }).waitFor().then(() => true, () => false), 'créer un rôle');
  await shot('9-admin');
  await page.locator('[data-role-delete]').last().click();
  await page.waitForSelector('.toast.success');

  console.log('10. Documentation des API');
  await go('#/api');
  check((await page.locator('main .card').count()) === 6, '6 services documentés');
  await page.goto(`${GW}/docs/verifications/`);
  await page.waitForSelector('.swagger-ui .info .title');
  check((await page.locator('.swagger-ui .info .title').innerText()).includes('Verification Service'), 'Swagger du Verification Service via la gateway');

  check(errors.length === 0, 'aucune erreur JavaScript dans la console', errors.join(' | '));
  check(toasts.length === 0, "aucun message d'erreur affiché pendant le parcours", toasts.join(' | '));
  await browser.close();

  // Nettoyage par l'API (ADMIN)
  const A = TOKENS.token_ADMIN;
  const reqs = (await api('GET', `/api/verifications?matchId=${matchId}`, { token: A })).body.data;
  for (const r of reqs) await api('DELETE', `/api/verifications/${r._id}`, { token: A });
  await api('DELETE', `/api/matches/${matchId}`, { token: A });
  for (const [p, id] of [['lost-items', lostId], ['lost-items', xssId], ['found-items', foundId]]) await api('DELETE', `/api/${p}/${id}`, { token: A });
  const roles = (await api('GET', '/api/roles', { token: A })).body.data.filter((r) => r.name.startsWith('UI_'));
  for (const r of roles) await api('DELETE', `/api/roles/${r._id}`, { token: A });
  const all = (await api('GET', `/api/users?q=.ui.${run}@test.tn`, { token: A })).body.data;
  for (const u of all) await api('DELETE', `/api/users/${u._id}`, { token: A });
  console.log(`(nettoyage : ${all.length} comptes, ${reqs.length} demande(s) ; boîtes de dialogue acceptées : ${dialogs}, annulées : ${dismissed})`);
  process.exit(summary() ? 1 : 0);
})().catch((e) => { console.error('✖', e.message); process.exit(1); });
