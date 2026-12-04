(() => {
  'use strict';
  if (document.currentScript?.isCurrentScene?.() === false) return;
  window.WakkuFxBg?.stop?.();

  const scene = document.createElement('div');
  scene.setAttribute('aria-hidden', 'true');
  scene.style.cssText = 'position:fixed;inset:0;overflow:hidden;pointer-events:none;z-index:0;background:radial-gradient(ellipse at 66% 19%,#fff9d9 1%,transparent 52%),linear-gradient(124deg,#92a78b,#dfdfaf 45%,#f1dfae 71%,#b8c19a)';
  document.body.prepend(scene);
  const reduced = matchMedia('(prefers-reduced-motion: reduce)');
  const animations = [];
  function sway(node, frames, duration) {
    const animation = node.animate(frames, { duration, iterations: Infinity, direction: 'alternate', easing: 'ease-in-out' });
    animations.push(animation);
    if (reduced.matches) animation.pause();
  }

  // Paint each canopy once. Separate focal planes move independently in the breeze.
  function canopy(seed, side, position, opacity, blur) {
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = 840;
    canvas.style.cssText = 'position:absolute;width:min(85vmax,1050px);height:auto;' + position +
      ';opacity:' + opacity + ';filter:blur(' + blur + 'px);transform-origin:' + side + ' top';
    scene.append(canvas);
    const pen = canvas.getContext('2d');
    const random = () => { seed = (Math.imul(1664525, seed) + 1013904223) >>> 0; return seed / 4294967296; };
    if (side === 'right') { pen.translate(840, 0); pen.scale(-1, 1); }
    function leaf(x, y, angle, length) {
      pen.save();
      pen.translate(x, y); pen.rotate(angle);
      pen.fillStyle = random() < .4 ? '#758754' : '#405e49';
      pen.beginPath(); pen.moveTo(0, 0);
      pen.bezierCurveTo(length * .27, -length * .24, length * .72, -length * .23, length, -length * .09);
      pen.bezierCurveTo(length * .7, length * .2, length * .29, length * .25, 0, 0);
      pen.fill(); pen.restore();
    }
    function branch(x, y, angle, length, depth) {
      const bend = (random() - .36) * .38, dx = Math.cos(angle), dy = Math.sin(angle);
      const endX = x + length * Math.cos(angle + bend), endY = y + length * Math.sin(angle + bend);
      pen.strokeStyle = '#4a5d41'; pen.lineWidth = depth * depth * .45 + 1; pen.lineCap = 'round';
      pen.beginPath(); pen.moveTo(x, y);
      pen.quadraticCurveTo(x + length * dx * .58, y + length * dy * .58, endX, endY); pen.stroke();
      if (depth <= 1) {
        for (let i = 1; i <= 5; i++) {
          const f = i / 5;
          leaf(x + (endX - x) * f, y + (endY - y) * f, angle + (i % 2 ? 1 : -1) * (.48 + random() * .65), 24 + random() * 34);
        }
      }
      if (!depth) return;
      branch(endX, endY, angle + bend - .32 - random() * .33, length * (.64 + random() * .15), depth - 1);
      branch(endX, endY, angle + bend + .31 + random() * .4, length * (.64 + random() * .16), depth - 1);
    }
    branch(-38, 27, .53, 198, 4);
    branch(-60, 220, .15, 143, 3);
    sway(canvas, [{transform:'rotate(-1.4deg)'}, {transform:'rotate(1.8deg) translateY(0.7%)'}], 7400 + random() * 3500);
  }
  canopy(832, 'right', 'right:-12vmax;top:-8vmax', .28, 5);
  const light = document.createElement('div');
  light.style.cssText = 'position:absolute;inset:-8%;background:conic-gradient(from 174deg at 74% -16%,transparent 0deg,rgba(255,249,204,.48) 8deg,transparent 13deg,transparent 19deg,rgba(255,255,225,.38) 24deg,transparent 31deg);filter:blur(11px)';
  scene.append(light);
  sway(light, [{opacity:.55,transform:'translateX(-1.4%)'}, {opacity:1,transform:'translateX(1.8%)'}], 9000);
  canopy(449, 'left', 'left:-10vmax;top:-5vmax', .52, 1.8);
  function motion() { animations.forEach(a => reduced.matches ? a.pause() : a.play()); }
  reduced.addEventListener('change', motion);
  window.WakkuFxBg = { stop() {
    reduced.removeEventListener('change', motion);
    animations.forEach(a => a.cancel());
    scene.remove();
  } };
})();
