// Validate configuration before the first registration or session is written.
function validateRuntime(env) {
  if (!env.DATABASE_URL || !env.JWT_SECRET || env.JWT_SECRET.trim().length < 32) {
    throw new Error('Configurá DATABASE_URL y JWT_SECRET de al menos 32 caracteres');
  }
  if (env.JWT_EXPIRES_IN && !/^[1-9]\d{0,7}(s|m|h|d|w)$/.test(env.JWT_EXPIRES_IN)) {
    throw new Error('JWT_EXPIRES_IN debe incluir una duración y su unidad, por ejemplo 7d');
  }
  const port = Number(env.PORT || 3001);
  if (!Number.isInteger(port) || port < 1 || port > 65535) throw new Error('PORT inválido');
  if (env.NODE_ENV === 'production') {
    if (/^CHANGE_ME/i.test(env.JWT_SECRET.trim())) throw new Error('Reemplazá el JWT_SECRET de ejemplo');
    const origins = (env.FRONTEND_URL || '').split(',').map(s => s.trim());
    for (const value of origins) {
      let url;
      try { url = new URL(value); } catch { /* handled below */ }
      if (!url || url.protocol !== 'https:' || value !== url.origin || value.includes('*')) {
        throw new Error('FRONTEND_URL debe contener orígenes HTTPS exactos separados por comas');
      }
    }
  }
  return port;
}
module.exports = { validateRuntime };
