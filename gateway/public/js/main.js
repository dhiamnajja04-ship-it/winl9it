/**
 * Point d'entrée de l'interface : menu selon le rôle, routeur (#/...), badge des notifications.
 * Chaque page est une fonction async (racine, paramètres) dans js/pages/.
 */
import { api, session } from './api.js';
import { $, html, raw, render, toast } from './ui.js';
import { home } from './pages/home.js';
import { login, register } from './pages/auth.js';
import { itemList, itemDetail, publish, mine } from './pages/items.js';
import { matchList, matchDetail } from './pages/matches.js';
import { requests } from './pages/requests.js';
import { notifications } from './pages/notifications.js';
import { admin } from './pages/admin.js';
import { profile } from './pages/profile.js';
import { docs } from './pages/docs.js';

// Chemin → page. need : 'user' (connecté), 'admin' (ADMIN)
const ROUTES = [
  ['/', home],
  ['/connexion', login],
  ['/inscription', register],
  ['/perdus', (root) => itemList(root, 'lost')],
  ['/retrouves', (root) => itemList(root, 'found')],
  ['/annonce/:kind/:id', (root, p) => itemDetail(root, p.kind, p.id)],
  ['/publier', publish, 'user'],
  ['/mes-annonces', mine, 'user'],
  ['/correspondances', matchList, 'user'],
  ['/correspondance/:id', (root, p) => matchDetail(root, p.id)],
  ['/demandes', requests, 'user'],
  ['/notifications', notifications, 'user'],
  ['/profil', profile, 'user'],
  ['/admin', admin, 'admin'],
  ['/api', docs],
];

/** Trouve la page d'un chemin, avec ses paramètres (:id…) */
function match(path) {
  for (const [pattern, page, need] of ROUTES) {
    const names = [];
    const rx = new RegExp(`^${pattern.replace(/:(\w+)/g, (m, name) => { names.push(name); return '([^/]+)'; })}$`);
    const found = path.match(rx);
    if (found) return { page, need, params: Object.fromEntries(names.map((n, i) => [n, decodeURIComponent(found[i + 1])])) };
  }
  return null;
}

function renderNav(path) {
  const user = session.user();
  const links = [['/', 'Accueil'], ['/perdus', 'Objets perdus'], ['/retrouves', 'Objets retrouvés']];
  if (user) {
    links.push(['/publier', 'Publier'], ['/mes-annonces', 'Mes annonces'], ['/correspondances', 'Correspondances'],
      ['/demandes', session.isModerator() ? 'Modération' : 'Mes demandes']);
    if (session.isAdmin()) links.push(['/admin', 'Administration']);
  }
  render($('#nav'), html`${links.map(([href, label]) =>
    html`<a href="#${href}" class="${path === href || (href !== '/' && path.startsWith(href)) ? 'active' : ''}">${label}</a>`)}`);

  render($('#top-actions'), user
    ? html`<a class="bell" href="#/notifications" title="Notifications">🔔<span class="count" id="unread" hidden></span></a>
      <a href="#/profil" class="who" style="text-decoration:none"><b>${user.name}</b>${user.role}</a>
      <button class="btn btn-sm" id="logout">Déconnexion</button>`
    : html`<a class="btn btn-sm" href="#/connexion">Connexion</a><a class="btn btn-sm btn-primary" href="#/inscription">Inscription</a>`);
  const out = $('#logout');
  if (out) out.onclick = () => { session.logout(); toast('Vous êtes déconnecté'); navigate('#/'); };
  refreshBadge();
}

/** Nombre de notifications non lues (toutes les 15 s quand on est connecté) */
async function refreshBadge() {
  const el = $('#unread');
  if (!el || !session.user()) return;
  try {
    const { data } = await api('GET', '/api/notifications/unread-count');
    el.textContent = data.unread;
    el.hidden = data.unread === 0;
  } catch (e) { /* service des notifications indisponible : pas de badge */ }
}
setInterval(refreshBadge, 15000);
window.addEventListener('notifications-changed', refreshBadge);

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
  const ready = () => { if (current === navigations) root.setAttribute('aria-busy', 'false'); };
  if (!found) {
    render(root, html`<div class="card empty"><h2>Page introuvable</h2><a href="#/">Retour à l'accueil</a></div>`);
    return ready();
  }
  if (found.need && !session.user()) {
    toast('Connectez-vous pour accéder à cette page');
    location.hash = `#/connexion?next=${encodeURIComponent(path)}`;
    return;
  }
  if (found.need === 'admin' && !session.isAdmin()) {
    render(root, html`<div class="card empty"><h2>Accès réservé aux administrateurs</h2></div>`);
    return ready();
  }
  // Un conteneur neuf à chaque navigation : si la page précédente finit de charger après coup,
  // elle écrit dans son ancien conteneur (qui n'est plus affiché) et n'écrase pas la nouvelle page
  const view = document.createElement('div');
  render(view, raw('<p class="loading">Chargement…</p>'));
  root.replaceChildren(view);
  try {
    await found.page(view, { ...found.params, query: new URLSearchParams(query) });
  } catch (err) {
    render(view, html`<div class="card empty"><h2>Impossible d'afficher la page</h2><p>${err.message}</p></div>`);
  }
  ready();
  window.scrollTo(0, 0);
}

window.addEventListener('hashchange', route);
// Erreur non prévue (ex. une page qui se recharge juste après une déconnexion) : affichée dans un message, pas perdue
window.addEventListener('unhandledrejection', (e) => { e.preventDefault(); toast(e.reason && e.reason.message ? e.reason.message : 'Erreur inattendue', 'error'); });
window.addEventListener('session-expired', () => { toast('Session expirée : reconnectez-vous', 'error'); renderNav(location.hash.slice(1)); });
route();
