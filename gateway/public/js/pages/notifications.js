import { api } from '../api.js';
import { $, $$, act, dateTime, html, icon, pager, raw, render } from '../ui.js';

// Le badge de la barre du haut (main.js) se met à jour quand cet événement est envoyé
const refreshBadge = () => window.dispatchEvent(new Event('notifications-changed'));

const ICON = { CORRESPONDANCE: 'search', DEMANDE_APPROUVÉE: 'check', DEMANDE_REFUSÉE: 'cross', RENDEZ_VOUS: 'pin' };

/** Page d'arrivée d'une notification */
function target(n) {
  if (n.type === 'CORRESPONDANCE' && n.link.matchId) return `#/correspondance/${n.link.matchId}`;
  if (n.type === 'RENDEZ_VOUS' && n.link.requestId) return `#/messages/${n.link.requestId}`; // la personne qui a trouvé l'objet
  return '#/demandes';
}

/** Mes notifications : chacun ne voit que les siennes (le service filtre sur l'utilisateur du token) */
export async function notifications(root, params, filter = '', page = 1) {
  const res = await api('GET', `/api/notifications?${new URLSearchParams({ ...(filter ? { read: filter } : {}), page, limit: 15 })}`);
  render(root, html`<div class="row"><h1>Notifications</h1><span class="spacer"></span>
      <button class="btn btn-sm" id="read-all" ${res.unread ? '' : raw('disabled')}>Tout marquer comme lu</button></div>
    <p class="lead">${res.unread} non ${res.unread > 1 ? 'lues' : 'lue'} sur ${res.total}.</p>
    <div class="tabs">${[['', 'Toutes'], ['false', 'Non lues'], ['true', 'Lues']].map(([v, l]) =>
      html`<button class="btn btn-sm ${v === filter ? 'active' : ''}" aria-pressed="${v === filter}" data-filter="${v}">${l}</button>`)}</div>
    ${res.data.length ? html`<div class="stack">${res.data.map((n) => html`<div class="card notif ${n.read ? '' : 'unread'}">
      <div class="icon">${icon(ICON[n.type] || 'bell')}</div>
      <div class="notif-text"><b>${n.title}</b> <span class="muted small">· ${dateTime(n.createdAt)}</span><div>${n.message}</div></div>
      <div class="row"><button class="btn btn-sm btn-soft" data-open="${n._id}" data-href="${target(n)}">Ouvrir</button>
        <button class="btn btn-sm" data-read="${n._id}" data-value="${!n.read}">${n.read ? 'Marquer comme non lue' : 'Marquer comme lue'}</button>
        <button class="btn btn-sm" data-delete="${n._id}" title="Supprimer" aria-label="Supprimer">${icon('cross')}</button></div></div>`)}</div>`
    : html`<div class="card empty">${filter ? 'Aucune notification dans cette liste.' : 'Aucune notification. Vous en recevrez une dès qu\'une annonce ressemble à la vôtre.'}</div>`}`);
  root.append(pager(res.page, res.pages, (p) => notifications(root, params, filter, p)));

  const reload = () => { refreshBadge(); notifications(root, params, filter, page); };
  $$('[data-filter]', root).forEach((b) => { b.onclick = () => notifications(root, params, b.dataset.filter, 1); });
  $('#read-all', root).onclick = async (e) => { if (await act(e.target, () => api('PATCH', '/api/notifications/read-all'))) reload(); };
  $$('[data-read]', root).forEach((b) => { b.onclick = async () => {
    if (await act(b, () => api('PATCH', `/api/notifications/${b.dataset.read}/read`, { read: b.dataset.value === 'true' }))) reload();
  }; });
  $$('[data-delete]', root).forEach((b) => { b.onclick = async () => {
    if (await act(b, () => api('DELETE', `/api/notifications/${b.dataset.delete}`))) reload();
  }; });
  $$('[data-open]', root).forEach((b) => { b.onclick = async () => {
    await act(b, () => api('PATCH', `/api/notifications/${b.dataset.open}/read`, { read: true }));
    refreshBadge();
    location.hash = b.dataset.href;
  }; });
}
