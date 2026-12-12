// Про нас: прогулянка від вулиці до крісла майстра, яка рухається разом із прокруткою.
// Відео розкладене на кадри (video/walk/frames). Скрипт рахує, яку частину секції вже прогорнули,
// і малює відповідний кадр на canvas. Завжди малюється рівно один цілий кадр, без
// напівпрозорого змішування сусідніх (воно давало «двоїння»). Кадри прив'язані до зупинок:
// коли зупинка з текстом посеред екрана, на полотні саме її кадр (data-frame), а після
// останньої зупинки камера стоїть на фінальному, найчіткішому кадрі.
(function () {
  const section = document.querySelector('.about');
  if (!section) return;

  const sticky = section.querySelector('.about__sticky');
  const canvas = section.querySelector('.about__canvas');
  const poster = section.querySelector('.about__poster');
  const portraitSource = section.querySelector('.about__sticky source');
  const steps = Array.from(section.querySelectorAll('.about__step'));
  const rail = section.querySelector('.about__rail');
  const railItems = rail ? Array.from(rail.children) : [];

  const COUNT = Number(section.dataset.frames) || 0;
  const PATH = section.dataset.path || '';
  const VER = section.dataset.v || '1';

  const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const portraitMq = window.matchMedia('(orientation: portrait)');
  const frameUrl = (set, i) => `${PATH}${set}-${String(i).padStart(3, '0')}.webp?v=${VER}`;

  section.classList.add('about--js');

  // шкала праворуч: поточна зупинка світиться, пройдені — золоті
  function setRail(index) {
    if (!rail) return;
    railItems.forEach((li, k) => {
      li.classList.toggle('is-active', k === index);
      li.classList.toggle('is-done', k < index);
    });
    const last = Math.max(railItems.length - 1, 1);
    rail.style.setProperty('--rail', String(Math.max(index, 0) / last));
  }

  // Зупинки: картка з текстом проявляється, коли зупинка проходить середину екрана
  const stepIo = new IntersectionObserver((entries) => {
    for (const e of entries) {
      e.target.classList.toggle('is-active', e.isIntersecting);
      if (e.isIntersecting) setRail(steps.indexOf(e.target));
      // над першою зупинкою (ще на вулиці) шкала порожня
      else if (e.target === steps[0] && e.boundingClientRect.top > 0) setRail(-1);
      // без анімацій замість руху показуємо один кадр на кожну зупинку
      if (reduce && e.isIntersecting && poster && COUNT) {
        const i = Number(e.target.dataset.frame) || 0;
        if (portraitSource) portraitSource.srcset = frameUrl('m', i);
        poster.src = frameUrl('d', i);
      }
    }
  }, { rootMargin: '-40% 0px -40% 0px' });
  steps.forEach((s) => stepIo.observe(s));

  if (reduce || !COUNT || !canvas || !canvas.getContext) return;
  const ctx = canvas.getContext('2d');

  let set = portraitMq.matches ? 'm' : 'd';
  let frames = [];          // завантажені кадри поточного набору (Image або undefined)
  let target = 0;           // кадр, до якого веде прокрутка (дробовий)
  let current = 0;          // кадр, який зараз на екрані (плавно наздоганяє target)
  let raf = 0;
  let started = false;
  let anchors = [];         // [частка прокрутки, кадр]: старт секції і центри зупинок 2–4

  // де в секції опиняється центр кожної зупинки — туди ставимо її кадр
  function measure() {
    const total = section.offsetHeight - window.innerHeight;
    const top = section.getBoundingClientRect().top;
    anchors = [[0, 0]];
    steps.slice(1).forEach((st) => {
      const r = st.getBoundingClientRect();
      const at = (r.top - top + r.height / 2 - window.innerHeight / 2) / total;
      const f = Math.min(COUNT - 1, Number(st.dataset.frame) || 0);
      if (at > anchors[anchors.length - 1][0]) anchors.push([at, f]);
    });
  }

  // частка прокрутки → кадр: прямі відрізки між опорами, після останньої — стоїмо
  function frameAt(p) {
    for (let k = 1; k < anchors.length; k++) {
      const [p1, f1] = anchors[k];
      if (p <= p1) {
        const [p0, f0] = anchors[k - 1];
        return f0 + (f1 - f0) * ((p - p0) / (p1 - p0));
      }
    }
    return anchors[anchors.length - 1][1];
  }

  // Завантаження: спершу кожен 16-й кадр, потім 8-й, 4-й… — щоб уже на початку
  // весь шлях мав хоч грубі кадри, а деталі догружалися поступово.
  function loadSet(name) {
    const list = new Array(COUNT);
    frames = list;
    const order = [];
    const seen = new Set();
    for (const step of [16, 8, 4, 2, 1]) {
      for (let i = 0; i < COUNT; i += step) {
        if (!seen.has(i)) { seen.add(i); order.push(i); }
      }
    }
    if (!seen.has(COUNT - 1)) order.push(COUNT - 1);

    let next = 0;
    const worker = () => {
      if (frames !== list || next >= order.length) return;
      const i = order[next++];
      const img = new Image();
      img.decoding = 'async';
      img.src = frameUrl(name, i);
      img.decode()
        .then(() => {
          if (frames !== list) return;
          list[i] = img;
          requestDraw(true);
        })
        .catch(() => {})
        .finally(worker);
    };
    for (let k = 0; k < 6; k++) worker();   // 6 запитів паралельно
  }

  // найближчий уже завантажений кадр (якщо потрібного ще немає)
  function nearest(i) {
    if (frames[i]) return frames[i];
    for (let d = 1; d < COUNT; d++) {
      if (frames[i - d]) return frames[i - d];
      if (frames[i + d]) return frames[i + d];
    }
    return null;
  }

  function resize() {
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const w = Math.round(canvas.clientWidth * dpr);
    const h = Math.round(canvas.clientHeight * dpr);
    if (canvas.width !== w || canvas.height !== h) {
      canvas.width = w;
      canvas.height = h;
    }
    measure();
    onScroll();
    const wanted = portraitMq.matches ? 'm' : 'd';
    if (started && wanted !== set) {
      set = wanted;
      loadSet(set);
    }
    requestDraw(true);
  }

  // малюємо кадр «як cover»: заповнює весь екран, зайве обрізається по краях
  function cover(img, alpha) {
    const cw = canvas.width;
    const ch = canvas.height;
    const s = Math.max(cw / img.naturalWidth, ch / img.naturalHeight);
    const w = img.naturalWidth * s;
    const h = img.naturalHeight * s;
    ctx.globalAlpha = alpha;
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(img, (cw - w) / 2, (ch - h) / 2, w, h);
  }

  let drawn = null;
  function draw() {
    const img = nearest(Math.round(current));
    if (!img) return;
    if (img !== drawn || canvas.dataset.size !== `${canvas.width}x${canvas.height}`) {
      cover(img, 1);
      drawn = img;
      canvas.dataset.size = `${canvas.width}x${canvas.height}`;
    }
    if (!sticky.classList.contains('is-ready')) sticky.classList.add('is-ready');
  }

  function progress() {
    const r = section.getBoundingClientRect();
    const total = section.offsetHeight - window.innerHeight;
    if (total <= 0) return 0;
    return Math.min(1, Math.max(0, -r.top / total));
  }

  function tick() {
    // кадр плавно «доїжджає» до потрібного: прокрутка коліщатком не дає ривків
    current += (target - current) * 0.2;
    if (Math.abs(target - current) < 0.3) current = target;
    draw();
    raf = current !== target ? requestAnimationFrame(tick) : 0;
  }

  function requestDraw(force) {
    if (force && !raf) {
      draw();
      return;
    }
    if (!raf) raf = requestAnimationFrame(tick);
  }

  function onScroll() {
    const p = progress();
    sticky.style.setProperty('--p', p.toFixed(4));
    target = Math.round(frameAt(p));
    requestDraw(false);
  }

  function start() {
    if (started) return;
    started = true;
    measure();
    resize();
    loadSet(set);
    onScroll();
    window.addEventListener('scroll', onScroll, { passive: true });
    window.addEventListener('resize', resize);
    portraitMq.addEventListener('change', resize);
  }

  // кадри вантажимо, лише коли секція вже близько (за екран до неї)
  if ('IntersectionObserver' in window) {
    const near = new IntersectionObserver((entries) => {
      if (entries.some((e) => e.isIntersecting)) {
        near.disconnect();
        start();
      }
    }, { rootMargin: '100% 0px' });
    near.observe(section);
  } else {
    start();
  }
})();
