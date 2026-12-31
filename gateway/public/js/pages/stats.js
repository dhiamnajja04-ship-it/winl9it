import { api, session } from '../api.js';
import { CATEGORIES, html, label, render } from '../ui.js';

/**
 * Statistiques. Les services comptent déjà : cette page ne fait que lire leurs totaux.
 * Aucun nom, aucun email, aucun détail secret. Un service éteint donne « Indisponible », le reste s'affiche.
 */
const total = (path, params = {}) => api('GET', `${path}?${new URLSearchParams({ ...params, limit: 1 })}`).then((r) => r.total).catch(() => null);
const read = (path) => api('GET', path).then((r) => r.data).catch(() => null);

/** Un chiffre important, avec une phrase qui dit ce qu'il compte */
const figure = (name, value, note = '') => html`<div class="card figure"><span>${name}</span>
  <strong class="${value === null ? 'missing' : ''}">${value === null ? 'Indisponible' : value}</strong><span class="small">${note}</span></div>`;

/** Une barre : sa longueur est proportionnelle à la plus grande valeur du graphique (l'axe commence à 0) */
const bar = (color, value, max) => html`<div class="chart-bar"><i class="${color}" style="width:${max ? (value / max) * 85 : 0}%"></i>${value ?? '?'}</div>`;

export async function stats(root) {
  const moderator = session.isModerator();
  const [lost, found, matches, byCategory] = await Promise.all([
    total('/api/lost-items'), total('/api/found-items'), read('/api/matches/stats'),
    Promise.all(CATEGORIES.map(async (category) => ({
      category, lost: await total('/api/lost-items', { category }), found: await total('/api/found-items', { category }),
    }))),
  ]);
  const [waiting, feedbacks, accounts] = moderator ? await Promise.all([
    total('/api/verifications', { status: 'EN_ATTENTE' }), read('/api/feedbacks/stats'), session.isAdmin() ? total('/api/users') : null,
  ]) : [];

  const returned = matches && (matches.parStatut['RESTITUÉ'] || 0);
  const maxCategory = Math.max(0, ...byCategory.flatMap((c) => [c.lost, c.found]));
  const statuses = matches ? ['PROPOSÉ', 'CONFIRMÉ', 'RESTITUÉ', 'REJETÉ'].map((s) => [label(s), matches.parStatut[s] || 0]) : [];
  const maxStatus = Math.max(0, ...statuses.map(([, n]) => n));

  render(root, html`<h1>Statistiques</h1>
    <p class="lead">Ce que WinL9it a compté jusqu'ici.</p>
    <div class="figures">
      ${figure('Objets perdus', lost, 'annonces publiées')}
      ${figure('Objets retrouvés', found, 'annonces publiées')}
      ${figure('Objets rendus', matches && returned, 'remis à leur propriétaire')}
      ${figure('Taux de restitution', matches && `${matches.tauxRestitution} %`, matches ? `${returned} sur ${matches.total} correspondances` : '')}
    </div>
    ${moderator ? html`<h2 class="section">Pour les modérateurs</h2><div class="figures">
      ${figure('Demandes à traiter', waiting, 'en attente d\'une décision')}
      ${figure('Avis positifs', feedbacks && (feedbacks.total < 3 ? '–' : `${feedbacks.tauxPrecision} %`), feedbacks ? `${feedbacks.total} avis reçus${feedbacks.total < 3 ? ', pas assez pour un taux' : ''}` : '')}
      ${figure('Score moyen', matches && (matches.total ? Math.round(matches.scoreMoyen) : 0), 'sur 100, toutes les correspondances')}
      ${session.isAdmin() ? figure('Comptes', accounts, 'utilisateurs inscrits') : ''}</div>` : ''}
    <div class="grid grid-2 gap-top">
      <section class="card"><h2>Annonces par catégorie</h2>
        <div class="legend"><span class="lost">Perdus</span><span class="found">Retrouvés</span></div>
        ${byCategory.map((c) => html`<div class="chart-row"><span>${c.category}</span><div>${bar('lost', c.lost, maxCategory)}${bar('found', c.found, maxCategory)}</div></div>`)}
        <details><summary>Voir le tableau</summary><table><tr><th>Catégorie</th><th>Perdus</th><th>Retrouvés</th></tr>
          ${byCategory.map((c) => html`<tr><td>${c.category}</td><td>${c.lost ?? '?'}</td><td>${c.found ?? '?'}</td></tr>`)}</table></details></section>
      <section class="card"><h2>Où en sont les correspondances</h2>
        ${!matches ? html`<p class="muted">Indisponible</p>` : !matches.total ? html`<p class="muted">Pas encore de correspondance.</p>`
    : html`${statuses.map(([name, n]) => html`<div class="chart-row"><span>${name}</span><div>${bar('all', n, maxStatus)}</div></div>`)}
        <details><summary>Voir le tableau</summary><table><tr><th>Statut</th><th>Correspondances</th></tr>
          ${statuses.map(([name, n]) => html`<tr><td>${name}</td><td>${n}</td></tr>`)}</table></details>`}</section>
    </div>`);
}
