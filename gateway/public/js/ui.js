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
  setTimeout(() => el.remove(), 4500);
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
export const ICONS = { Accessoires: '👜', Clés: '🔑', Électronique: '📱', Documents: '📄', Vêtements: '🧥', Portefeuille: '👛', Autre: '📦' };

// Couleur du badge selon le statut (annonces, correspondances, demandes)
const COLORS = {
  OUVERTE: 'b-blue', ARCHIVÉE: '', FERMÉE: 'b-teal',
  PROPOSÉ: 'b-blue', CONFIRMÉ: 'b-violet', REJETÉ: 'b-red', RESTITUÉ: 'b-teal',
  EN_ATTENTE: 'b-amber', APPROUVÉE: 'b-violet', REFUSÉE: 'b-red', RESTITUÉE: 'b-teal',
};
export const badge = (status) => html`<span class="badge ${COLORS[status] || ''}">${String(status).replace('_', ' ')}</span>`;

export const options = (values, selected) =>
  values.map((v) => html`<option value="${v}" ${v === selected ? raw('selected') : ''}>${v || 'Tous'}</option>`);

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
