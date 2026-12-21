// Tiny cookie-jar API client built on global fetch. One instance = one logged-in session.
function createApi(baseUrl) {
  let cookie = '';
  const call = async (method, path, body) => {
    const res = await fetch(`${baseUrl}/api${path}`, {
      method,
      headers: { 'Content-Type': 'application/json', ...(cookie ? { cookie } : {}) },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    const set = res.headers.getSetCookie ? res.headers.getSetCookie() : [];
    if (set.length) cookie = set.map((c) => c.split(';')[0]).join('; ');
    let json = null;
    try { json = await res.json(); } catch { /* empty body */ }
    return { status: res.status, json };
  };
  return {
    call,
    get: (p) => call('GET', p),
    post: (p, b) => call('POST', p, b ?? {}),
    put: (p, b) => call('PUT', p, b),
    patch: (p, b) => call('PATCH', p, b),
    del: (p) => call('DELETE', p),
    async login(email, password) {
      const r = await call('POST', '/auth/login', { email, password });
      if (r.status !== 200) throw new Error(`API login failed for ${email}: ${r.status}`);
      return r.json.user;
    },
  };
}
module.exports = { createApi };
