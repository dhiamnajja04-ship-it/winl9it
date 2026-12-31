import { PATHS } from './icons.js';

/**
 * Petits outils d'affichage, sans framework.
 * html`...` : toute valeur insérée est ÉCHAPPÉE (un titre « <script> » s'affiche comme du texte, il ne s'exécute pas).
 * Seul raw(...) insère du HTML tel quel : on ne l'utilise que pour du HTML écrit par nous.
 */
class Raw {
  constructor(text) { this.text = text; }
  toString() { return this.text; }
}
export const raw = (text) => new Raw(text);

const ESCAPES = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
export const escapeHtml = (value) => String(value ?? '').replace(/[&<>"']/g, (c) => ESCAPES[c]);
const insert = (v) => (v instanceof Raw ? v.text : Array.isArray(v) ? v.map(insert).join('') : escapeHtml(v));

export function html(strings, ...values) {
  return raw(strings.reduce((out, s, i) => out + s + (i < values.length ? insert(values[i]) : ''), ''));
}

/** Icône dessinée, de la couleur du texte autour. C'est du HTML écrit par nous : raw() est permis. */
export const icon = (name) => raw(`<svg class="i" viewBox="0 0 24 24" aria-hidden="true"><path d="${PATHS[name] || PATHS.Autre}"/></svg>`);
/** Une icône par catégorie d'objet */
export const ICONS = Object.fromEntries(['Accessoires', 'Clés', 'Électronique', 'Documents', 'Vêtements', 'Portefeuille', 'Autre'].map((c) => [c, icon(c)]));

export const $ = (selector, root = document) => root.querySelector(selector);
export const $$ = (selector, root = document) => [...root.querySelectorAll(selector)];
export const render = (el, content) => { el.innerHTML = String(content); };

/** Message temporaire en bas à droite */
export function toast(message, type = 'info') {
  const el = document.createElement('div');
  el.className = `toast ${type}`;
  el.textContent = message;
  const box = $('#toasts');
  while (box.children.length >= 3) box.firstChild.remove(); // 3 messages à la fois au plus
  box.append(el);
  setTimeout(() => el.remove(), type === 'error' ? 8000 : 4500); // une erreur reste plus longtemps : il faut le temps de la lire
}

/** Exécute une action sur un bouton (désactivé pendant l'appel) ; affiche l'erreur éventuelle */
export async function act(button, fn, success) {
  if (button) button.disabled = true;
  try {
    const result = await fn();
    if (success) toast(success, 'success');
    return result;
  } catch (err) {
    toast(err.message, 'error');
    return null;
  } finally {
    if (button) button.disabled = false;
  }
}

export const formValues = (form) => Object.fromEntries(new FormData(form));
export const isObjectId = (id) => /^[0-9a-f]{24}$/i.test(String(id));
export const date = (d) => (d ? new Date(d).toLocaleDateString('fr-FR', { day: 'numeric', month: 'short', year: 'numeric' }) : '—');
export const dateTime = (d) => (d ? new Date(d).toLocaleString('fr-FR', { dateStyle: 'medium', timeStyle: 'short' }) : '—');
export const today = () => new Date().toISOString().slice(0, 10);

export const CATEGORIES = ['Accessoires', 'Clés', 'Électronique', 'Documents', 'Vêtements', 'Portefeuille', 'Autre'];

// Couleur et mot affiché pour chaque statut (annonces, correspondances, demandes).
// Seul l'AFFICHAGE change : les valeurs envoyées à l'API restent OUVERTE, EN_ATTENTE…
const STATUS = {
  OUVERTE: ['b-blue', 'Ouverte'], ARCHIVÉE: ['', 'Archivée'], FERMÉE: ['b-teal', 'Fermée'],
  PROPOSÉ: ['b-blue', 'À vérifier'], CONFIRMÉ: ['b-teal', 'Confirmé'], REJETÉ: ['b-red', 'Écarté'], RESTITUÉ: ['b-teal', 'Restitué'],
  EN_ATTENTE: ['b-amber', 'En attente'], APPROUVÉE: ['b-teal', 'Approuvée'], REFUSÉE: ['b-red', 'Refusée'], RESTITUÉE: ['b-teal', 'Objet remis'],
};
/** Nom affiché de chaque rôle */
export const ROLE_NAMES = { USER: 'Utilisateur', MODERATOR: 'Modérateur', ADMIN: 'Administrateur' };
export const label = (status) => (STATUS[status] ? STATUS[status][1] : String(status));
export const badge = (status) => html`<span class="badge ${STATUS[status] ? STATUS[status][0] : ''}">${label(status)}</span>`;
/** Étiquette « Perdu » (corail) ou « Retrouvé » (vert) : le mot est toujours écrit, la couleur seule ne suffit pas */
export const kindTag = (kind) => html`<span class="kind ${kind}">${kind === 'lost' ? 'Perdu' : 'Retrouvé'}</span>`;

/**
 * Où en est la restitution : 4 points reliés. done = nombre d'étapes faites ; refused = la vérification a échoué.
 */
export function progress(done, refused = false) {
  const state = (i) => (i < done ? 'done' : i > done ? '' : refused ? 'refused' : 'now');
  return html`<ol class="progress">${['Trouvé', 'Demandé', refused ? 'Refusé' : 'Vérifié', 'Remis'].map((step, i) => html`<li class="${state(i)}">${step}</li>`)}</ol>`;
}

/**
 * Fenêtre du site, à la place de prompt() et confirm().
 * Renvoie le texte saisi ('' s'il n'y a pas de champ), ou null si la personne annule : dans ce cas, on ne fait rien.
 */
export function ask({ title, text = '', field = '', ok = 'Confirmer', danger = false }) {
  const box = document.createElement('dialog');
  box.setAttribute('aria-labelledby', 'ask-title');
  render(box, html`<form method="dialog"><h2 id="ask-title">${title}</h2>${text ? html`<p class="muted">${text}</p>` : ''}
    ${field ? html`<div class="field"><label for="ask-text">${field}</label><textarea id="ask-text" maxlength="300"></textarea></div>` : ''}
    <div class="row end"><button type="button" class="btn" value="no">Annuler</button>
      <button class="btn ${danger ? 'btn-danger' : 'btn-primary'}" value="yes">${ok}</button></div></form>`);
  document.body.append(box);
  $('[value=no]', box).onclick = () => box.close('no');
  return new Promise((resolve) => {
    // « close » arrive dans tous les cas : bouton, touche Entrée ou Échap (returnValue reste vide avec Échap)
    box.addEventListener('close', () => {
      const answer = box.returnValue === 'yes' ? (field ? $('#ask-text', box).value.trim() : '') : null;
      box.remove();
      resolve(answer);
    });
    box.showModal();
  });
}

/** Distance entre deux positions, en kilomètres (formule de haversine, la même que dans le Matching Service) */
export function distanceKm(a, b) {
  const rad = (deg) => (deg * Math.PI) / 180;
  const h = Math.sin(rad(b.lat - a.lat) / 2) ** 2
    + Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(rad(b.lng - a.lng) / 2) ** 2;
  return 2 * 6371 * Math.asin(Math.sqrt(h));
}

/** Choix d'une liste ; la valeur vide s'affiche « Tous » (ou « Toutes » : paramètre all) */
export const options = (values, selected, all = 'Tous') =>
  values.map((v) => html`<option value="${v}" ${v === selected ? raw('selected') : ''}>${v || all}</option>`);

/** Boutons « précédente / suivante » d'une liste paginée */
export function pager(page, pages, onPage) {
  const el = document.createElement('div');
  el.className = 'pager';
  if (pages <= 1) return el;
  render(el, html`<button class="btn btn-sm" ${page <= 1 ? raw('disabled') : ''} data-p="${page - 1}">← Précédente</button>
    <span class="muted small">Page ${page} / ${pages}</span>
    <button class="btn btn-sm" ${page >= pages ? raw('disabled') : ''} data-p="${page + 1}">Suivante →</button>`);
  el.addEventListener('click', (e) => { if (e.target.dataset.p) onPage(Number(e.target.dataset.p)); });
  return el;
}
