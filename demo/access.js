// Who can open a file: what is asked for, and whether it only opens with its own link.
import { log, mark } from './data.js';
import { lockName } from './locks.js';
import { el, icon, toast } from './ui.js';

/** 128 random bits, so nobody finds a link by trying. */
export const secret = () =>
  btoa(String.fromCharCode(...crypto.getRandomValues(new Uint8Array(16))))
    .replaceAll('+', '-')
    .replaceAll('/', '_')
    .replaceAll('=', '');

const ID = /^\d{17,20}$/;
/** The ids in something that was typed or pasted, also from mentions, and what wasn't one. */
export function readIds(text) {
  const words = text
    .replace(/<@!?(\d+)>/g, '$1')
    .split(/[\s,;]+/)
    .filter(Boolean);
  return { ids: words.filter((word) => ID.test(word)), wrong: words.filter((word) => !ID.test(word)) };
}

const RULES = [
  ['password', 'key-round', 'Password', 'One password for everyone'],
  ['people', 'users', 'Discord people', 'Only the people you add'],
  ['server', 'server', 'Discord server', 'Everyone in it, or only one role'],
  ['devices', 'shield', 'My own devices', 'Only on your private network'],
];
const toggle = (name, on) => {
  const input = el('<input class="switch" type="checkbox" switch role="switch">');
  input.checked = on;
  input.setAttribute('aria-label', name);
  return input;
};
const line = (glyph, name, detail, on) => {
  const row = el(`<label class="row">${icon(glyph)}<span class="grow">${name}<small>${detail}</small></span></label>`);
  row.append(toggle(name, on));
  return row;
};

export function accessSheet(files, { sheet, copy, linkTo, done, changed }) {
  const one = files.length === 1;
  const first = files[0];
  const old = first.rules;
  const draft = {
    link: files.every((f) => f.secret),
    token: (one && first.secret) || secret(),
    all: old?.all ?? false,
    people: [...(old?.people ?? [])],
  };
  const box = el(`<div class="pane access">
    <h2></h2>
    <div class="list" data-part="link"></div>
    <h3>Ask for</h3>
    <div class="list" data-part="rules"></div>
    <div class="seg" role="group" aria-label="How these combine"><button type="button" data-all="">Any is enough</button><button type="button" data-all="1">All are needed</button></div>
    <p class="outcome" role="status"></p>
    <button class="main" type="button">Save</button></div>`);
  box.querySelector('h2').textContent = `Who can open ${one ? first.name : `${files.length} files`}`;
  const s = sheet('Access', box, ['fit'], { name: 'access', files: files.map((f) => f.id) });

  // Link only
  const link = line(
    'link',
    'Link only',
    'Left out of albums and public pages. Opens only with its own link',
    draft.link,
  );
  const own = el(
    `<div class="more"><p class="own"></p><div class="pair"><button class="small" type="button">Copy link</button><button class="small" type="button">New link</button></div></div>`,
  );
  let renewed = false;
  const [copyIt, renew] = own.querySelectorAll('button');
  copyIt.onclick = () => copy(linkTo({ ...first, secret: draft.token }), 'Link copied. It works once you save');
  renew.onclick = () => {
    draft.token = secret();
    renewed = Boolean(first.secret);
    show();
  };
  own.querySelector('.pair').hidden = !one;
  box.querySelector('[data-part=link]').append(link, own);

  // What is asked for
  const rows = Object.fromEntries(
    RULES.map(([key, glyph, name, detail]) => {
      const on = key === 'people' ? draft.people.length > 0 : Boolean(old?.[key]);
      return [key, line(glyph, name, detail, on)];
    }),
  );
  const on = (key) => rows[key].querySelector('input').checked;
  const more = {
    password: el(
      `<div class="more"><input class="field" type="password" autocomplete="new-password" aria-label="New password" placeholder="${old?.password ? 'Empty keeps the current one' : 'New password'}"><p class="err" role="alert"></p></div>`,
    ),
    people: el(
      `<div class="more"><div class="tags"></div><form class="inline"><input class="field" inputmode="numeric" autocomplete="off" aria-label="Discord user ID" placeholder="User ID" enterkeyhint="done"><button class="small">Add</button></form><p class="err" role="alert"></p></div>`,
    ),
    server: el(
      `<div class="more"><input class="field" inputmode="numeric" autocomplete="off" aria-label="Discord server ID" placeholder="Server ID"><input class="field" inputmode="numeric" autocomplete="off" aria-label="Discord role ID" placeholder="Role ID, if only one role may"><p class="err" role="alert"></p></div>`,
    ),
  };
  const help = el(
    `<details class="more help"><summary>Where do I find an ID?</summary><p>In Discord, open Settings, then Advanced, and turn on Developer Mode. After that, hold or right-click a person, server or role and choose Copy ID.</p></details>`,
  );
  const list = box.querySelector('[data-part=rules]');
  for (const [key, row] of Object.entries(rows)) list.append(row, ...(more[key] ? [more[key]] : []));
  list.append(help);
  const [serverId, roleId] = more.server.querySelectorAll('input');
  serverId.value = old?.server?.id ?? '';
  roleId.value = old?.server?.role ?? '';
  const typed = more.people.querySelector('input');
  const complain = (key, text) => {
    more[key].querySelector('.err').textContent = text;
    s.update();
    return false;
  };

  function add() {
    const { ids, wrong } = readIds(typed.value);
    draft.people = [...new Set([...draft.people, ...ids])];
    typed.value = wrong.join(' ');
    show();
    return complain('people', wrong.length ? 'A user ID is a number of 17 to 20 digits, not a name.' : '') ?? true;
  }
  more.people.querySelector('form').onsubmit = (event) => {
    event.preventDefault();
    add();
  };
  function tags() {
    more.people.querySelector('.tags').replaceChildren(
      ...draft.people.map((id) => {
        const tag = el(`<span class="tag"><span></span><button type="button">${icon('x')}</button></span>`);
        tag.firstChild.textContent = id;
        tag.querySelector('button').setAttribute('aria-label', `Remove ${id}`);
        tag.querySelector('button').onclick = () => {
          draft.people = draft.people.filter((other) => other !== id);
          show();
        };
        return tag;
      }),
    );
  }

  const rules = () => {
    const made = {
      all: draft.all,
      password: on('password'),
      people: on('people') ? draft.people : [],
      server:
        on('server') && serverId.value.trim() ? { id: serverId.value.trim(), role: roleId.value.trim() || null } : null,
      devices: on('devices'),
    };
    return made.password || made.people.length || made.server || made.devices ? made : null;
  };
  function show() {
    draft.link = link.querySelector('input').checked;
    own.hidden = !draft.link;
    own.querySelector('.own').textContent = one
      ? linkTo({ ...first, secret: draft.token }).replace(/^https?:\/\//, '')
      : 'Every file gets its own link. Copy them with Copy link after saving.';
    for (const key of Object.keys(more)) more[key].hidden = !on(key);
    help.hidden = !on('people') && !on('server');
    tags();
    const seg = box.querySelector('.seg');
    seg.hidden = Object.keys(rows).filter(on).length < 2;
    for (const button of seg.children)
      button.setAttribute('aria-pressed', String(Boolean(button.dataset.all) === draft.all));
    const name = lockName(rules());
    const it = one ? 'It' : 'They';
    box.querySelector('.outcome').textContent = [
      name ? `Asks for: ${name}.` : draft.link ? 'Anyone with the link can open it.' : 'Anyone can open it.',
      draft.link && `${it} won’t show up anywhere else.`,
      draft.link && renewed && 'The old link stops working when you save.',
    ]
      .filter(Boolean)
      .join(' ');
    s.update();
  }
  box.addEventListener('change', show);
  serverId.oninput = show;
  box.querySelector('.seg').onclick = (event) => {
    const button = event.target.closest('button');
    if (!button) return;
    draft.all = Boolean(button.dataset.all);
    show();
  };

  function check() {
    for (const part of Object.values(more)) part.querySelector('.err').textContent = '';
    if (on('password') && !old?.password && !more.password.querySelector('input').value)
      return complain('password', 'Type a password, or turn this off.');
    if (on('people')) {
      if (typed.value.trim() && add() === false && typed.value) return false;
      if (!draft.people.length) return complain('people', 'Add at least one user ID, or turn this off.');
    }
    if (on('server')) {
      if (!ID.test(serverId.value.trim())) return complain('server', 'A server ID is a number of 17 to 20 digits.');
      if (roleId.value.trim() && !ID.test(roleId.value.trim()))
        return complain('server', 'A role ID is a number of 17 to 20 digits.');
    }
    return true;
  }
  box.querySelector('.main').onclick = async () => {
    if (!check()) return;
    const made = rules();
    // The password itself is not kept: a demo has nowhere safe for it.
    const before = files.map(({ rules, lock, secret }) => ({ rules, lock, secret }));
    // First of all, so it's kept however quickly someone goes on.
    for (const f of files)
      mark(f, {
        rules: made,
        lock: lockName(made),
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
  };
  show();
}
