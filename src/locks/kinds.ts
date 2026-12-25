// What a lock can ask for. Only the words and the form: whether someone may pass is for your server to say.
import { icons } from '../dom.js';

export type LockValues = Readonly<Record<string, string | readonly string[]>>;
export interface LockRule {
  /** The id of its kind. */
  kind: string;
  values?: LockValues;
  /** It has a secret that isn't shown, such as a password. Comes back when that was left as it is. */
  kept?: boolean;
}
export interface Lock {
  rules: readonly LockRule[];
  /** Whether all rules have to be met. Otherwise any of them is enough. */
  all?: boolean;
}
/** A lock with a name, to use for many things. */
export interface SavedLock extends Lock {
  id: string;
  name: string;
}
/** What was chosen: a saved lock, rules of its own, or nothing. */
export type LockChoice = { saved: string } | Lock | null;

export interface LockField {
  name: string;
  label: string;
  placeholder?: string;
  /** `list` is for several values, added one by one or pasted at once. Defaults to `text`. */
  type?: 'text' | 'password' | 'list';
  /** Shows the number keys on a phone. */
  numeric?: boolean;
  optional?: boolean;
  /** Said when it's left empty. */
  missing?: string;
  /** Tidy what was typed, such as taking the id out of a mention. */
  clean?: (typed: string) => string;
  /** What is wrong with a value, or null when it's fine. */
  check?: (value: string) => string | null;
}
export interface LockKind {
  id: string;
  label: string;
  detail?: string;
  /** An `<svg>` as text. */
  icon: string;
  fields?: readonly LockField[];
  /** Something people may ask, folded in below. Kinds with the same question share it. */
  help?: { question: string; answer: string };
  /** The rule in a few words. Defaults to the label. */
  describe?: (values: LockValues) => string;
}

export const passwordKind: LockKind = {
  id: 'password',
  label: 'Password',
  detail: 'One password for everyone',
  icon: icons.key,
  fields: [
    {
      name: 'password',
      label: 'New password',
      placeholder: 'New password',
      type: 'password',
      missing: 'Type a password, or turn this off.',
    },
  ],
};
const discordId = (what: string) => (value: string) =>
  /^\d{17,20}$/.test(value) ? null : `A ${what} ID is a number of 17 to 20 digits.`;
const help = {
  question: 'Where do I find an ID?',
  answer:
    'In Discord, open Settings, then Advanced, and turn on Developer Mode. After that, hold or right-click a person, server or role and choose Copy ID.',
};
export const discordPeople: LockKind = {
  id: 'people',
  label: 'Discord people',
  detail: 'Only the people you add',
  icon: icons.people,
  fields: [
    {
      name: 'ids',
      label: 'Discord user ID',
      placeholder: 'User ID',
      type: 'list',
      numeric: true,
      missing: 'Add at least one user ID, or turn this off.',
      clean: (typed) => typed.replace(/<@!?(\d+)>/g, '$1'),
      check: discordId('user'),
    },
  ],
  help,
  describe: ({ ids = [] }) =>
    ids.length ? `${ids.length === 1 ? '1 person' : `${ids.length} people`} on Discord` : 'People on Discord',
};
export const discordServer: LockKind = {
  id: 'server',
  label: 'Discord server',
  detail: 'Everyone in it, or only one role',
  icon: icons.server,
  fields: [
    {
      name: 'id',
      label: 'Discord server ID',
      placeholder: 'Server ID',
      numeric: true,
      missing: 'Fill in the server ID, or turn this off.',
      check: discordId('server'),
    },
    {
      name: 'role',
      label: 'Discord role ID',
      placeholder: 'Role ID, if only one role may',
      numeric: true,
      optional: true,
      check: discordId('role'),
    },
  ],
  help,
  describe: ({ id = '', role }) =>
    id.length ? `Discord server …${String(id).slice(-4)}${role?.length ? ' with a role' : ''}` : 'Discord server',
};
export const ownDevices: LockKind = {
  id: 'devices',
  label: 'My own devices',
  detail: 'Only on your private network',
  icon: icons.shield,
  describe: () => 'Own devices',
};

/** A lock in a few words, such as `Password or 2 people on Discord`. Null when it asks for nothing. */
export function lockName(lock: Lock | null | undefined, kinds: readonly LockKind[]): string | null {
  const parts = (lock?.rules ?? []).flatMap((rule) => {
    const kind = kinds.find(({ id }) => id === rule.kind);
    return kind ? [kind.describe?.(rule.values ?? {}) ?? kind.label] : [];
  });
  return parts.join(lock?.all ? ' and ' : ' or ') || null;
}
