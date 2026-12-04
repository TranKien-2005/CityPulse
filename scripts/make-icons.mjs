/* Dựng lại biểu tượng PWA: nền giấy, đường nhịp mực, đoạn đỉnh nhịp màu nhấn. Chạy: node scripts/make-icons.mjs */
import sharp from 'sharp';
import { fileURLToPath } from 'node:url';

const pulse = 'M2 12.5h4.2l2.3-5.6 3.4 11 2.6-7.4 1.7 2h5.8';
const svg = (size) => Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 512 512">
  <rect width="512" height="512" fill="#ececee"/>
  <g fill="none" stroke-linecap="round" stroke-linejoin="round" transform="translate(256 262) scale(13.5) translate(-12 -12.5)">
    <path d="${pulse}" stroke="#0b0c0e" stroke-width="1.7"/>
    <path d="M6.2 12.5l2.3-5.6 3.4 11" stroke="#2b4dff" stroke-width="1.7"/>
  </g>
</svg>`);

for (const size of [192, 512]) {
  const target = fileURLToPath(new URL(`../web/public/icons/citypulse-${size}.png`, import.meta.url));
  await sharp(svg(size)).png().toFile(target);
}
console.log('Đã tạo biểu tượng 192 và 512 px.');
