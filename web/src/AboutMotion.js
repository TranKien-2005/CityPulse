import { useEffect } from 'react';
import { gsap } from 'gsap';
import { ScrollTrigger } from 'gsap/ScrollTrigger';
import { SplitText } from 'gsap/SplitText';
import Lenis from 'lenis';

gsap.registerPlugin(ScrollTrigger, SplitText);

/* Chuyển động của trang giới thiệu: chỉ tải khi người dùng cho phép chuyển động.
   Cuộn mượt (chuột/trackpad), chữ trồi theo dòng, ảnh trôi và phóng theo vị trí cuộn. */
export default function AboutMotion({ root }) {
  useEffect(() => {
    const page = root.current;
    if (!page) return undefined;

    let lenis = null;
    let tick = null;
    if (matchMedia('(hover: hover) and (pointer: fine)').matches) {
      lenis = new Lenis({ lerp: 0.08, wheelMultiplier: 0.85, smoothWheel: true });
      lenis.on('scroll', ScrollTrigger.update);
      tick = (time) => lenis.raf(time * 1000);
      gsap.ticker.add(tick);
      gsap.ticker.lagSmoothing(0);
    }

    const context = gsap.context(() => {
      const hero = page.querySelector('.cp-hero');
      const art = page.querySelector('.cp-hero-art');

      // Mở đầu: bản đồ lắng xuống, tiêu đề trồi lên theo dòng, chân trang hiện sau.
      // GSAP đọc translate(-50%, -50%) của CSS thành px; đặt lại về 0 rồi dùng phần trăm để không bị dịch hai lần.
      gsap.set(art, { x: 0, y: 0, xPercent: -50, yPercent: -50 });
      gsap.from(art, { scale: 1.08, opacity: 0, duration: 2.2, ease: 'expo.out' });
      const heading = SplitText.create(hero.querySelector('[data-split]'), { type: 'lines', mask: 'lines', linesClass: 'ln' });
      gsap.from(heading.lines, { yPercent: 112, duration: 1.5, ease: 'expo.out', stagger: 0.1, delay: 0.35 });
      gsap.from(hero.querySelectorAll('[data-hero-fade]'), { opacity: 0, y: 14, duration: 1.2, ease: 'expo.out', stagger: 0.12, delay: 0.85 });

      // Rời mở đầu: bản đồ trôi chậm hơn trang và phóng nhẹ, chữ bay lên và mờ dần.
      gsap.timeline({ defaults: { ease: 'none' }, scrollTrigger: { trigger: hero, start: 'top top', end: 'bottom top', scrub: 0.6 } })
        .to(art, { yPercent: -45, scale: 1.06 }, 0)
        .to('.cp-hero-copy', { y: -90, opacity: 0 }, 0)
        .to('.cp-hero-pulse', { y: -40, opacity: 0 }, 0);

      // Hành trình: khung bản đồ trồi vào khi cảnh tới, rồi bản đồ phóng dần theo ba bước.
      gsap.fromTo('.journey-map', { y: 90, scale: 0.94 }, { y: 0, scale: 1, ease: 'none', scrollTrigger: { trigger: '.journey', start: 'top bottom', end: 'top top', scrub: 0.6 } });
      gsap.fromTo('.journey-map-art', { scale: 1.06 }, { scale: 1.26, ease: 'none', scrollTrigger: { trigger: '.journey', start: 'top top', end: 'bottom bottom', scrub: 0.8 } });

      // Quanh bạn: bản đồ thu về dần như máy ảnh lùi ra khi bán kính nở.
      gsap.fromTo('.radius-map', { scale: 1.14 }, { scale: 1, ease: 'none', scrollTrigger: { trigger: '.radius', start: 'top top', end: 'bottom bottom', scrub: 0.8 } });

      // Tiêu đề các phần sau trồi theo dòng khi cuộn tới.
      for (const element of page.querySelectorAll('.ops [data-split], .cp-end [data-split]')) {
        SplitText.create(element, {
          type: 'lines', mask: 'lines', linesClass: 'ln', autoSplit: true,
          onSplit: (self) => gsap.from(self.lines, { yPercent: 110, duration: 1.2, ease: 'expo.out', stagger: 0.08, scrollTrigger: { trigger: element, start: 'top 85%', once: true } }),
        });
      }

      // Vận hành: bảng nghiêng nằm rồi dựng thẳng lên khi cuộn qua.
      gsap.fromTo('.ops-board', { rotateX: 18, scale: 0.9, y: 70 }, { rotateX: 0, scale: 1, y: 0, ease: 'none', scrollTrigger: { trigger: '.ops-board', start: 'top bottom', end: 'top 22%', scrub: 0.6 } });

      // Kết: đường nhịp tim tự vẽ theo cuộn.
      gsap.fromTo('.cp-end-pulse .pulse-run', { strokeDashoffset: 1 }, { strokeDashoffset: 0, ease: 'none', scrollTrigger: { trigger: '.cp-end', start: 'top 85%', end: 'top 15%', scrub: 0.6 } });
    }, page);

    return () => {
      context.revert();
      if (tick) gsap.ticker.remove(tick);
      lenis?.destroy();
    };
  }, [root]);

  return null;
}
