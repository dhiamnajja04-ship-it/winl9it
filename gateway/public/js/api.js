/**
 * Appels à l'API, toujours par la gateway (même adresse que la page : pas de CORS).
 * Le token JWT est gardé dans sessionStorage : il disparaît quand on ferme l'onglet.
 * Le rôle lu dans le token sert seulement à l'affichage : c'est la gateway et les services qui décident.
 */
const TOKEN_KEY = 'winl9it-token';
const USER_KEY = 'winl9it-user';

const store = {
  get: (k) => { try { return sessionStorage.getItem(k); } catch (e) { return null; } },
  set: (k, v) => { try { sessionStorage.setItem(k, v); } catch (e) { /* stockage bloqué */ } },
  remove: (k) => { try { sessionStorage.removeItem(k); } catch (e) { /* stockage bloqué */ } },
};

/** Contenu d'un token { sub, role, exp } (sans vérifier la signature) */
function decode(token) {
  try {
    const part = token.split('.')[1].replace(/-/g, '+').replace(/_/g, '/');
    return JSON.parse(atob(part));
  } catch (e) {
    return null;
  }
}

export const session = {
  token() {
    const token = store.get(TOKEN_KEY);
    const claims = token && decode(token);
    if (!claims || claims.exp * 1000 < Date.now()) return null; // expiré : comme déconnecté
    return token;
  },
  /** Utilisateur connecté : { id, role, name, email } ou null */
  user() {
    const token = session.token();
    if (!token) return null;
    const { sub, role } = decode(token);
    let profile = {};
    try { profile = JSON.parse(store.get(USER_KEY) || '{}'); } catch (e) { /* profil illisible */ }
    return { id: sub, role, name: profile.name || sub, email: profile.email || '' };
  },
  isModerator: () => ['MODERATOR', 'ADMIN'].includes((session.user() || {}).role),
  isAdmin: () => (session.user() || {}).role === 'ADMIN',
  login(token, user) {
    store.set(TOKEN_KEY, token);
    store.set(USER_KEY, JSON.stringify({ name: user.name, email: user.email }));
  },
  logout() {
    store.remove(TOKEN_KEY);
    store.remove(USER_KEY);
  },
};

/** Erreur d'API : status HTTP + message du service */
export class ApiError extends Error {
  constructor(status, body) {
    const details = Array.isArray(body.errors) ? ` (${body.errors.join(', ')})` : '';
    // Service arrêté : une phrase claire à la place de « ECONNREFUSED » (le détail reste dans l'onglet Réseau)
    if ([502, 503, 504].includes(status)) body = { message: `Ce service est indisponible pour le moment. Réessayez dans un instant (erreur ${status}).` };
    super((body.message || `Erreur ${status}`) + details);
    this.status = status;
  }
}

/**
 * api('GET', '/api/lost-items') · api('POST', '/api/auth/login', { email, password })
 * form : un FormData (photo), envoyé tel quel en multipart/form-data
 */
export async function api(method, path, body, { form } = {}) {
  const headers = {};
  const token = session.token();
  if (token) headers.Authorization = `Bearer ${token}`;
  let payload;
  if (form) payload = form;
  else if (body !== undefined) {
    headers['Content-Type'] = 'application/json';
    payload = JSON.stringify(body);
  }
  // fetch échoue seulement si la gateway est injoignable ; sans ce catch, le message serait en anglais
  const res = await fetch(path, { method, headers, body: payload })
    .catch(() => { throw new Error('Connexion au site impossible. Vérifiez votre réseau, puis réessayez.'); });
  const data = await res.json().catch(() => ({}));
  if (res.status === 401 && token) {
    // Token refusé (expiré, ou secret changé) : on se déconnecte proprement
    session.logout();
    window.dispatchEvent(new Event('session-expired'));
  }
  if (!res.ok) throw new ApiError(res.status, data);
  return data;
}
