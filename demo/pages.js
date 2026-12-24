// Everything behind Collections. Each page gets what it needs from app.js and draws itself again after a change.
import { icons, mountGrid, mountHeader, openViewer, setHaptics } from '../src/index.js';
import { albums, bytes, library, live, log, mark, photo, save, startOver, store } from './data.js';
import { change } from './look.js';
import { el, github, icon, REPO, toast } from './ui.js';

const day = 864e5;
const plural = (n, one, many = `${one}s`) => `${n.toLocaleString('en-GB')} ${n === 1 ? one : many}`;
function since(time) {
  const minutes = Math.round((Date.now() - time) / 6e4);
  if (minutes < 2) return 'Just now';
  if (minutes < 60) return `${minutes} minutes ago`;
  if (minutes < 60 * 24) return `${plural(Math.round(minutes / 60), 'hour')} ago`;
  return `${plural(Math.round(minutes / 60 / 24), 'day')} ago`;
}
/** Build a row. Names can be anything someone typed, so they go in as text. */
function row({ lead, name, detail, end, tag = 'div' }) {
  const made = el(
    `<${tag} class="row"${tag === 'button' ? ' type="button"' : ''}><span class="grow"><span></span><small></small></span></${tag}>`,
  );
  if (lead) made.prepend(lead);
  made.querySelector('.grow > span').textContent = name;
  const small = made.querySelector('small');
  if (detail) small.textContent = detail;
  else small.remove();
  if (end) made.append(end);
  return made;
}
const block = (title, rows) => {
  const made = el('<section class="block"><div class="list"></div></section>');
  if (title) made.prepend(Object.assign(document.createElement('h2'), { textContent: title }));
  made.lastChild.append(...rows);
  return made;
};
const small = (label, act, name = label) => {
  const button = el('<button class="small" type="button"></button>');
  button.textContent = label;
  button.setAttribute('aria-label', name);
  button.onclick = act;
  return button;
};
const thumb = (f) => {
  if (f.paper) return el('<span class="thumb-paper"></span>').appendChild(document.createTextNode(f.paper)).parentNode;
  return Object.assign(new Image(44, 44), { src: f.small, alt: '', className: 'thumb-row' });
};
const none = (title, text) => el(`<div class="empty"><b>${title}</b>${text}</div>`);
const toggle = (on, label, act) => {
  const input = Object.assign(el('<input class="switch" type="checkbox" switch role="switch">'), { checked: on });
  input.setAttribute('aria-label', label);
  input.onchange = () => act(input.checked);
  return input;
};
const trash = () => library.filter((f) => f.gone);

// Two photos that were saved twice, as an example.
const twins = [
  { id: 'coast-05', copy: 'van-05 (1).png', less: 0.6 },
  { id: 'autumn-07', copy: 'IMG_2291.jpeg', less: 0.35 },
];
const doubles = () => twins.filter(({ id }) => !store.solved.includes(id) && live().some((f) => f.id === id));
const lockGroups = () => {
  const groups = new Map();
  for (const f of live()) if (f.lock) groups.set(f.lock, [...(groups.get(f.lock) ?? []), f]);
  return [...groups];
};

export const pages = [
  {
    id: 'locks',
    icon: 'lock',
    title: 'Locks',
    count: () => lockGroups().length,
    draw({ main, head, draw, go }) {
      head();
      const groups = lockGroups();
      if (!groups.length) return main.append(none('Nothing is locked', 'Hold a picture and choose Lock.'));
      for (const [name, files] of groups) {
        const open = () => {
          const before = files.map((f) => f.lock);
          for (const f of files) mark(f, { lock: null });
          log('lock-open', `${name} no longer locks ${plural(files.length, 'file')}`);
          draw();
          toast(`${plural(files.length, 'file')} unlocked`, () => {
            files.forEach((f, i) => {
              mark(f, { lock: before[i] });
            });
            draw();
          });
        };
        const rows = files.slice(0, 4).map((f) => {
          const made = row({ tag: 'button', lead: thumb(f), name: f.name, detail: f.album ?? 'Not in an album' });
          made.onclick = () => go('#/manage', { wantsOpen: f.id });
          return made;
        });
        if (files.length > 4) {
          const all = row({ tag: 'button', lead: icon2('images'), name: `All ${files.length} files` });
          all.onclick = () => go('#/manage', { wantsFilter: { locked: ['locked'] } });
          rows.push(all);
        }
        const made = block(name, rows);
        made.querySelector('h2').append(small('Unlock', open, `Unlock everything behind ${name}`));
        main.append(made);
      }
      main.append(el('<div class="foot"></div>'));
    },
  },
  {
    id: 'links',
    icon: 'link',
    title: 'Share links',
    count: () => store.links.length,
    draw({ main, head, draw }) {
      head();
      if (!store.links.length)
        return main.append(none('No private links', 'Open a picture, tap Share and choose Private link.'));
      const rows = store.links.map((link) => {
        const left = link.ends && link.ends - Date.now();
        const parts = [
          link.most ? `${link.opens} of ${link.most} visits` : plural(link.opens, 'visit'),
          !link.ends
            ? 'never ends'
            : left < 0
              ? 'ended'
              : left < day
                ? 'ends today'
                : `ends in ${plural(Math.ceil(left / day), 'day')}`,
        ];
        const stop = () => {
          const before = store.links;
          store.links = before.filter((other) => other !== link);
          save();
          draw();
          toast('The link no longer works', () => {
            store.links = before;
            save();
            draw();
          });
        };
        return row({
          lead: icon2('key-round'),
          name: link.what,
          detail: parts.join(', '),
          end: small('Stop', stop, `Stop the link to ${link.what}`),
        });
      });
      main.append(block('', rows), el('<div class="foot"></div>'));
    },
  },
  {
    id: 'public',
    icon: 'eye',
    title: 'Public albums',
    count: () => albums.filter((a) => a.public && a.files.length).length,
    draw({ main, head }) {
      head(el(`<a class="pill glass text" href="#/albums">View</a>`));
      const rows = albums.map((a) => {
        const set = (on) => {
          store.hidden = on ? store.hidden.filter((slug) => slug !== a.slug) : [...store.hidden, a.slug];
          log('eye', `${a.title} is ${on ? 'on the public page' : 'off the public page'}`);
        };
        const detail = !a.files.length
          ? 'Empty, so nobody sees it yet'
          : a.locked
            ? 'Listed, but locked'
            : plural(a.files.length, 'file');
        return row({ lead: thumb(a.cover), name: a.title, detail, end: toggle(a.public, `Show ${a.title}`, set) });
      });
      main.append(block('', rows), el('<div class="foot">Visitors only see the albums that are on.</div>'));
    },
  },
  {
    id: 'stats',
    icon: 'chart-no-axes-column',
    title: 'Stats',
    draw({ main, head, amount, go }) {
      head();
      const files = live();
      const views = files.reduce((sum, f) => sum + f.views, 0);
      const facts = [
        [files.length.toLocaleString('en-GB'), 'files'],
        [amount(files), 'stored'],
        [views.toLocaleString('en-GB'), 'views'],
      ];
      main.append(
        el(`<div class="numbers">${facts.map(([n, what]) => `<div><b>${n}</b>${what}</div>`).join('')}</div>`),
      );
      const kinds = [
        ['Pictures', (f) => !f.paper && !f.kind],
        ['Videos', (f) => f.kind === 'video'],
        ['GIFs', (f) => f.kind === 'gif'],
        ['Documents and code', (f) => f.paper],
      ].map(([name, test]) => ({ name, files: files.filter(test) }));
      const size = (list) => list.reduce((sum, f) => sum + bytes(f), 0);
      const whole = size(files) || 1;
      const bar = (made, part) => {
        made
          .querySelector('.grow')
          .append(el(`<span class="part"><i style="width:${Math.max(1, part * 100).toFixed(1)}%"></i></span>`));
        return made;
      };
      main.append(
        block(
          'What takes up space',
          kinds.map((kind) =>
            bar(
              row({ name: kind.name, detail: `${amount(kind.files)} in ${plural(kind.files.length, 'file')}` }),
              size(kind.files) / whole,
            ),
          ),
        ),
      );
      const top = [...files].sort((a, b) => b.views - a.views).slice(0, 6);
      main.append(
        block(
          'Most viewed',
          top.map((f) => {
            const made = bar(
              row({ tag: 'button', lead: thumb(f), name: f.name, detail: plural(f.views, 'view') }),
              f.views / (top[0].views || 1),
            );
            made.onclick = () => go('#/manage', { wantsOpen: f.id });
            return made;
          }),
        ),
        el('<div class="foot"></div>'),
      );
    },
  },
  {
    id: 'activity',
    icon: 'scroll-text',
    title: 'Activity',
    draw({ main, head }) {
      head();
      const rows = store.log.map((entry) =>
        row({ lead: icon2(entry.icon), name: entry.text, detail: since(entry.at) }),
      );
      main.append(block('', rows), el('<div class="foot">What you do in this demo shows up here too.</div>'));
    },
  },
  {
    id: 'duplicates',
    icon: 'copy',
    title: 'Duplicates',
    count: () => doubles().length,
    draw({ main, head, draw }) {
      head();
      const found = doubles();
      if (!found.length) return main.append(none('No duplicates', 'Every file is here only once.'));
      for (const { id, copy, less } of found) {
        const f = live().find((other) => other.id === id);
        const side = (name, width, height, size) => {
          const made = el(
            `<figure><img src="${f.small}" alt=""><figcaption><b></b>${width} × ${height}<br>${size}</figcaption></figure>`,
          );
          made.querySelector('b').textContent = name;
          return made;
        };
        const card = el('<section class="block twins"><div></div></section>');
        const size = Number.parseFloat(f.size);
        card.firstChild.append(
          side(f.name, f.w, f.h, f.size),
          side(
            copy,
            Math.round(f.w * less),
            Math.round(f.h * less),
            `${Math.max(0.1, size * less * less).toFixed(1)} MB`,
          ),
        );
        const keep = el('<button class="main" type="button">Keep the largest</button>');
        keep.onclick = () => {
          store.solved.push(id);
          log('copy', `${copy} was a duplicate of ${f.name}`);
          draw();
          toast('Kept the largest one', () => {
            store.solved = store.solved.filter((other) => other !== id);
            save();
            draw();
          });
        };
        card.append(keep);
        main.append(card);
      }
      main.append(el('<div class="foot"></div>'));
    },
  },
  {
    id: 'trash',
    icon: 'trash-2',
    title: 'Trash',
    count: () => trash().length,
    draw({ main, state, theme, look, head, draw, facts }) {
      const files = trash().sort((a, b) => b.gone - a.gone);
      if (!files.length) {
        head();
        return main.append(none('The trash is empty', 'What you delete stays here for 30 days.'));
      }
      const back = (list) => {
        for (const f of list) mark(f, { gone: null });
        log('undo-2', `${list.length === 1 ? list[0].name : plural(list.length, 'file')} came back from the trash`);
        state.viewer?.destroy();
        state.viewer = null;
        draw();
        toast(list.length === 1 ? 'Put back' : `${list.length} put back`);
      };
      const all = el('<button class="pill glass text" type="button">Put all back</button>');
      all.onclick = () => back(files);
      const items = files.map((f) => photo(f));
      const menu = (list) => [
        {
          many: false,
          choices: [
            {
              label: list.length === 1 ? 'Put back' : `Put ${list.length} back`,
              icon: icon('undo-2'),
              closes: true,
              pick: () => back(list),
            },
          ],
        },
      ];
      const header = mountHeader(main, {
        title: 'Trash',
        items,
        look: look.look,
        edges: look.edges,
        locale: 'en-GB',
        actions: [all],
        onChange() {},
      });
      state.header = header;
      const grid = mountGrid(main, {
        ...theme(),
        items,
        label: 'Trash',
        menu,
        onView: (seen) => header.view(seen),
        onOpen(index) {
          state.viewer = openViewer(grid, {
            ...theme(),
            index,
            menu: (f) => menu([f]),
            title: (f) => ({
              title: f.name,
              detail: `Gone for good in ${plural(Math.max(1, Math.ceil(30 - (Date.now() - f.gone) / day)), 'day')}`,
            }),
            info: (f) => facts(f, false),
            actions: [{ id: 'back', label: 'Put back', icon: icon('undo-2'), run: (f) => back([f]) }],
          });
        },
      });
      state.grid = grid;
      main.append(el('<div class="foot">Files stay here for 30 days. Hold one to put it back.</div>'));
    },
  },
  {
    id: 'settings',
    icon: 'settings',
    title: 'Settings',
    draw({ main, head, lookSheet, look, go }) {
      head();
      const appearance = row({
        tag: 'button',
        lead: icon2('lightbulb'),
        name: 'Appearance',
        detail: 'Look, colours, glass and movement',
      });
      appearance.onclick = lookSheet;
      const pref = (key, name, detail) =>
        row({
          name,
          detail,
          end: toggle(store.prefs[key], name, (on) => {
            store.prefs[key] = on;
            save();
          }),
        });
      const haptics = row({
        name: 'Haptics',
        detail: 'A small tick when you tap something',
        end: toggle(look.haptics, 'Haptics', (on) => {
          change({ haptics: on });
          setHaptics(on);
        }),
      });
      const again = row({
        tag: 'button',
        lead: icon2('undo-2'),
        name: 'Start over',
        detail: 'Forget everything you did in this demo',
      });
      again.onclick = () => {
        startOver();
        location.hash = '#/';
        location.reload();
      };
      const home = row({ tag: 'button', lead: icon2('images'), name: 'About Flickroll', detail: 'The start page' });
      home.onclick = () => go('#/');
      const code = row({
        tag: 'a',
        lead: el(github),
        name: 'GitHub',
        detail: 'The code of Flickroll and of this demo',
      });
      Object.assign(code, { href: REPO, target: '_blank', rel: 'noopener' });
      main.append(
        block('', [appearance, haptics]),
        block('Library', [
          pref('dates', 'Dates between the pictures', 'Days, weeks, months or years, depending on the zoom'),
          pref('confirm', 'Ask before deleting', 'Deleted files stay in the trash for 30 days'),
          pref('details', 'Details beside a picture', 'On wide screens'),
        ]),
        block('Demo', [home, code, again]),
        el('<div class="foot">Everything here stays in your browser.</div>'),
      );
    },
  },
];
function icon2(name) {
  return el(name === 'trash-2' ? icons.bin.replace('<svg ', '<svg class="i" ') : icon(name));
}
