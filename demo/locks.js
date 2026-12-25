// The locks of this demo, made with Flickroll's own lock screens. Nothing here is really protected: that takes a server.
import { discordPeople, discordServer, lockName as nameOf, ownDevices, passwordKind } from '../src/locks/index.js';

export const kinds = [passwordKind, discordPeople, discordServer, ownDevices];
/** What a lock asks for, in a few words. It's also the name locks are grouped by. */
export const lockName = (lock) => nameOf(lock, kinds);
/** Locks from an earlier visit were written down differently. */
export function readLock(lock) {
  if (!lock || lock.rules) return lock ?? null;
  const rules = [
    lock.password && { kind: 'password', kept: true },
    lock.people?.length && { kind: 'people', values: { ids: lock.people } },
    lock.server && {
      kind: 'server',
      values: { id: lock.server.id, ...(lock.server.role && { role: lock.server.role }) },
    },
    lock.devices && { kind: 'devices' },
  ].filter(Boolean);
  return rules.length ? { rules, all: Boolean(lock.all) } : null;
}
/** The demo has nowhere safe for a password, so it only remembers that there is one. */
export const withoutSecrets = (lock) =>
  lock && {
    ...lock,
    rules: lock.rules.map((rule) => (rule.kind === 'password' ? { kind: 'password', kept: true } : rule)),
  };
export const who = (f) =>
  [f.lock ?? (f.secret ? 'Anyone with its link' : 'Anyone'), f.secret && 'link only'].filter(Boolean).join(', ');
