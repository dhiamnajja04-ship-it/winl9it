import { api, session } from '../api.js';
import { $, act, dateTime, formValues, html, render, ROLE_NAMES } from '../ui.js';

/** Mon profil : nom, mot de passe (avec l'actuel) */
export async function profile(root) {
  let me;
  try {
    me = (await api('GET', '/api/users/me')).data;
  } catch (err) {
    // Token de test (npm run token) : il ne correspond à aucun compte du User Service
    return render(root, html`<div class="card empty"><h2>Profil indisponible</h2><p>${err.message}</p></div>`);
  }
  render(root, html`<h1>Mon profil</h1>
    <div class="grid grid-2">
      <div class="card stack">
        <h2>${me.name}</h2>
        <p class="muted">${me.email}<br />Rôle : <b>${ROLE_NAMES[me.role] || me.role}</b><br />Inscrit le ${dateTime(me.createdAt)}<br />
          Dernière connexion : ${dateTime(me.lastLoginAt)}</p>
        <p class="row"><a href="#/mes-annonces">Mes annonces</a>${session.isAdmin() ? html`<a href="#/admin">Administration</a>` : ''}</p>
        <form id="name"><div class="field"><label for="name-field">Nom</label><input id="name-field" name="name" value="${me.name}" required minlength="2" maxlength="60" /></div>
          <button class="btn btn-primary">Enregistrer</button></form>
      </div>
      <div class="card stack">
        <h2>Mot de passe</h2>
        <form id="password">
          <div class="field"><label for="current">Mot de passe actuel</label><input id="current" type="password" name="currentPassword" required autocomplete="current-password" /></div>
          <div class="field"><label for="new">Nouveau mot de passe</label><input id="new" type="password" name="password" required minlength="8" autocomplete="new-password" />
            <div class="hint">8 caractères minimum, au moins une lettre et un chiffre.</div></div>
          <button class="btn btn-primary">Changer le mot de passe</button>
        </form>
      </div>
    </div>`);
  $('#name', root).onsubmit = async (e) => {
    e.preventDefault();
    const res = await act(e.submitter, () => api('PUT', '/api/users/me', formValues(e.target)), 'Nom modifié');
    if (res) { session.login(session.token(), res.data); location.reload(); } // nouveau nom dans la barre du haut
  };
  $('#password', root).onsubmit = async (e) => {
    e.preventDefault();
    if (await act(e.submitter, () => api('PUT', '/api/users/me', formValues(e.target)), 'Mot de passe changé')) e.target.reset();
  };
}
