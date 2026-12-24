// Locks in words.
const people = (n) => (n === 1 ? '1 person' : `${n} people`);
/** What a lock asks for, in a few words. It's also the name locks are grouped by. */
export function lockName(rules) {
  if (!rules) return null;
  const parts = [
    rules.password && 'Password',
    rules.people.length && `${people(rules.people.length)} on Discord`,
    rules.server && `Discord server …${rules.server.id.slice(-4)}${rules.server.role ? ' with a role' : ''}`,
    rules.devices && 'Own devices',
  ].filter(Boolean);
  return parts.join(rules.all ? ' and ' : ' or ') || null;
}
export const who = (f) =>
  [f.lock ?? (f.secret ? 'Anyone with its link' : 'Anyone'), f.secret && 'link only'].filter(Boolean).join(', ');
