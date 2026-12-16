/** Return display text, never raw credentials or uninterpreted remote URLs. */
export function displayGitRemote(raw: string | null): string | null {
  const value = raw?.trim();
  if (!value || /[\x00-\x1f\x7f]/u.test(value)) return null;

  if (/^(?:https?|ssh|git):\/\//iu.test(value)) {
    try {
      const url = new URL(value);
      return url.hostname
        ? `${url.protocol}//${url.host}${url.pathname}`
        : null;
    } catch {
      return null;
    }
  }

  // SCP-style remotes are not URLs. Accept only the standard host:path form.
  if (/^[A-Za-z]:[\\/]/u.test(value)) return null;
  const scp = /^(?:[\w.-]+@)?(\[[0-9a-f:]+\]|[\w.-]+):([^\s:@?#\\]+)$/iu.exec(
    value,
  );
  return scp ? `${scp[1]}:${scp[2]}` : null;
}
