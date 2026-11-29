/**
 * Everything shown instead of the app when there's no active user:
 * loading, an inactive account, an expired session, or an unreachable server.
 */
export default function AuthGate({ status, reason, login, logout }) {
  if (status === 'loading') {
    return (
      <div className="auth-loading" role="status" aria-label="Loading">
        <div className="auth-spinner" />
      </div>
    );
  }

  let title;
  let body;
  let action;

  if (status === 'inactive') {
    title = reason === 'disabled' ? 'Access turned off' : 'Not invited yet';
    body = reason === 'disabled'
      ? 'Your TLDR Reader account has been turned off. Ask Bob if you think that’s a mistake.'
      : 'Your account isn’t active. Ask Bob for an invite.';
    action = <button className="auth-btn" onClick={logout}>Sign in with a different email</button>;
  } else if (status === 'signed-out') {
    title = 'Signed out';
    body = 'Your session has ended.';
    action = <button className="auth-btn" onClick={login}>Sign in</button>;
  } else {
    title = 'Can’t reach TLDR Reader';
    body = 'The server didn’t answer. Check your connection and try again.';
    action = <button className="auth-btn" onClick={login}>Try again</button>;
  }

  return (
    <div className="auth-screen">
      <div className="auth-card">
        <h1 className="auth-title">TLDR Reader</h1>
        <h2 className="auth-heading">{title}</h2>
        <p className="auth-subtitle">{body}</p>
        {action}
      </div>
    </div>
  );
}
