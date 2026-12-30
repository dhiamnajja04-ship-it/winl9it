import { api, session } from '../api.js';
import { $, act, formValues, html, render, toast } from '../ui.js';

/** Après connexion : retour à la page demandée (?next=…), sinon l'accueil */
function done(params, data) {
  session.login(data.token, data.user);
  toast(`Bienvenue ${data.user.name}`, 'success');
  const next = params.query.get('next');
  location.hash = next && next.startsWith('/') ? `#${next}` : '#/';
}

export async function login(root, params) {
  render(root, html`
    <div class="card" style="max-width:420px;margin:30px auto">
      <h1>Connexion</h1>
      <p class="lead">Plus besoin de coller un token : la gateway reçoit celui du User Service.</p>
      <form id="f">
        <div class="field"><label for="email">Email</label><input id="email" name="email" type="email" required autocomplete="username" /></div>
        <div class="field"><label for="password">Mot de passe</label><input id="password" name="password" type="password" required autocomplete="current-password" /></div>
        <button class="btn btn-primary" style="width:100%">Se connecter</button>
      </form>
      <p class="small muted">Pas de compte ? <a href="#/inscription">Inscription</a></p>
    </div>`);
  $('#f', root).onsubmit = async (e) => {
    e.preventDefault();
    const data = await act(e.submitter, () => api('POST', '/api/auth/login', formValues(e.target)));
    if (data) done(params, data.data);
  };
}

export async function register(root, params) {
  render(root, html`
    <div class="card" style="max-width:420px;margin:30px auto">
      <h1>Inscription</h1>
      <p class="lead">Un compte gratuit pour publier vos annonces et suivre vos demandes.</p>
      <form id="f">
        <div class="field"><label for="name">Nom</label><input id="name" name="name" required minlength="2" maxlength="60" autocomplete="name" /></div>
        <div class="field"><label for="email">Email</label><input id="email" name="email" type="email" required autocomplete="email" /></div>
        <div class="field"><label for="password">Mot de passe</label><input id="password" name="password" type="password" required minlength="8" autocomplete="new-password" />
          <div class="hint">8 caractères minimum, au moins une lettre et un chiffre</div></div>
        <button class="btn btn-primary" style="width:100%">Créer mon compte</button>
      </form>
      <p class="small muted">Déjà inscrit ? <a href="#/connexion">Connexion</a></p>
    </div>`);
  $('#f', root).onsubmit = async (e) => {
    e.preventDefault();
    const data = await act(e.submitter, () => api('POST', '/api/auth/register', formValues(e.target)));
    if (data) done(params, data.data);
  };
}
