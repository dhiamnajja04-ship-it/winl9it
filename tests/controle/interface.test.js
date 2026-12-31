/**
 * Tests de l'interface, sans navigateur ni Docker : les vraies pages sont chargées avec une fausse page et une fausse API.
 *  1. Entrée appuyée trois fois : un seul message envoyé.        2. Double clic sur « Publier » : une seule annonce.
 *  3. Un service éteint : l'accueil s'affiche.                   4. Le titre d'une conversation revient après une panne.
 *  5. « J'ai trouvé un objet » sans être connecté : la connexion ramène au bon formulaire. Adresse mal écrite : page introuvable.
 *
 *   à la racine : node --test tests/controle/interface.test.js        (Node 22.12 ou plus)
 */
const { test } = require('node:test');
const assert = require('node:assert');
const path = require('path');
const { pathToFileURL } = require('url');

const ID = '65f000000000000000000001';
const load = (file) => import(pathToFileURL(path.join(__dirname, '../../gateway/public/js/pages', file)));
const wait = (ms) => new Promise((r) => { setTimeout(r, ms); });

/** Faux élément : « #x » est trouvé seulement si id="x" est écrit dans le HTML de la page */
function element() {
  const children = new Map();
  let text; // champ « text » du formulaire de discussion
  const el = {
    elements: { get text() { text = text || element(); return text; } },
    kind: { value: 'lost' }, secretDetail: {}, // champs du formulaire « Publier »
    innerHTML: '', value: '', dataset: {}, children: [], files: [], append() {}, remove() {}, focus() {}, addEventListener() {},
    querySelector(selector) {
      if (selector.startsWith('#') && !el.innerHTML.includes(`id="${selector.slice(1)}"`)) return null;
      if (!children.has(selector)) children.set(selector, element());
      return children.get(selector);
    },
    querySelectorAll: () => [],
  };
  return el;
}

const claims = Buffer.from(JSON.stringify({ sub: 'U-1', role: 'USER', exp: 9999999999 })).toString('base64url');
let down = ''; // début de l'adresse du service éteint
let sent = []; // requêtes qui écrivent
const conversation = { _id: ID, status: 'APPROUVÉE', lostItemId: ID, myRole: 'PROPRIÉTAIRE', otherLabel: 'Trouveur', canWrite: true, unread: 0 };

/** Réponses de la fausse API (les écritures prennent 20 ms, comme un vrai réseau) */
async function answer(method, url) {
  if (method === 'POST' && !url.endsWith('/presence')) { sent.push(url); await wait(20); return { _id: ID }; }
  if (url.endsWith('/presence')) return { unread: 0 };
  if (url.endsWith('/conversations')) return [conversation];
  if (url.endsWith('/messages')) return { conversation, messages: [] };
  if (url === `/api/lost-items/${ID}`) return { _id: ID, title: 'Sac bleu', category: 'Autre' };
  if (url === '/api/matches/stats') return { parStatut: {} };
  return [{ _id: ID, title: 'Sac bleu', category: 'Autre', status: 'OUVERTE', photos: [] }];
}

Object.assign(globalThis, {
  document: { ...element(), querySelector: element, createElement: element, head: element(), hidden: false },
  location: { hash: '' },
  sessionStorage: { getItem: (key) => (key === 'winl9it-token' ? `x.${claims}.x` : null), setItem() {}, removeItem() {} },
  fetch: async (url, { method }) => {
    const ok = !(down && url.startsWith(down));
    const data = ok ? await answer(method, url) : undefined;
    return { ok, status: ok ? 200 : 503, json: async () => (ok ? { success: true, total: 1, data } : { message: 'Aucune instance saine' }) };
  },
});

/** Ouvre la conversation ; renvoie la page et le bloc de droite */
async function openChat() {
  const root = element();
  await (await load('messages.js')).messages(root, { id: ID });
  return { root, main: root.querySelector('#chat-main') };
}

test('messages : pendant une panne le titre est « indisponible », puis il revient', async () => {
  down = '/api/lost-items';
  assert.match((await openChat()).root.querySelector('#chat-list').innerHTML, /indisponible pour le moment/);
  down = '';
  assert.match((await openChat()).root.querySelector('#chat-list').innerHTML, /Sac bleu/);
});

test('messages : Entrée appuyée trois fois envoie un seul message', async () => {
  const { main } = await openChat();
  const form = main.querySelector('#chat-form');
  const field = form.elements.text;
  field.value = 'Bonjour';
  sent = [];
  const pending = [];
  form.requestSubmit = () => pending.push(form.onsubmit({ preventDefault() {} }));
  for (let i = 0; i < 3; i++) field.onkeydown({ key: 'Enter', preventDefault() {} });
  await Promise.all(pending);
  assert.strictEqual(sent.length, 1);
  assert.strictEqual(field.value, '', 'le champ est vidé');

  field.value = 'Deuxième';
  await form.onsubmit({ preventDefault() {} });
  assert.strictEqual(sent.length, 2, 'on peut écrire le message suivant');
});

test('publier : le bouton reste désactivé jusqu\'à la dernière photo', async () => {
  globalThis.FormData = class {
    constructor(form) { this.form = form; }
    append() {}
    * [Symbol.iterator]() { yield* Object.entries({ kind: 'lost', title: 'Sac bleu', description: 'Un sac bleu', category: 'Autre', date: '2026-12-01', place: '' }); }
  };
  const root = element();
  await (await load('items.js')).publish(root, { query: new URLSearchParams() });
  const form = root.querySelector('#f');
  root.querySelector('#preset').value = '0';
  form.photos = { files: [{}, {}] };
  sent = [];
  const button = { disabled: false };
  const done = form.onsubmit({ preventDefault() {}, submitter: button });
  for (let i = 0; i < 40 && sent.length < 2; i++) await wait(5); // la première photo est en route
  assert.strictEqual(button.disabled, true, 'un deuxième clic ne fait rien');
  await done;
  assert.deepStrictEqual(sent, ['/api/lost-items', `/api/lost-items/${ID}/media`, `/api/lost-items/${ID}/media`]);
  assert.strictEqual(location.hash, `#/annonce/lost/${ID}`);
});

for (const [name, service] of [['objets perdus', '/api/lost-items'], ['objets retrouvés', '/api/found-items']]) {
  test(`accueil : le service des ${name} est éteint, l'autre liste s'affiche`, async () => {
    down = service;
    const root = element();
    await (await load('home.js')).home(root).finally(() => { down = ''; });
    assert.match(root.innerHTML, /indisponibles pour le moment/);
    assert.match(root.innerHTML, /Sac bleu/);
  });
}

test('main.js : la connexion ramène au bon formulaire, une adresse mal écrite donne « Page introuvable »', async () => {
  const listeners = {};
  const app = { ...element(), setAttribute() {}, replaceChildren() {}, prepend() {} };
  const token = sessionStorage.getItem;
  Object.assign(globalThis, { setInterval() {}, window: { addEventListener: (name, fn) => { listeners[name] = fn; }, scrollTo() {}, dispatchEvent() {} } });
  document.querySelector = (s) => (s === '#app' ? app : { ...element(), children: [] });
  sessionStorage.getItem = () => null; // visiteur
  location.hash = '#/publier?type=found';
  await load('../main.js');
  const next = new URLSearchParams(location.hash.split('?')[1]).get('next');
  assert.strictEqual(next, '/publier?type=found');

  location.hash = '#/annonce/lost/%';
  await listeners.hashchange();
  assert.match(app.innerHTML, /Page introuvable/);
  sessionStorage.getItem = token;
});
