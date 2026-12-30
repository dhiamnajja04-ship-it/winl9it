import { api } from '../api.js';
import { html, render } from '../ui.js';

// Documentation Swagger de chaque service, à travers la gateway (/docs/<nom>/ → /api-docs du service)
const DOCS = [
  ['users', 'User Service', 'Inscription, connexion, utilisateurs, rôles'],
  ['lost-items', 'Lost Item Service', 'Objets perdus, photos'],
  ['found-items', 'Found Item Service', 'Objets retrouvés, photos, détail secret'],
  ['matches', 'Matching Service', 'Correspondances, avis, publications'],
  ['verifications', 'Verification Service', 'Demandes de restitution'],
  ['notifications', 'Notification Service', 'Notifications'],
];

/** Documentation des API + état des services (instances saines vues par Consul) */
export async function docs(root) {
  const health = await api('GET', '/health').catch(() => ({ services: {} }));
  const service = { users: 'user-service', 'lost-items': 'lost-item-service', 'found-items': 'found-item-service',
    matches: 'matching-service', verifications: 'verification-service', notifications: 'notification-service' };
  render(root, html`<h1>Documentation des API</h1>
    <p class="lead">Chaque service a sa documentation Swagger, servie à travers la gateway (bouton « Authorize » : coller un token).</p>
    <div class="grid grid-items">${DOCS.map(([key, name, about]) => {
      const n = health.services[service[key]] || 0;
      return html`<a class="card" style="text-decoration:none;color:inherit" href="/docs/${key}/" target="_blank">
        <span class="badge ${n ? 'b-teal' : 'b-red'}">${n ? `${n} instance(s) saine(s)` : 'indisponible'}</span>
        <h3 style="margin-top:8px">${name}</h3><p class="muted small">${about}</p></a>`;
    })}</div>`);
}
