/**
 * Point d'entrée de l'interface : menu selon le rôle, routeur (#/...), badge des notifications.
 * Chaque page est une fonction async (racine, paramètres) dans js/pages/.
 */
import { api, session } from './api.js';
import { $, html, icon, raw, render, ROLE_NAMES, toast } from './ui.js';
import { home } from './pages/home.js';
import { login, register } from './pages/auth.js';
import { itemList, itemDetail, publish, mine } from './pages/items.js';
import { matchList, matchDetail } from './pages/matches.js';
import { requests } from './pages/requests.js';
import { notifications } from './pages/notifications.js';
import { admin } from './pages/admin.js';
import { profile } from './pages/profile.js';
import { stats } from './pages/stats.js';
import { docs } from './pages/docs.js';

// Page Messages : chargée à part. Si elle manque ou si son service est éteint, le reste du site marche quand même
const discussion = import('./pages/messages.js').catch(() => null);
async function messages(root, params) {
  const page = await discussion;
  if (!page) throw new Error('La messagerie n\'est pas disponible');
  return page.messages(root, params);
}

// Chemin → page. need : 'user' (connecté), 'admin' (ADMIN). Le dernier texte est le titre de l'onglet du navigateur
const ROUTES = [
  ['/', home],
  ['/connexion', login, '', 'Connexion'],
  ['/inscription', register, '', 'Inscription'],
  ['/perdus', (root, p) => itemList(root, 'lost', p), '', 'Objets perdus'],
  ['/retrouves', (root, p) => itemList(root, 'found', p), '', 'Objets retrouvés'],
  ['/annonce/:kind/:id', (root, p) => itemDetail(root, p.kind, p.id), '', 'Annonce'],
  ['/publier', publish, 'user', 'Publier une annonce'],
  ['/mes-annonces', mine, 'user', 'Mes annonces'],
  ['/correspondances', matchList, 'user', 'Correspondances'],
  ['/correspondance/:id', (root, p) => matchDetail(root, p.id), '', 'Correspondance'],
  ['/demandes', requests, 'user', 'Demandes de restitution'],
  ['/messages', messages, 'user', 'Messages'],
  ['/messages/:id', messages, 'user', 'Messages'],
  ['/notifications', notifications, 'user', 'Notifications'],
  ['/profil', profile, 'user', 'Mon profil'],
  ['/statistiques', stats, '', 'Statistiques'],
  ['/admin', admin, 'admin', 'Administration'],
  ['/api', docs, '', 'Documentation des API'],
];
const TITLE = document.title;

/** Trouve la page d'un chemin, avec ses paramètres (:id…) */
function match(path) {
  for (const [pattern, page, need, title] of ROUTES) {
    const names = [];
    const rx = new RegExp(`^${pattern.replace(/:(\w+)/g, (m, name) => { names.push(name); return '([^/]+)'; })}$`);
    const found = path.match(rx);
    if (!found) continue;
    try {
      return { page, need, title, params: Object.fromEntries(names.map((n, i) => [n, decodeURIComponent(found[i + 1])])) };
    } catch (e) {
      return null; // adresse mal écrite (un « % » seul) : « Page introuvable »
    }
  }
  return null;
}

// Onglets de « Mon espace » (utilisateur) et de « Modération » (modérateur, admin) : de simples liens vers les pages
const SPACE_TABS = [['/mes-annonces', 'Annonces'], ['/correspondances', 'Correspondances'], ['/demandes', 'Demandes']];
const MODERATION_TABS = [['/demandes', 'Demandes'], ['/correspondances', 'Correspondances'], ['/statistiques', 'Statistiques']];
const spaceTabs = () => (session.isModerator() ? MODERATION_TABS : SPACE_TABS);

/** Lien du menu à allumer pour un chemin : une annonce perdue garde « Objets perdus » actif, etc. */
function activeLink(path) {
  if (path.startsWith('/annonce/lost')) return '/perdus';
  if (path.startsWith('/annonce/found')) return '/retrouves';
  if (path.startsWith('/messages')) return '/messages';
  if (path === '/inscription') return '/connexion';
  if (session.user() && activeTab(path)) return spaceTabs()[0][0];
  return path;
}
/** Onglet à allumer : le détail d'une correspondance garde « Correspondances » actif */
function activeTab(path) {
  const page = path.startsWith('/correspondance/') ? '/correspondances' : path;
  return spaceTabs().some(([href]) => href === page) ? page : null;
}

function renderNav(path) {
  const user = session.user();
  const active = activeLink(path);
  // aria-current="page" : le lien actif, pour les yeux (style.css) et pour les lecteurs d'écran
  const current = (href) => (href === active ? raw('aria-current="page"') : '');
  const space = [spaceTabs()[0][0], session.isModerator() ? 'Modération' : 'Mon espace', session.isModerator() ? 'shield' : 'user'];

  // Ordinateur : les liens du haut
  const links = [['/perdus', 'Objets perdus'], ['/retrouves', 'Objets retrouvés']];
  if (user) links.push(space);
  if (session.isAdmin()) links.push(['/admin', 'Administration']);
  render($('#nav'), html`${links.map(([href, text]) => html`<a href="#${href}" ${current(href)}>${text}</a>`)}`);

  // Téléphone : cinq boutons en bas (cachés sur ordinateur par style.css)
  const buttons = [['/', 'Accueil', 'home'], ['/perdus', 'Perdus', 'search'], ['/retrouves', 'Retrouvés', 'found'],
    ['/publier', 'Publier', 'plus'], user ? space : ['/connexion', 'Connexion', 'user']];
  render($('#bottombar'), html`${buttons.map(([href, text, name]) => html`<a href="#${href}" ${current(href)}>${icon(name)}${text}</a>`)}`);

  // À droite : publier, messages, notifications, profil, déconnexion
  render($('#top-actions'), user
    ? html`<a class="btn btn-primary only-wide" href="#/publier">${icon('plus')}Publier</a>
      <a class="icon-link" href="#/messages" title="Messages" aria-label="Messages" ${current('/messages')}>${icon('chat')}<span class="count" id="unread-messages" hidden></span></a>
      <a class="icon-link" href="#/notifications" title="Notifications" aria-label="Notifications" ${current('/notifications')}>${icon('bell')}<span class="count" id="unread" hidden></span></a>
      <a href="#/profil" class="account" title="Mon profil" aria-label="Mon profil : ${user.name}" ${current('/profil')}><span class="avatar">${user.name.charAt(0).toUpperCase()}</span><span class="who"><b>${user.name}</b>${ROLE_NAMES[user.role] || user.role}</span></a>
      <button class="icon-link" id="logout" title="Déconnexion" aria-label="Déconnexion">${icon('exit')}</button>`
    : html`<a class="btn" href="#/connexion">Connexion</a><a class="btn btn-primary only-wide" href="#/inscription">Inscription</a>`);
  const out = $('#logout');
  if (out) out.onclick = () => { session.logout(); toast('Déconnexion réussie'); navigate('#/'); };
  refreshBadge();
}

// Le nombre est aussi dans le nom du lien : « Messages, non lus : 2 » (lecteurs d'écran)
const showCount = (el, n) => {
  if (!el) return;
  el.textContent = n;
  el.hidden = !n;
  const link = el.parentElement;
  link.setAttribute('aria-label', n ? `${link.title}, non lus : ${n}` : link.title);
};

/** Nombre de notifications et de messages non lus (toutes les 15 s quand on est connecté) */
async function refreshBadge() {
  if (!session.user()) return;
  // presence() dit aussi « je suis en ligne » au Verification Service
  discussion.then((page) => page && page.presence()).then((n) => showCount($('#unread-messages'), n));
  try {
    const { data } = await api('GET', '/api/notifications/unread-count');
    showCount($('#unread'), data.unread);
  } catch (e) { /* service des notifications indisponible : pas de badge */ }
}
setInterval(refreshBadge, 15000);
window.addEventListener('notifications-changed', refreshBadge);
window.addEventListener('messages-changed', refreshBadge);

/** Va sur une page ; si on y est déjà, la recharge (changer le hash par la même valeur ne fait rien) */
function navigate(hash) {
  if (location.hash === hash) route();
  else location.hash = hash;
}

let navigations = 0;

async function route() {
  const current = ++navigations;
  const [path, query = ''] = (location.hash.slice(1) || '/').split('?');
  renderNav(path);
  const root = $('#app');
  root.dataset.nav = current; // numéro de la navigation (utile aux tests automatiques)
  root.setAttribute('aria-busy', 'true'); // « en cours de chargement » (lecteurs d'écran)
  const found = match(path);
  document.title = found && found.title ? `${found.title} · WinL9it` : TITLE;
  const ready = () => { if (current === navigations) root.setAttribute('aria-busy', 'false'); };
  if (!found) {
    render(root, html`<div class="card empty"><h2>Page introuvable</h2><a href="#/">Retour à l'accueil</a></div>`);
    return ready();
  }
  if (found.need && !session.user()) {
    toast('Connectez-vous pour accéder à cette page');
    // Avec la fin de l'adresse (?type=found) : après la connexion, on retrouve le bon formulaire
    location.hash = `#/connexion?next=${encodeURIComponent(query ? `${path}?${query}` : path)}`;
    return;
  }
  if (found.need === 'admin' && !session.isAdmin()) {
    render(root, html`<div class="card empty"><h2>Accès réservé aux administrateurs</h2><a class="btn" href="#/">Retour à l'accueil</a></div>`);
    return ready();
  }
  // Un conteneur neuf à chaque navigation : si la page précédente finit de charger après coup,
  // elle écrit dans son ancien conteneur (qui n'est plus affiché) et n'écrase pas la nouvelle page
  const view = document.createElement('div');
  render(view, raw('<p class="loading">Chargement…</p>'));
  root.replaceChildren(view);
  // Les onglets restent au-dessus de la page : ils ne dépendent pas de son chargement
  const tab = session.user() && activeTab(path);
  if (tab) {
    const tabs = document.createElement('nav');
    tabs.className = 'subnav';
    tabs.setAttribute('aria-label', session.isModerator() ? 'Modération' : 'Mon espace');
    render(tabs, html`${spaceTabs().map(([href, text]) => html`<a href="#${href}" ${href === tab ? raw('aria-current="page"') : ''}>${text}</a>`)}`);
    root.prepend(tabs);
  }
  try {
    await found.page(view, { ...found.params, query: new URLSearchParams(query) });
  } catch (err) {
    render(view, html`<div class="card empty"><h2>Impossible d'afficher la page</h2><p>${err.message}</p><a class="btn" href="#/">Retour à l'accueil</a></div>`);
  }
  ready();
  window.scrollTo(0, 0);
  // Clavier : le menu vient d'être redessiné, donc le focus est perdu. On le met sur la nouvelle page
  if (current > 1 && current === navigations && document.activeElement === document.body) root.focus({ preventScroll: true });
}
$('#skip').onclick = (e) => { e.preventDefault(); $('#app').focus(); };

window.addEventListener('hashchange', route);
// Erreur non prévue (ex. une page qui se recharge juste après une déconnexion) : affichée dans un message, pas perdue
window.addEventListener('unhandledrejection', (e) => { e.preventDefault(); toast(e.reason && e.reason.message ? e.reason.message : 'Erreur inattendue', 'error'); });
window.addEventListener('session-expired', () => { toast('Session expirée : reconnectez-vous', 'error'); renderNav(location.hash.slice(1)); });
route();
