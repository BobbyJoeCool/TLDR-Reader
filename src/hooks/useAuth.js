import { useState, useEffect } from 'react';

/**
 * Who's signed in, from the app's own API.
 *
 * Sign-in itself happens before the app loads: Cloudflare Access shows its
 * login page (Google, an emailed PIN, or a passkey) in front of the whole site. By the
 * time this runs, the request already carries Access's token, and /api/me
 * says whether that email is an active user of the app.
 *
 * status:
 *   'loading'    request in flight
 *   'signed-in'  `user` is { email, displayName, role }
 *   'inactive'   signed in to Access, but not invited / disabled (403);
 *                `reason` is 'not-invited' or 'disabled'
 *   'signed-out' no valid Access session (401), e.g. it expired
 *   'error'      the server couldn't be reached or failed
 */
export function useAuth() {
  const [state, setState] = useState({ status: 'loading', user: null, reason: null });

  useEffect(() => {
    let cancelled = false;
    fetch('/api/me', { headers: { Accept: 'application/json' } })
      .then(async (r) => {
        if (r.ok) return { status: 'signed-in', user: await r.json(), reason: null };
        if (r.status === 401) return { status: 'signed-out', user: null, reason: null };
        if (r.status === 403) {
          const body = await r.json().catch(() => ({}));
          return { status: 'inactive', user: null, reason: body.error ?? 'not-invited' };
        }
        return { status: 'error', user: null, reason: `HTTP ${r.status}` };
      })
      .catch(() => ({ status: 'error', user: null, reason: 'network' }))
      .then((next) => { if (!cancelled) setState(next); });
    return () => { cancelled = true; };
  }, []);

  // Reloading sends the browser back through Cloudflare Access, which shows
  // its login page when the session is gone.
  const login = () => { window.location.assign('/'); };

  // Ends the Cloudflare Access session for this app.
  const logout = () => { window.location.assign('/cdn-cgi/access/logout'); };

  return { ...state, login, logout };
}
