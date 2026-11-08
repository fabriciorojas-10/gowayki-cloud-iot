// Instancia dedicada: no reemplazar settings.js existente sin revisar diferencias.
if (!process.env.NODE_RED_ADMIN_HASH || !process.env.NODE_RED_CREDENTIAL_SECRET) {
  throw new Error('Configura NODE_RED_ADMIN_HASH y NODE_RED_CREDENTIAL_SECRET');
}
module.exports = {
  uiHost: '127.0.0.1',
  uiPort: 1880,
  httpAdminRoot: '/admin',
  httpNodeRoot: '/',
  ui: { path: 'ui' },
  flowFile: 'flows.json',
  credentialSecret: process.env.NODE_RED_CREDENTIAL_SECRET,
  adminAuth: {
    type: 'credentials',
    users: [{ username: process.env.NODE_RED_ADMIN_USER || 'admin',
      password: process.env.NODE_RED_ADMIN_HASH, permissions: '*' }]
  }
};
