// Збирає готовий index.html із шаблону src/index.html і текстів у папці content/.
// Запуск: node build.js  (на Vercel запускається сам після кожної зміни в репозиторії).
// Без сторонніх бібліотек — потрібен лише Node.js.
'use strict';
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const ROOT = __dirname;
const read = (p) => fs.readFileSync(path.join(ROOT, p), 'utf8');
const json = (p) => JSON.parse(read(p));

// ---------- дані ----------
const home = json('content/home.json');
const contacts = json('content/contacts.json');
const seo = json('content/seo.json');

// ---------- фото: шлях, розмір і мітка версії ----------
function imageSize(buf) {
  if (buf.toString('ascii', 0, 4) === 'RIFF' && buf.toString('ascii', 8, 12) === 'WEBP') {
    const kind = buf.toString('ascii', 12, 16);
    if (kind === 'VP8 ') return [buf.readUInt16LE(26) & 0x3fff, buf.readUInt16LE(28) & 0x3fff];
    if (kind === 'VP8L') {
      const b0 = buf[21], b1 = buf[22], b2 = buf[23], b3 = buf[24];
      return [1 + (((b1 & 0x3f) << 8) | b0), 1 + (((b3 & 0xf) << 10) | (b2 << 2) | ((b1 & 0xc0) >> 6))];
    }
    if (kind === 'VP8X') return [1 + buf.readUIntLE(24, 3), 1 + buf.readUIntLE(27, 3)];
  }
  if (buf.readUInt32BE(0) === 0x89504e47) return [buf.readUInt32BE(16), buf.readUInt32BE(20)];
  if (buf[0] === 0xff && buf[1] === 0xd8) {
    let i = 2;
    while (i < buf.length) {
      if (buf[i] !== 0xff) { i++; continue; }
      const m = buf[i + 1];
      if (m >= 0xc0 && m <= 0xcf && m !== 0xc4 && m !== 0xc8 && m !== 0xcc) {
        return [buf.readUInt16BE(i + 7), buf.readUInt16BE(i + 5)];
      }
      i += 2 + buf.readUInt16BE(i + 2);
    }
  }
  throw new Error('Не вдалося визначити розмір фото');
}

function photo(p, what) {
  if (!p) throw new Error(`Не вибрано фото: ${what}`);
  const rel = String(p).replace(/^\/+/, '');
  const file = path.join(ROOT, rel);
  if (!fs.existsSync(file)) throw new Error(`Немає файлу ${rel} (${what})`);
  const buf = fs.readFileSync(file);
  const [w, h] = imageSize(buf);
  const v = crypto.createHash('md5').update(buf).digest('hex').slice(0, 8);
  return { src: `${rel}?v=${v}`, w, h };
}

// ---------- як показувати числа й ціни ----------
const nbspThousands = (n) => String(Math.round(Number(n) || 0)).replace(/\B(?=(\d{3})+(?!\d))/g, '&nbsp;');
const priceHtml = (n) => `${nbspThousands(n)}&nbsp;₴`;
const fraction = (percent) => String(Number(percent) / 100).replace(/^0(?=\.)/, '');

const ICONS = {
  razor: '<svg viewBox="0 0 24 24"><path d="M4 20 14.5 9.5l3 3L8 20H4Z"/><path d="m14.5 9.5 4-4a2.1 2.1 0 0 1 3 3l-4 4"/></svg>',
  clipper: '<svg viewBox="0 0 24 24"><rect x="7" y="8" width="10" height="13" rx="3"/><path d="M7 5h10M9.5 5v3M12 5v3M14.5 5v3M10 13h4"/></svg>',
  scissors: '<svg viewBox="0 0 24 24"><circle cx="6" cy="6" r="3"/><circle cx="6" cy="18" r="3"/><path d="M20 4 8.1 15.9M14.5 14.5 20 20M8.1 8.1 12 12"/></svg>',
};

// ---------- готуємо дані для шаблону ----------
const ABOUT_FRAMES = [15, 47, 67, 90]; // кадри «прогулянки» (0–90), до яких прив'язані чотири зупинки
if (home.about.steps.length !== 4) throw new Error('У блоці «Про нас» має бути рівно 4 зупинки');
home.about.steps.forEach((st, i) => {
  st.frame = ABOUT_FRAMES[i];
  st.tag = i === 0 ? 'h2' : 'h3';
  st.title_id = i === 0 ? ' id="about-title"' : '';
});

const sp = photo(home.services.photo, 'фото в «Послугах»');
Object.assign(home.services, { photo_src: sp.src, photo_w: sp.w, photo_h: sp.h });
home.services.items.forEach((it) => { it.price_html = priceHtml(it.price); });

home.barbers.items.forEach((b, i) => {
  const p = photo(b.photo, `фото майстра ${b.name}`);
  const fx = Number(b.face_x ?? 50), fy = Number(b.face_y ?? 30);
  Object.assign(b, {
    id: String(i + 1),
    icon: ICONS[b.icon] ? b.icon : 'scissors',
    icon_svg: ICONS[b.icon] || ICONS.scissors,
    photo_src: p.src, photo_w: p.w, photo_h: p.h,
    fxn: fraction(fx), fyn: fraction(fy),
    ava_pos: `${fx}% ${Math.max(0, fy - 9)}%`,
  });
});

const masterGen = {}, masterName = { any: 'Будь-який' };
home.barbers.items.forEach((b) => { masterGen[b.id] = b.name_to || b.name; masterName[b.id] = b.name; });

// ---------- мікророзмітка Schema.org (JSON-LD) ----------
const SITE = 'https://dvir-barbershop.vercel.app/';
const plain = (t) => String(t || '').replace(/\s+/g, ' ').trim();

function buildJsonLd() {
  // адреса: «вул. Опришківська, 7, Львів» → вулиця й місто (місто — після останньої коми)
  const addr = plain(contacts.address);
  const cut = addr.lastIndexOf(',');
  const street = cut > 0 ? addr.slice(0, cut).trim() : addr;
  const city = cut > 0 ? addr.slice(cut + 1).trim() : '';
  // графік: «Щодня 10:00–21:00» → «Mo-Su 10:00-21:00»
  const hm = plain(contacts.hours).match(/(\d{1,2}:\d{2})\s*[–—-]\s*(\d{1,2}:\d{2})/);
  const days = 'Mo-Su'; // барбершоп працює щодня; якщо з'являться вихідні — змініть тут (наприклад, 'Mo-Sa')
  const prices = home.services.items.map((it) => Number(it.price)).filter((n) => n > 0);

  const business = {
    '@context': 'https://schema.org',
    // у словнику Schema.org немає типу BarberShop — найближчий точний тип HairSalon
    '@type': 'HairSalon',
    name: 'Барбершоп «Двір»',
    description: plain(seo.description),
    url: SITE,
    image: SITE + 'images/og-image.jpg',
    telephone: plain(contacts.phone).replace(/[^\d+]/g, ''),
    address: {
      '@type': 'PostalAddress',
      streetAddress: street,
      ...(city ? { addressLocality: city } : {}),
      addressCountry: 'UA',
    },
    ...(hm ? { openingHours: `${days} ${hm[1].padStart(5, '0')}-${hm[2].padStart(5, '0')}` } : {}),
    ...(prices.length ? { priceRange: `${Math.min(...prices)}–${Math.max(...prices)} UAH` } : {}),
  };

  const faq = {
    '@context': 'https://schema.org',
    '@type': 'FAQPage',
    mainEntity: home.faq.items.map((q) => ({
      '@type': 'Question',
      name: plain(q.question),
      acceptedAnswer: { '@type': 'Answer', text: plain(q.answer) },
    })),
  };

  // «<» усередині <script> екрануємо, щоб текст із адмінки не міг закрити тег
  const tag = (obj) => '  <script type="application/ld+json">\n' +
    JSON.stringify(obj, null, 2).replace(/</g, '\\u003c').replace(/^/gm, '  ') + '\n  </script>';
  return tag(business) + '\n' + tag(faq);
}

const view = {
  jsonld: buildJsonLd(),
  home, contacts, seo,
  footer_services: home.services.items.filter((it) => it.in_footer),
  js_master_gen: JSON.stringify(masterGen),
  js_master_name: JSON.stringify(masterName),
};

// ---------- маленький шаблонізатор: {{ x }}, {{{ x }}}, {{#each}}, {{#if}} ----------
const esc = (v) => String(v).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
// нерозривні пробіли: «650 ₴» і «1 000» не розриваються між рядками
const typo = (html) => html.replace(/ ₴/g, '&nbsp;₴').replace(/(\d) (?=\d{3}&nbsp;₴)/g, '$1&nbsp;');

function parse(tpl) {
  const parts = tpl.split(/(\{\{\{[\s\S]+?\}\}\}|\{\{[\s\S]+?\}\})/);
  const root = { kids: [] };
  const stack = [root];
  for (const part of parts) {
    const top = stack[stack.length - 1];
    let m;
    if ((m = part.match(/^\{\{#(each|if)\s+(\S+)\s*\}\}$/))) {
      const node = { type: m[1], path: m[2], kids: [] };
      top.kids.push(node); stack.push(node);
    } else if ((m = part.match(/^\{\{\/(each|if)\s*\}\}$/))) {
      if (top.type !== m[1]) throw new Error(`Зайвий {{/${m[1]}}} у шаблоні`);
      stack.pop();
    } else if ((m = part.match(/^\{\{\{\s*(\S+)\s*\}\}\}$/))) {
      top.kids.push({ type: 'raw', path: m[1] });
    } else if ((m = part.match(/^\{\{\s*(\S+)\s*(?:\|\s*(\w+)\s*)?\}\}$/))) {
      top.kids.push({ type: 'var', path: m[1], filter: m[2] });
    } else if (part) {
      top.kids.push({ type: 'text', text: part });
    }
  }
  if (stack.length !== 1) throw new Error('Незакритий блок у шаблоні');
  return root.kids;
}

function lookup(scopes, p) {
  for (let i = scopes.length - 1; i >= 0; i--) {
    let cur = scopes[i];
    let ok = true;
    for (const key of p.split('.')) {
      if (cur != null && Object.prototype.hasOwnProperty.call(cur, key)) cur = cur[key];
      else { ok = false; break; }
    }
    if (ok) return cur;
  }
  throw new Error(`У даних немає поля «${p}»`);
}

function render(nodes, scopes) {
  let out = '';
  for (const n of nodes) {
    if (n.type === 'text') out += n.text;
    else if (n.type === 'raw') out += String(lookup(scopes, n.path));
    else if (n.type === 'var') {
      const html = esc(lookup(scopes, n.path) ?? '');
      out += n.filter === 'plain' ? html : typo(html);
    } else if (n.type === 'if') {
      if (lookup(scopes, n.path)) out += render(n.kids, scopes);
    } else if (n.type === 'each') {
      const list = lookup(scopes, n.path) || [];
      list.forEach((item, i) => {
        const meta = { '@index': i, '@num': String(i + 1).padStart(2, '0'), '@first': i === 0, '@last': i === list.length - 1 };
        out += render(n.kids, [...scopes, meta, item]);
      });
    }
  }
  return out;
}

// ---------- збираємо ----------
const tpl = read('src/index.html');
let html = render(parse(tpl), [view]);
html = html.replace(/<!-- ШАБЛОН сторінки\.[\s\S]*?-->\n/,
  '<!-- ЗГЕНЕРОВАНО з src/index.html і content/ командою «node build.js». Не редагуйте цей файл — зміни зникнуть. -->\n');
// порожні рядки, що лишилися від {{#each}} / {{#if}}
html = html.replace(/\n[ \t]*\n(?=[ \t]*<(?:li|option|article)[ >])/g, '\n');
fs.writeFileSync(path.join(ROOT, 'index.html'), html);
console.log(`index.html зібрано: ${html.length} символів, послуг ${home.services.items.length}, майстрів ${home.barbers.items.length}, питань ${home.faq.items.length}`);
