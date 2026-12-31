// Adding pictures: what was picked, with its options, before anything happens.
import { mountLockEditor } from '../src/locks/index.js';
import { secret } from './access.js';
import { add, addAlbum, albums, log, store } from './data.js';
import { kinds, lockName, withoutSecrets } from './locks.js';
import { look } from './look.js';
import { el, icon, once, toast } from './ui.js';

const plural = (n) => `${n} ${n === 1 ? 'picture' : 'pictures'}`;

export function onlyPictures(files, then) {
  const pictures = files.filter(({ type }) => type.startsWith('image/'));
  if (pictures.length) then(pictures);
  else toast('Only pictures can be added here');
}
export function pickFiles(then) {
  // Without `accept`: when asked for only pictures, iOS keeps its panel open for seconds to prepare them.
  // Made here and not from a template: browsers only open the picker for something that belongs to the page.
  const input = Object.assign(document.createElement('input'), { type: 'file', multiple: true });
  // And part of the page until it's done: Safari throws away one that isn't while iOS still prepares the pictures, and
  // then they never arrive.
  input.hidden = true;
  document.body.append(input);
  input.oncancel = () => input.remove();
  input.onchange = () => {
    const files = [...input.files];
    input.remove();
    if (files.length) onlyPictures(files, then);
  };
  input.click();
}

export function uploadSheet(files, { sheet, album, done }) {
  let chosen = [];
  let into = album ?? null;
  /** Making one here as well. */
  let fresh = false;
  let who = 'anyone';
  const seg = (name, options) =>
    `<div class="seg" role="group" aria-label="${name}">${options.map(([id, label]) => `<button type="button" data-${name === 'Album' ? 'album' : 'who'}="${id}">${label}</button>`).join('')}</div>`;
  const box = el(`<div class="pane access"><h2></h2>
    <div class="picked"></div>
    <div class="opt" data-part="name"><b>Name</b><input class="field" maxlength="80" aria-label="Name"></div>
    <div class="opt"><b>Album</b><div class="tags" role="group" aria-label="Album"></div><input class="field" data-part="album" maxlength="40" placeholder="Name of the new album" aria-label="Name of the new album" hidden></div>
    <div class="opt" data-part="who"><b></b>${seg('Who can open them', [
      ['anyone', 'Anyone'],
      ['link', 'Link only'],
      ['lock', 'Locked'],
    ])}</div>
    <div class="rules" hidden></div>
    <div class="list"><label class="row">${icon('download')}<span class="grow">Allow downloads<small>Off hides the button. People can still make a screenshot</small></span><input class="switch" type="checkbox" switch role="switch" aria-label="Allow downloads" checked></label></div>
    <p class="outcome" role="status"></p>
    <button class="main" type="button"></button></div>`);
  const [name, tags, rules, main] = ['.field', '.tags', '.rules', '.main'].map((find) => box.querySelector(find));
  let s = null;
  let asks = null;
  const title = box.querySelector('[data-part=album]');
  title.oninput = () => draw();
  const another = el(`<button type="button" class="tag new">${icon('plus')}New album</button>`);
  another.onclick = () => {
    fresh = true;
    draw();
    title.focus();
  };
  const editor = mountLockEditor(rules, {
    kinds,
    look: look.look,
    saved: store.locks,
    onChange(_, words) {
      asks = words;
      draw();
    },
  });
  const forget = ({ url }) => URL.revokeObjectURL(url);
  const take = (more) => {
    chosen.push(...more.map((file) => ({ file, url: URL.createObjectURL(file) })));
    pictures();
  };
  function pictures() {
    const another = el(`<button class="another" type="button" aria-label="Add more pictures">${icon('plus')}</button>`);
    another.onclick = () => pickFiles(take);
    box.querySelector('.picked').replaceChildren(
      ...chosen.map((item) => {
        const figure = el(
          `<figure><img alt=""><button type="button">${icon('x')}</button><figcaption></figcaption></figure>`,
        );
        figure.querySelector('img').src = item.url;
        figure.querySelector('figcaption').textContent = item.file.name;
        const drop = figure.querySelector('button');
        drop.setAttribute('aria-label', `Leave out ${item.file.name}`);
        drop.onclick = () => {
          forget(item);
          chosen = chosen.filter((other) => other !== item);
          if (chosen.length) pictures();
          else void s.close();
        };
        return figure;
      }),
      another,
    );
    draw();
  }
  function draw() {
    const them = chosen.length === 1 ? 'it' : 'them';
    box.querySelector('h2').textContent = `Upload ${plural(chosen.length)}`;
    main.textContent = `Upload ${plural(chosen.length)} to ${(fresh ? title.value.trim() || 'a new album' : into) ?? 'your library'}`;
    box.querySelector('[data-part=who] > b').textContent = `Who can open ${them}`;
    box.querySelector('[data-part=name]').hidden = chosen.length !== 1;
    if (chosen.length === 1) name.placeholder = chosen[0].file.name;
    for (const tag of tags.children) {
      const on = tag === another ? fresh : !fresh && (tag.dataset.album || null) === into;
      tag.setAttribute('aria-pressed', String(on));
    }
    title.hidden = !fresh;
    for (const button of box.querySelectorAll('[data-who]'))
      button.setAttribute('aria-pressed', String(button.dataset.who === who));
    rules.hidden = who !== 'lock';
    box.querySelector('.outcome').textContent = {
      anyone: `Anyone can open ${them}.`,
      link:
        chosen.length === 1
          ? 'It only opens with its own link, and shows up nowhere else.'
          : 'They only open with their own link, and show up nowhere else.',
      lock: asks ? `Asks for: ${asks}.` : 'Turn on what it should ask for.',
    }[who];
    s?.update();
  }
  for (const title of [null, ...albums.map((a) => a.title)]) {
    const tag = Object.assign(el('<button type="button" class="tag"></button>'), { textContent: title ?? 'None' });
    if (title) tag.dataset.album = title;
    tag.onclick = () => {
      into = title;
      fresh = false;
      draw();
    };
    tags.append(tag);
  }
  tags.append(another);
  for (const button of box.querySelectorAll('[data-who]'))
    button.onclick = () => {
      who = button.dataset.who;
      draw();
    };
  main.onclick = once(async () => {
    if (who === 'lock' && (!editor.check() || !editor.value)) return;
    const called = title.value.trim();
    if (fresh && !called) return title.focus();
    if (fresh) into = (albums.find((a) => a.title === called) ?? addAlbum(called)).title;
    const choice = who === 'lock' ? editor.value : null;
    const saved = choice?.saved ?? null;
    const lock = saved ? store.locks.find(({ id }) => id === saved) : withoutSecrets(choice);
    const downloads = box.querySelector('.switch').checked;
    const typed = name.value.trim();
    const list = chosen.map(({ file }) => file);
    await s.close();
    const results = await Promise.allSettled(
      list.map((file) =>
        add(file, {
          ...(typed && list.length === 1 && { name: typed + (file.name.match(/\.\w+$/)?.[0] ?? '') }),
          album: into,
          downloads,
          saved,
          rules: lock ? { rules: lock.rules, all: lock.all } : null,
          lock: saved ? lock.name : lockName(lock),
          secret: who === 'link' ? secret() : null,
        }),
      ),
    );
    chosen.forEach(forget);
    chosen = [];
    const made = results.filter(({ status }) => status === 'fulfilled').length;
    if (!made) return toast('Those are not pictures this browser can show');
    log('upload', `${plural(made)} ${made === 1 ? 'was' : 'were'} uploaded`);
    toast(
      `${plural(made)} added to ${into ?? 'your library'}. ${made === 1 ? 'It stays' : 'They stay'} in this browser until you reload`,
    );
    done();
  });
  s = sheet('Upload pictures', box);
  take(files);
}
