// Who can open a file: what is asked for, and whether it only opens with its own link.
import { mountLockEditor } from '../src/locks/index.js';
import { log, mark, save, store } from './data.js';
import { kinds, lockName, withoutSecrets } from './locks.js';
import { look } from './look.js';
import { el, icon, once, toast } from './ui.js';

/** 128 random bits, so nobody finds a link by trying. */
export const secret = () =>
  btoa(String.fromCharCode(...crypto.getRandomValues(new Uint8Array(16))))
    .replaceAll('+', '-')
    .replaceAll('/', '_')
    .replaceAll('=', '');

export function accessSheet(files, { sheet, copy, linkTo, done, changed }) {
  const one = files.length === 1;
  const first = files[0];
  const draft = { link: files.every((f) => f.secret), token: (one && first.secret) || secret() };
  const box = el(`<div class="pane access">
    <h2></h2>
    <div class="list"><label class="row">${icon('link')}<span class="grow">Link only<small>Left out of albums and public pages. Opens only with its own link</small></span><input class="switch" type="checkbox" switch role="switch" aria-label="Link only"></label>
    <div class="more"><p class="own"></p><div class="pair"><button class="small" type="button">Copy link</button><button class="small" type="button">New link</button></div></div></div>
    <div class="rules"></div>
    <div class="list"><label class="row">${icon('download')}<span class="grow">Allow downloads<small>Off hides the button. People can still make a screenshot</small></span><input class="switch" type="checkbox" switch role="switch" aria-label="Allow downloads" data-part="downloads"></label></div>
    <p class="outcome" role="status"></p>
    <button class="main" type="button">Save</button></div>`);
  box.querySelector('h2').textContent = `Who can open ${one ? first.name : `${files.length} files`}`;
  let s = null;
  let renewed = false;
  let asks = null;
  const own = box.querySelector('.more');
  const link = box.querySelector('.switch');
  link.checked = draft.link;
  const downloads = box.querySelector('[data-part=downloads]');
  downloads.checked = files.every((f) => f.downloads !== false);
  own.querySelector('.pair').hidden = !one;
  const [copyIt, renew] = own.querySelectorAll('button');
  copyIt.onclick = () => copy(linkTo({ ...first, secret: draft.token }), 'Link copied. It works once you save');
  renew.onclick = () => {
    draft.token = secret();
    renewed = Boolean(first.secret);
    show();
  };
  link.onchange = () => {
    draft.link = link.checked;
    show();
  };
  function show() {
    own.hidden = !draft.link;
    own.querySelector('.own').textContent = one
      ? linkTo({ ...first, secret: draft.token }).replace(/^https?:\/\//, '')
      : 'Every file gets its own link. Copy them with Copy link after saving.';
    box.querySelector('.outcome').textContent = [
      asks ? `Asks for: ${asks}.` : draft.link ? 'Anyone with the link can open it.' : 'Anyone can open it.',
      draft.link && `${one ? 'It' : 'They'} won’t show up anywhere else.`,
      draft.link && renewed && 'The old link stops working when you save.',
    ]
      .filter(Boolean)
      .join(' ');
    s?.update();
  }
  const editor = mountLockEditor(box.querySelector('.rules'), {
    kinds,
    look: look.look,
    saved: store.locks,
    value: first.saved ? { saved: first.saved } : first.rules,
    onChange(_, name) {
      asks = name;
      show();
    },
  });
  s = sheet('Access', box, ['fit'], { name: 'access', files: files.map((f) => f.id) });
  box.querySelector('.main').onclick = once(async () => {
    if (!editor.check()) return;
    const chosen = editor.value;
    const saved = chosen?.saved ?? null;
    const made = saved ? store.locks.find(({ id }) => id === saved) : withoutSecrets(chosen);
    const before = files.map(({ rules, lock, saved, secret, downloads }) => ({
      rules,
      lock,
      saved,
      secret,
      downloads,
    }));
    // First of all, so it's kept however quickly someone goes on.
    for (const f of files)
      mark(f, {
        saved,
        rules: made ? { rules: made.rules, all: made.all } : null,
        lock: saved ? made.name : lockName(made),
        downloads: downloads.checked,
        secret: draft.link ? (one ? draft.token : (f.secret ?? secret())) : null,
      });
    log(
      made ? 'lock' : draft.link ? 'link' : 'lock-open',
      `Who can open ${one ? first.name : `${files.length} files`} was changed`,
    );
    await s.close();
    toast('Saved', () => {
      files.forEach((f, i) => {
        mark(f, before[i]);
      });
      changed?.();
    });
    done?.();
    changed?.();
  });
}

/** Make or change a lock with a name. */
export function lockSheet(lock, { sheet, files, changed }) {
  const uses = lock ? files.filter((f) => f.saved === lock.id) : [];
  const box = el(`<div class="pane access"><h2></h2>
    <label class="opt"><b>Name</b><input class="field" maxlength="60" placeholder="Family"></label>
    <div class="rules"></div><p class="outcome"></p>
    <button class="main" type="button">Save</button>
    ${lock ? `<button class="second" type="button">${icon('trash-2')}Delete lock</button>` : ''}</div>`);
  box.querySelector('h2').textContent = lock?.name ?? 'New lock';
  const name = box.querySelector('.field');
  name.value = lock?.name ?? '';
  const say = (text) => {
    box.querySelector('.outcome').textContent = text;
  };
  let s = null;
  const editor = mountLockEditor(box.querySelector('.rules'), {
    kinds,
    look: look.look,
    value: lock ?? null,
    onChange(_, asks) {
      say(asks ? `Asks for: ${asks}.${uses.length ? ` Used for ${uses.length} files.` : ''}` : '');
      s?.update();
    },
  });
  s = sheet(lock?.name ?? 'New lock', box);
  const finish = async (text) => {
    save();
    await s.close();
    toast(text);
    changed();
  };
  box.querySelector('.main').onclick = () => {
    const called = name.value.trim();
    if (!called) return say('Give it a name.');
    if (store.locks.some((other) => other.name === called && other.id !== lock?.id)) return say('That name is taken.');
    if (!editor.check()) return;
    if (!editor.value) return say('A lock has to ask for something.');
    const made = { id: lock?.id ?? crypto.randomUUID(), name: called, ...withoutSecrets(editor.value) };
    store.locks = [...store.locks.filter(({ id }) => id !== made.id), made];
    for (const f of uses) mark(f, { lock: called, rules: { rules: made.rules, all: made.all } });
    log('key-round', `The lock ${called} was saved`);
    void finish('Saved');
  };
  const remove = box.querySelector('.second');
  if (remove)
    remove.onclick = () => {
      store.locks = store.locks.filter(({ id }) => id !== lock.id);
      // What used it keeps asking for the same.
      for (const f of uses) mark(f, { saved: null, lock: lockName(f.rules) });
      log('key-round', `The lock ${lock.name} was deleted`);
      void finish(uses.length ? 'Gone. What used it keeps asking for the same' : 'Gone');
    };
}
