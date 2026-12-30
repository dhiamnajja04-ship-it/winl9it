import { api, session } from '../api.js';
import { $$, act, badge, dateTime, html, pager, render } from '../ui.js';
import { fetchItem } from './items.js';

/** Historique d'une demande (entité VerificationStatus) */
async function history(id) {
  const { data } = await api('GET', `/api/verifications/${id}/history`);
  return html`<ul class="timeline">${data.map((h) => html`<li><b>${h.from ? `${h.from} → ` : ''}${h.to}</b>
    <span class="muted small">${dateTime(h.createdAt)} · ${h.role || ''} ${h.by}</span><br /><span class="small">${h.comment || ''}</span></li>`)}</ul>`;
}

/**
 * Demandes de restitution.
 * USER : ses demandes (modifier la preuve ou supprimer tant qu'elle est EN_ATTENTE).
 * MODERATOR / ADMIN : file de modération ; la preuve est affichée à côté du DÉTAIL SECRET de l'objet retrouvé.
 */
export async function requests(root, params, status = session.isModerator() ? 'EN_ATTENTE' : '', page = 1) {
  const moderator = session.isModerator();
  const query = new URLSearchParams({ ...(status ? { status } : {}), page, limit: 10 });
  const res = await api('GET', `/api/verifications?${query}`);
  // Pour le modérateur : les deux annonces de chaque demande (avec le détail secret de l'objet retrouvé)
  const items = await Promise.all(res.data.map(async (r) => ({
    lost: await fetchItem('lost', r.lostItemId),
    found: moderator ? await fetchItem('found', r.foundItemId) : null,
  })));

  const card = (r, { lost, found }) => html`<div class="card stack">
    <div class="row">${badge(r.status)}<b>${lost ? lost.title : r.lostItemId}</b><span class="spacer"></span>
      <span class="muted small">Demande du ${dateTime(r.createdAt)}</span><a class="btn btn-sm" href="#/correspondance/${r.matchId}">Correspondance</a></div>
    <div class="grid grid-2">
      <div><label>Preuve du demandeur ${moderator ? html`<span class="mono">(${r.requesterId})</span>` : ''}</label>
        ${r.status === 'EN_ATTENTE' && !moderator ? html`<textarea data-proof="${r._id}">${r.proof}</textarea>` : html`<p>${r.proof}</p>`}</div>
      ${moderator ? html`<div><label>Détail secret de l'objet retrouvé</label>
        <div class="secret">${found && found.secretDetail ? found.secretDetail : 'Annonce retrouvée introuvable'}</div></div>` : ''}
    </div>
    ${r.decisionComment ? html`<div class="muted small">Décision : ${r.decisionComment}</div>` : ''}
    <div class="row">
      ${!moderator && r.status === 'EN_ATTENTE' ? html`<button class="btn btn-sm" data-save="${r._id}">Enregistrer la preuve</button>
        <button class="btn btn-sm btn-danger" data-delete="${r._id}">Supprimer</button>` : ''}
      ${moderator && r.status === 'EN_ATTENTE' ? html`<button class="btn btn-sm btn-success" data-decide="APPROUVÉE" data-id="${r._id}">Approuver</button>
        <button class="btn btn-sm btn-danger" data-decide="REFUSÉE" data-id="${r._id}">Refuser</button>` : ''}
      ${moderator && r.status === 'APPROUVÉE' ? html`<button class="btn btn-sm btn-primary" data-decide="RESTITUÉE" data-id="${r._id}">Objet remis</button>` : ''}
      <span class="spacer"></span><button class="btn btn-sm" data-history="${r._id}">Historique</button>
    </div>
    <div data-history-box="${r._id}"></div></div>`;

  const tabs = moderator ? ['EN_ATTENTE', 'APPROUVÉE', 'REFUSÉE', 'RESTITUÉE', ''] : [];
  render(root, html`<h1>${moderator ? 'Modération des demandes' : 'Mes demandes de restitution'}</h1>
    <p class="lead">${moderator ? 'Comparez la preuve au détail secret, puis approuvez ou refusez (la raison est obligatoire).'
      : 'Pour faire une demande, ouvrez une correspondance de votre objet perdu.'}</p>
    ${tabs.length ? html`<div class="tabs">${tabs.map((s) => html`<button class="btn btn-sm ${s === status ? 'active' : ''}" data-tab="${s}">${s ? s.replace('_', ' ') : 'Toutes'}</button>`)}</div>` : ''}
    ${res.data.length ? html`<div class="stack">${res.data.map((r, i) => card(r, items[i]))}</div>` : html`<div class="card empty">Aucune demande</div>`}`);
  root.append(pager(res.page, res.pages, (p) => requests(root, params, status, p)));

  const reload = () => requests(root, params, status, page);
  $$('[data-tab]', root).forEach((b) => { b.onclick = () => requests(root, params, b.dataset.tab, 1); });
  $$('[data-history]', root).forEach((b) => { b.onclick = async () => {
    const box = root.querySelector(`[data-history-box="${b.dataset.history}"]`);
    const content = await act(b, () => history(b.dataset.history));
    if (content) render(box, content);
  }; });
  $$('[data-save]', root).forEach((b) => { b.onclick = async () => {
    const proof = root.querySelector(`[data-proof="${b.dataset.save}"]`).value;
    if (await act(b, () => api('PUT', `/api/verifications/${b.dataset.save}`, { proof }), 'Preuve enregistrée')) reload();
  }; });
  $$('[data-delete]', root).forEach((b) => { b.onclick = async () => {
    if (confirm('Supprimer cette demande ?') && await act(b, () => api('DELETE', `/api/verifications/${b.dataset.delete}`), 'Demande supprimée')) reload();
  }; });
  $$('[data-decide]', root).forEach((b) => { b.onclick = async () => {
    const decision = b.dataset.decide;
    const comment = decision === 'REFUSÉE' ? prompt('Raison du refus (obligatoire)') : prompt('Commentaire (facultatif)', '');
    if (comment === null) return;
    if (await act(b, () => api('PATCH', `/api/verifications/${b.dataset.id}/status`, { status: decision, comment }), `Demande ${decision}`)) reload();
  }; });
}
