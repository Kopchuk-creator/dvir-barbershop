// Фонове відео в hero: грає один раз, а в кінці плавно змінюється
// на чітке фото останнього кадру (зупинений кадр відео виглядає розмитим).
(function () {
  const media = document.querySelector('.hero__media');
  const video = media && media.querySelector('video');
  if (!video) return;

  const showStill = () => media.classList.add('is-ended');

  // Людям, які вимкнули анімації в системі, відео не граємо —
  // одразу показуємо фото з готовою стрижкою.
  if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
    video.removeAttribute('autoplay');
    video.pause();
    video.preload = 'none';
    showStill();
    return;
  }

  video.addEventListener('ended', showStill);

  // Hero прокрутили — ставимо відео на паузу, повернулися — граємо далі.
  // Коли відео вже дограло, лишається фото останнього кадру.
  if ('IntersectionObserver' in window) {
    new IntersectionObserver(([entry]) => {
      if (video.ended) return;
      if (entry.isIntersecting) {
        video.play().catch(() => {});
      } else {
        video.pause();
      }
    }).observe(video);
  }
})();
