import { api } from '../api.js';
import { $, $$, act, dateTime, html, pager, render } from '../ui.js';

// Le badge de la barre du haut (main.js) se met à jour quand cet événement est envoyé
const refreshBadge = () => window.dispatchEvent(new Event('notifications-changed'));

const ICON = { CORRESPONDANCE: '🔎', DEMANDE_APPROUVÉE: '✅', DEMANDE_REFUSÉE: '❌' };

/** Page d'arrivée d'une notification */
const target = (n) => (n.type === 'CORRESPONDANCE' && n.link.matchId ? `#/correspondance/${n.link.matchId}` : '#/demandes');

/** Mes notifications : chacun ne voit que les siennes (le service filtre sur l'utilisateur du token) */
export async function notifications(root, params, filter = '', page = 1) {
  const res = await api('GET', `/api/notifications?${new URLSearchParams({ ...(filter ? { read: filter } : {}), page, limit: 15 })}`);
  render(root, html`<div class="row"><h1>Notifications</h1><span class="spacer"></span>
      <button class="btn btn-sm" id="read-all" ${res.unread ? '' : 'disabled'}>Tout marquer lu</button></div>
    <p class="lead">${res.unread} non lue(s) sur ${res.total}.</p>
    <div class="tabs">${[['', 'Toutes'], ['false', 'Non lues'], ['true', 'Lues']].map(([v, l]) =>
      html`<button class="btn btn-sm ${v === filter ? 'active' : ''}" data-filter="${v}">${l}</button>`)}</div>
    ${res.data.length ? html`<div class="stack">${res.data.map((n) => html`<div class="card notif ${n.read ? '' : 'unread'}">
      <div class="icon">${ICON[n.type]}</div>
      <div style="flex:1"><b>${n.title}</b> <span class="muted small">· ${dateTime(n.createdAt)}</span><div>${n.message}</div></div>
      <div class="row"><button class="btn btn-sm btn-soft" data-open="${n._id}" data-href="${target(n)}">Ouvrir</button>
        <button class="btn btn-sm" data-read="${n._id}" data-value="${!n.read}">${n.read ? 'Non lue' : 'Lue'}</button>
        <button class="btn btn-sm" data-delete="${n._id}" title="Supprimer">✕</button></div></div>`)}</div>`
    : html`<div class="card empty">Aucune notification</div>`}`);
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
