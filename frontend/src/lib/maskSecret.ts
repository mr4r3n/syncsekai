/**
 * Hides a private token on screen (someone may be sharing it): keeps the
 * readable prefix (usr_live_, whk_live_) and the last 4 characters, with a
 * fixed number of asterisks so the length does not leak either.
 */
export function maskSecret(value: string): string {
  const prefix = value.match(/^[a-z]+_(?:live_|test_)?/i)?.[0] ?? '';
  const rest = value.slice(prefix.length);
  const tail = rest.length > 12 ? rest.slice(-4) : '';
  return `${prefix}************${tail}`;
}

/** Same for a webhook URL: only the token after /webhook/ is hidden. */
export function maskWebhookUrl(url: string): string {
  const at = url.lastIndexOf('/webhook/');
  if (at === -1) return url;
  const start = at + '/webhook/'.length;
  return url.slice(0, start) + maskSecret(url.slice(start));
}
