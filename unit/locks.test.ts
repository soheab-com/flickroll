import { describe, expect, it } from 'vitest';
import { discordPeople, discordServer, lockName, ownDevices, passwordKind } from '../src/locks/index.js';

const kinds = [passwordKind, discordPeople, discordServer, ownDevices];
describe('a lock in words', () => {
  it('names what it asks for', () => {
    expect(lockName(null, kinds)).toBeNull();
    expect(lockName({ rules: [] }, kinds)).toBeNull();
    expect(lockName({ rules: [{ kind: 'password', kept: true }] }, kinds)).toBe('Password');
    const people = (ids: string[]) => ({ kind: 'people', values: { ids } });
    expect(lockName({ rules: [people(['1']), { kind: 'devices' }] }, kinds)).toBe('1 person on Discord or Own devices');
    expect(
      lockName(
        { all: true, rules: [people(['1', '2']), { kind: 'server', values: { id: '123456', role: '9' } }] },
        kinds,
      ),
    ).toBe('2 people on Discord and Discord server …3456 with a role');
  });
  it('leaves out kinds it does not know', () => {
    expect(lockName({ rules: [{ kind: 'riddle' }] }, kinds)).toBeNull();
  });
});
