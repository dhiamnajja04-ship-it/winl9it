import { api, session } from '../api.js';
import { $, $$, act, ask, date, formValues, html, options, pager, raw, render } from '../ui.js';

/** Administration (ADMIN) : utilisateurs (rôle, compte actif, suppression) et rôles */
export async function admin(root, params, filters = {}, page = 1) {
  const query = new URLSearchParams({ ...filters, page, limit: 15 });
  for (const [key, value] of [...query]) if (!value) query.delete(key);
  const [users, roles] = await Promise.all([api('GET', `/api/users?${query}`), api('GET', '/api/roles')]);
  const roleNames = roles.data.map((r) => r.name);
  const me = session.user();

  render(root, html`<h1>Administration</h1>
    <p class="lead">Les comptes, leurs rôles et leurs droits.</p>
    <div class="card">
      <h2>Utilisateurs <span class="muted small">(${users.total})</span></h2>
      <form class="filters" id="filters">
        <div><label for="q">Recherche</label><input id="q" name="q" value="${filters.q || ''}" placeholder="Nom ou email" /></div>
        <div><label for="role">Rôle</label><select id="role" name="role">${options(['', ...roleNames], filters.role || '')}</select></div>
        <div><label for="active">Compte</label><select id="active" name="active"><option value="">Tous</option>
          <option value="true" ${filters.active === 'true' ? raw('selected') : ''}>Actif</option><option value="false" ${filters.active === 'false' ? raw('selected') : ''}>Désactivé</option></select></div>
        <button class="btn btn-primary">Filtrer</button>
      </form>
      <table class="stackable"><tr><th>Nom</th><th>Email</th><th>Rôle</th><th>Actif</th><th>Dernière connexion</th><th aria-label="Actions"></th></tr>
        ${users.data.map((u) => html`<tr><td><b>${u.name}</b></td><td data-label="Email">${u.email}</td>
          <td data-label="Rôle"><select data-role="${u._id}" aria-label="Rôle de ${u.name}" ${u._id === me.id ? raw('disabled') : ''}>${options(roleNames, u.role)}</select></td>
          <td data-label="Actif"><input type="checkbox" data-active="${u._id}" aria-label="Compte actif : ${u.name}" ${u.active ? raw('checked') : ''} ${u._id === me.id ? raw('disabled') : ''} /></td>
          <td data-label="Dernière connexion" class="small">${date(u.lastLoginAt)}</td>
          <td>${u._id === me.id ? html`<span class="muted small">vous</span>` : html`<button class="btn btn-sm btn-danger" data-delete="${u._id}" data-name="${u.name}">Supprimer</button>`}</td></tr>`)}
      </table>
      ${users.data.length ? '' : html`<div class="empty">Aucun compte ne correspond à cette recherche.</div>`}
      <div id="users-pager"></div>
    </div>
    <div class="card" style="margin-top:16px">
      <h2>Rôles</h2>
      <table class="stackable"><tr><th>Nom</th><th>Niveau</th><th>Description</th><th>Utilisateurs</th><th aria-label="Actions"></th></tr>
        ${roles.data.map((r) => html`<tr><td><b>${r.name}</b> ${r.system ? html`<span class="chip">système</span>` : ''}</td><td data-label="Niveau">${r.level}</td>
          <td data-label="Description" class="small">${r.description || ''}</td><td data-label="Utilisateurs">${r.users}</td>
          <td>${!r.system && r.users === 0 ? html`<button class="btn btn-sm btn-danger" data-role-delete="${r._id}">Supprimer</button>` : ''}</td></tr>`)}
      </table>
      <h3 style="margin-top:16px">Nouveau rôle</h3>
      <form id="new-role" class="filters">
        <div><label for="role-name">Nom</label><input id="role-name" name="name" required placeholder="SUPPORT" /></div>
        <div><label for="role-level">Niveau</label><select id="role-level" name="level">${options(['USER', 'MODERATOR', 'ADMIN'], 'USER')}</select></div>
        <div><label for="role-about">Description</label><input id="role-about" name="description" maxlength="200" /></div>
        <button class="btn btn-primary">Créer</button>
      </form>
    </div>`);

  const reload = () => admin(root, params, filters, page);
  $('#users-pager', root).append(pager(users.page, users.pages, (p) => admin(root, params, filters, p)));
  $('#filters', root).onsubmit = (e) => { e.preventDefault(); admin(root, params, formValues(e.target), 1); };
  $$('[data-role]', root).forEach((s) => { s.onchange = async () => {
    if (!await act(s, () => api('PUT', `/api/users/${s.dataset.role}`, { role: s.value }), `Rôle : ${s.value}`)) reload();
  }; });
  $$('[data-active]', root).forEach((c) => { c.onchange = async () => {
    if (!await act(c, () => api('PUT', `/api/users/${c.dataset.active}`, { active: c.checked }), c.checked ? 'Compte activé' : 'Compte désactivé')) reload();
  }; });
  $$('[data-delete]', root).forEach((b) => { b.onclick = async () => {
    if (await ask({ title: `Supprimer le compte de ${b.dataset.name} ?`, text: 'Cette action est définitive.', ok: 'Supprimer', danger: true }) !== null
      && await act(b, () => api('DELETE', `/api/users/${b.dataset.delete}`), 'Compte supprimé')) reload();
  }; });
  $$('[data-role-delete]', root).forEach((b) => { b.onclick = async () => {
    if (await act(b, () => api('DELETE', `/api/roles/${b.dataset.roleDelete}`), 'Rôle supprimé')) reload();
  }; });
  $('#new-role', root).onsubmit = async (e) => {
    e.preventDefault();
    if (await act(e.submitter, () => api('POST', '/api/roles', formValues(e.target)), 'Rôle créé')) reload();
  };
}
