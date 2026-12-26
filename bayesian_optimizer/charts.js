/* SVG charts. Text always goes in through textContent, since names and notes are user input. */
(function () {
  'use strict';

  const NS = 'http://www.w3.org/2000/svg';

  function el(tag, attrs, ...children) {
    const node = document.createElementNS(NS, tag);
    for (const [k, v] of Object.entries(attrs || {})) node.setAttribute(k, v);
    node.append(...children);
    return node;
  }

  function ticks(lo, hi, count) {
    // The smallest round step that gives at most `count` intervals.
    const raw = (hi - lo) / count;
    const mag = Math.pow(10, Math.floor(Math.log10(raw)));
    const step = [1, 2, 5, 10].map((m) => m * mag).find((s) => s >= raw * 0.999);
    const out = [];
    for (let v = Math.ceil(lo / step - 1e-9) * step; v <= hi + step * 1e-9; v += step) out.push(Number(v.toPrecision(12)));
    return out;
  }

  // Axis numbers: grouped, no float noise, scientific when very large or small.
  function tickLabel(v) {
    const a = Math.abs(v);
    if (a !== 0 && (a >= 1e6 || a < 1e-3)) return v.toExponential().replace('e+', 'e');
    return v.toLocaleString(undefined, { maximumFractionDigits: 6 });
  }

  // Redraws at the real pixel width, so text never scales.
  function mount(draw) {
    const box = document.createElement('div');
    box.className = 'chart';
    let width = 0;
    new ResizeObserver(() => {
      const w = Math.floor(box.clientWidth);
      if (!w || w === width) return;
      width = w;
      box.replaceChildren();
      draw(box, w);
    }).observe(box);
    return box;
  }

  function makeTip(box) {
    const tip = document.createElement('div');
    tip.className = 'tip';
    tip.hidden = true;
    box.append(tip);
    return {
      show(x, y, value, lines) {
        const strong = document.createElement('strong');
        strong.textContent = value;
        tip.replaceChildren(strong, ...lines.filter(Boolean).map((t) => {
          const d = document.createElement('div');
          d.textContent = t;
          return d;
        }));
        tip.hidden = false;
        const left = Math.min(Math.max(0, x + 12), box.clientWidth - tip.offsetWidth);
        tip.style.transform = `translate(${left}px, ${Math.max(-8, y - tip.offsetHeight - 12)}px)`;
      },
      hide() {
        tip.hidden = true;
      },
    };
  }

  // Pointer and arrow keys both move between data positions.
  function interact(svg, tip, count, xAt, show, hideMark) {
    let index = count - 1;
    const go = (i) => {
      index = Math.min(count - 1, Math.max(0, i));
      show(index);
    };
    const hide = () => {
      tip.hide();
      hideMark();
    };
    svg.setAttribute('tabindex', '0');
    const nearest = (e) => {
      const px = e.clientX - svg.getBoundingClientRect().left;
      let best = 0;
      for (let i = 1; i < count; i++) if (Math.abs(xAt(i) - px) < Math.abs(xAt(best) - px)) best = i;
      go(best);
    };
    svg.addEventListener('pointermove', nearest);
    svg.addEventListener('pointerdown', nearest);
    svg.addEventListener('pointerleave', hide);
    svg.addEventListener('focus', () => svg.matches(':focus-visible') && go(index));
    svg.addEventListener('blur', hide);
    svg.addEventListener('keydown', (e) => {
      const move = { ArrowLeft: -1, ArrowRight: 1 }[e.key];
      if (!move) return;
      e.preventDefault();
      go(index + move);
    });
  }

  function yAxis(svg, yTicks, y, left, right, unit = '') {
    for (const t of yTicks) {
      svg.append(
        el('line', { x1: left, x2: right, y1: y(t), y2: y(t), stroke: 'var(--grid)' }),
        el('text', { x: left - 8, y: y(t) + 4, 'text-anchor': 'end' }, tickLabel(t) + unit)
      );
    }
  }

  const axisWidth = (yTicks) => 14 + 7 * Math.max(...yTicks.map((t) => tickLabel(t).length));

  function paddedDomain(values, limits) {
    let lo = Math.min(...values);
    let hi = Math.max(...values);
    const pad = (hi - lo) * 0.08 || Math.abs(hi) * 0.1 || 1;
    lo -= pad;
    hi += pad;
    // Don't draw far past what's possible, but leave room for a dot on the limit.
    const room = (hi - lo) * 0.03;
    if (limits && Number.isFinite(limits.min)) lo = Math.max(lo, limits.min - room);
    if (limits && Number.isFinite(limits.max)) hi = Math.min(hi, limits.max + room);
    return hi > lo ? [lo, hi] : [lo - 1, hi + 1];
  }

  /* Results in order, with the best so far as a stepped line and the best run in orange. */
  function progress({ results, goal, bestIndex, limits, format, label, details }) {
    let best = null;
    const bests = results.map((r) => (best = best === null ? r : goal === 'min' ? Math.min(best, r) : Math.max(best, r)));
    return mount((box, width) => {
      const height = 240;
      const n = results.length;
      const [lo, hi] = paddedDomain(results, limits);
      const yTicks = ticks(lo, hi, 6);
      const m = { top: 12, right: 14, bottom: 40, left: axisWidth(yTicks) };
      const y = (v) => m.top + ((hi - v) / (hi - lo)) * (height - m.top - m.bottom);
      const x = (i) => (n === 1 ? (m.left + width - m.right) / 2 : m.left + 8 + (i / (n - 1)) * (width - m.left - m.right - 16));
      const svg = el('svg', { height, viewBox: `0 0 ${width} ${height}`, role: 'img', 'aria-label': `${label} for each run, with the best so far. The runs table lists every value.` });
      yAxis(svg, yTicks, y, m.left, width - m.right);
      const every = Math.max(1, Math.ceil(n / Math.floor((width - m.left) / 40)));
      for (let i = 0; i < n; i += every) svg.append(el('text', { x: x(i), y: height - 22, 'text-anchor': 'middle' }, String(i + 1)));
      svg.append(el('text', { x: (m.left + width - m.right) / 2, y: height - 3, 'text-anchor': 'middle' }, 'Run'));
      const d = bests.map((b, i) => (i ? `H${x(i)}V${y(b)}` : `M${x(0)},${y(b)}`)).join('');
      svg.append(el('path', { d, fill: 'none', stroke: 'var(--ink)', 'stroke-width': 1.5, 'stroke-linejoin': 'round', 'stroke-linecap': 'round' }));
      const color = (i) => (i === bestIndex ? 'var(--accent)' : 'var(--muted-dot)');
      const dots = results.map((r, i) => el('circle', { cx: x(i), cy: y(r), r: i === bestIndex ? 6 : 4.5, fill: color(i), stroke: 'var(--bg)', 'stroke-width': 2 }));
      svg.append(...dots);
      box.append(svg);
      const tip = makeTip(box);
      const reset = () => dots.forEach((c, i) => c.setAttribute('fill', color(i)));
      interact(svg, tip, n, x, (i) => {
        reset();
        dots[i].setAttribute('fill', 'var(--ink)');
        tip.show(x(i), y(results[i]), format(results[i]), [`Run ${i + 1}`, `Best so far: ${format(bests[i])}`, details(i)]);
      }, reset);
    });
  }

  /* Prediction along one setting, with the runs, the predicted best, and a band when points have low and high. */
  function effect({ param, curve, runs, best, domain, unit, format, formatValue, position, axisTicks, label }) {
    return mount((box, width) => {
      const height = 190;
      const [lo, hi] = domain;
      const yTicks = ticks(lo, hi, 5);
      const m = { top: 8, right: 12, bottom: 24, left: axisWidth(yTicks) + 10 * unit.length };
      const y = (v) => m.top + ((hi - Math.min(hi, Math.max(lo, v))) / (hi - lo)) * (height - m.top - m.bottom);
      const isChoice = param.type === 'choice';
      const hasBand = curve[0].low !== undefined;
      const inner = width - m.left - m.right;
      const x = (value) => {
        if (isChoice) return m.left + ((param.options.indexOf(value) + 0.5) / param.options.length) * inner;
        return m.left + position(value) * inner;
      };
      const svg = el('svg', { height, viewBox: `0 0 ${width} ${height}`, role: 'img', 'aria-label': `${label} by ${param.name}. Use the left and right arrow keys to read values.` });
      yAxis(svg, yTicks, y, m.left, width - m.right, unit);

      if (isChoice) {
        const slot = inner / param.options.length;
        for (const c of curve) {
          const cx = x(c.value);
          if (hasBand) svg.append(el('rect', { x: cx - 9, width: 18, y: y(c.high), height: Math.max(1, y(c.low) - y(c.high)), rx: 4, fill: 'var(--ink)', 'fill-opacity': 0.1 }));
          svg.append(el('line', { x1: cx - 13, x2: cx + 13, y1: y(c.mean), y2: y(c.mean), stroke: 'var(--ink)', 'stroke-width': 2.5, 'stroke-linecap': 'round' }));
          const text = el('text', { x: cx, y: height - 6, 'text-anchor': 'middle' }, c.value);
          const fits = Math.max(1, Math.floor(slot / 7));
          if (c.value.length > fits) text.textContent = c.value.slice(0, Math.max(1, fits - 1)) + '…';
          svg.append(text);
        }
      } else {
        if (hasBand) {
          const up = curve.map((c) => `${x(c.value)},${y(c.high)}`);
          const down = curve.map((c) => `${x(c.value)},${y(c.low)}`).reverse();
          svg.append(el('path', { d: `M${up.concat(down).join('L')}Z`, fill: 'var(--ink)', 'fill-opacity': 0.08 }));
        }
        svg.append(el('path', { d: 'M' + curve.map((c) => `${x(c.value)},${y(c.mean)}`).join('L'), fill: 'none', stroke: 'var(--ink)', 'stroke-width': 2, 'stroke-linejoin': 'round' }));
        for (const t of axisTicks) svg.append(el('text', { x: x(t), y: height - 6, 'text-anchor': 'middle' }, tickLabel(t)));
      }
      runs.forEach((r) => {
        const px = x(r.value);
        if (px < m.left - 1 || px > width - m.right + 1 || (isChoice && !param.options.includes(r.value))) return;
        svg.append(el('circle', { cx: px, cy: y(r.result), r: 4, fill: 'var(--muted-dot)', stroke: 'var(--bg)', 'stroke-width': 1.5 }));
      });
      svg.append(el('circle', { class: 'best-mark', cx: x(best.value), cy: y(best.mean), r: 6, fill: 'var(--accent)', stroke: 'var(--bg)', 'stroke-width': 2 }));
      const cursor = el('g', { visibility: 'hidden' },
        el('line', { y1: m.top, y2: height - m.bottom, stroke: 'var(--line-strong)' }),
        el('circle', { r: 5, fill: 'var(--ink)', stroke: 'var(--bg)', 'stroke-width': 2 }));
      svg.append(cursor);
      box.append(svg);
      const tip = makeTip(box);
      interact(svg, tip, curve.length, (i) => x(curve[i].value), (i) => {
        const c = curve[i];
        cursor.setAttribute('visibility', 'visible');
        cursor.setAttribute('transform', `translate(${x(c.value)},0)`);
        cursor.lastChild.setAttribute('cy', y(c.mean));
        tip.show(x(c.value), y(c.mean), format(c.mean, c.sd), [`${param.name}: ${formatValue(c.value)}`, hasBand && `Likely ${format(c.low, c.sd)} to ${format(c.high, c.sd)}`]);
      }, () => cursor.setAttribute('visibility', 'hidden'));
    });
  }

  window.Charts = { progress, effect, paddedDomain, ticks, el };
})();
