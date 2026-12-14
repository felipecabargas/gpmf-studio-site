// The hero "instrument": one sample lap drives the map, the chart and the export preview,
// so scrubbing the chart shows what GPMF Studio does with a real file. Sample data only.
(function () {
  'use strict';
  var fig = document.querySelector('.instrument');
  if (!fig) return;

  var NS = 'http://www.w3.org/2000/svg';
  var LAT0 = 55.68776, LON0 = 11.69363, HZ = 18; // GoPro GPS5 samples at 18 Hz
  var START = Date.UTC(2026, 8, 14, 10, 32, 5);

  // ── Build a sample lap: a closed kart-track-like loop, in metres ──
  var raw = [], N = 720;
  for (var i = 0; i < N; i++) {
    var a = (i / N) * Math.PI * 2;
    raw.push([
      120 * Math.cos(a) + 25 * Math.cos(2 * a + 0.6),
      70 * Math.sin(a) + 20 * Math.sin(2 * a) + 10 * Math.sin(3 * a)
    ]);
  }
  // curvature and a speed profile that slows for corners
  var seg = [], curv = [], speed = [];
  for (i = 0; i < N; i++) {
    var p0 = raw[(i - 1 + N) % N], p1 = raw[i], p2 = raw[(i + 1) % N];
    var ax = p1[0] - p0[0], ay = p1[1] - p0[1], bx = p2[0] - p1[0], by = p2[1] - p1[1];
    var la = Math.hypot(ax, ay), lb = Math.hypot(bx, by);
    seg.push(lb);
    var cross = ax * by - ay * bx;
    curv.push((2 * cross) / (la * lb * Math.hypot(p2[0] - p0[0], p2[1] - p0[1]) || 1));
  }
  for (i = 0; i < N; i++) {
    var c = 0; for (var j = -18; j <= 18; j++) c = Math.max(c, Math.abs(curv[(i + j + N) % N]));
    speed.push(Math.min(22, Math.sqrt(9.81 * 1.7 / Math.max(c, 1e-4)))); // m/s, ~1.7 g grip
  }
  for (var pass = 0; pass < 6; pass++) { // smooth
    var s2 = speed.slice();
    for (i = 0; i < N; i++) s2[i] = (speed[(i - 2 + N) % N] + speed[(i - 1 + N) % N] + speed[i] + speed[(i + 1) % N] + speed[(i + 2) % N]) / 5;
    speed = s2;
  }
  // time along the lap, then resample at 18 Hz
  var tAt = [0];
  for (i = 1; i <= N; i++) tAt.push(tAt[i - 1] + seg[i - 1] / ((speed[i - 1] + speed[i % N]) / 2));
  var lapT = tAt[N], samples = [], k = 0;
  for (var t = 0; t < lapT; t += 1 / HZ) {
    while (tAt[k + 1] < t) k++;
    var f = (t - tAt[k]) / (tAt[k + 1] - tAt[k]), q0 = raw[k], q1 = raw[(k + 1) % N];
    samples.push({ t: t, x: q0[0] + (q1[0] - q0[0]) * f, y: q0[1] + (q1[1] - q0[1]) * f,
      v: speed[k] + (speed[(k + 1) % N] - speed[k]) * f, c: curv[k] });
  }
  samples.forEach(function (s, idx) {
    var prev = samples[(idx - 1 + samples.length) % samples.length];
    s.lat = (s.v * s.v * s.c) / 9.81;
    s.lon = idx ? (s.v - prev.v) * HZ / 9.81 : 0;
    s.la = LAT0 + s.y / 111320;
    s.lo = LON0 + s.x / (111320 * Math.cos(LAT0 * Math.PI / 180));
  });

  // ── Draw the map ──
  var map = fig.querySelector('.map'), W = 400, H = 230, PAD = 22;
  var xs = raw.map(function (p) { return p[0]; }), ys = raw.map(function (p) { return p[1]; });
  var minX = Math.min.apply(0, xs), maxX = Math.max.apply(0, xs), minY = Math.min.apply(0, ys), maxY = Math.max.apply(0, ys);
  var sc = Math.min((W - 2 * PAD) / (maxX - minX), (H - 2 * PAD) / (maxY - minY));
  var ox = (W - (maxX - minX) * sc) / 2, oy = (H - (maxY - minY) * sc) / 2;
  function mx(x) { return ox + (x - minX) * sc; }
  function my(y) { return H - (oy + (y - minY) * sc); }
  var d = raw.map(function (p, n) { return (n ? 'L' : 'M') + mx(p[0]).toFixed(1) + ' ' + my(p[1]).toFixed(1); }).join('') + 'Z';
  map.querySelector('.track').setAttribute('d', d);
  map.querySelector('.track-shadow').setAttribute('d', d);
  var cg = map.querySelector('.contours');
  [[80, 40, 70, 30], [320, 190, 110, 50], [330, 40, 60, 26], [60, 200, 90, 34]].forEach(function (h) {
    for (var r = 1; r <= 4; r++) {
      var pts = [];
      for (var a = 0; a <= 64; a++) {
        var th = a / 64 * Math.PI * 2, wob = 1 + 0.08 * Math.sin(th * 3 + r);
        pts.push((a ? 'L' : 'M') + (h[0] + Math.cos(th) * h[2] * r / 4 * wob).toFixed(1) + ' ' + (h[1] + Math.sin(th) * h[3] * r / 4 * wob).toFixed(1));
      }
      var p = document.createElementNS(NS, 'path'); p.setAttribute('d', pts.join('') + 'Z'); cg.appendChild(p);
    }
  });

  // ── Draw the chart ──
  var chart = fig.querySelector('.chart'), CW = 400, CH = 110, G = 2.2;
  function cx(tt) { return tt / lapT * CW; }
  function cy(g) { return CH / 2 - g / G * (CH / 2 - 6); }
  function series(key) {
    return samples.map(function (s, n) { return (n ? 'L' : 'M') + cx(s.t).toFixed(1) + ' ' + cy(s[key]).toFixed(1); }).join('');
  }
  chart.querySelector('.s-lat').setAttribute('d', series('lat'));
  chart.querySelector('.s-lon').setAttribute('d', series('lon'));

  // ── Export preview ──
  var fmt = 'csv', pre = fig.querySelector('[data-export]');
  function iso(s) { return new Date(START + s.t * 1000).toISOString().replace(/\.(\d{2})\dZ$/, '.$1Z'); }
  function exportText(idx) {
    var rows = [];
    for (var r = 0; r < 4; r++) rows.push(samples[(idx + r) % samples.length]);
    if (fmt === 'csv') {
      return 'time_s,lat,lon,speed_kmh,lateral_g,long_g\n' + rows.map(function (s) {
        return [s.t.toFixed(3), s.la.toFixed(6), s.lo.toFixed(6), (s.v * 3.6).toFixed(1), s.lat.toFixed(2), s.lon.toFixed(2)].join(',');
      }).join('\n');
    }
    if (fmt === 'gpx') {
      return rows.map(function (s) {
        return '<trkpt lat="' + s.la.toFixed(6) + '" lon="' + s.lo.toFixed(6) + '"><time>' + iso(s) + '</time></trkpt>';
      }).join('\n');
    }
    return '[\n' + rows.map(function (s) {
      return '  {"t": ' + s.t.toFixed(3) + ', "lat": ' + s.la.toFixed(6) + ', "lon": ' + s.lo.toFixed(6) + ', "speed": ' + s.v.toFixed(2) + '}';
    }).join(',\n') + '\n]';
  }

  // ── State ──
  var dot = map.querySelector('.dot'), halo = map.querySelector('.dot-halo'), cursor = chart.querySelector('.cursor');
  var rt = fig.querySelector('[data-r="t"]'), rv = fig.querySelector('[data-r="v"]');
  var current = 0, lastText = '';
  function show(idx) {
    current = (idx + samples.length) % samples.length;
    var s = samples[current];
    dot.setAttribute('cx', mx(s.x)); dot.setAttribute('cy', my(s.y));
    halo.setAttribute('cx', mx(s.x)); halo.setAttribute('cy', my(s.y));
    var X = cx(s.t); cursor.setAttribute('x1', X); cursor.setAttribute('x2', X);
    rt.textContent = Math.floor(s.t / 60) + ':' + (s.t % 60).toFixed(1).padStart(4, '0');
    rv.textContent = Math.round(s.v * 3.6);
    var txt = exportText(current - (current % 3));
    if (txt !== lastText) { pre.textContent = txt; lastText = txt; }
  }

  fig.querySelectorAll('.tabs button').forEach(function (b) {
    b.addEventListener('click', function () {
      fmt = b.dataset.fmt;
      fig.querySelectorAll('.tabs button').forEach(function (o) { o.setAttribute('aria-selected', String(o === b)); });
      lastText = ''; show(current);
    });
  });

  // Plays like the video it came from; dragging the chart takes over.
  var reduced = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  var playing = !reduced, dragging = false, last = performance.now(), pos = 0;
  var wrap = fig.querySelector('.chart-wrap');
  function scrub(e) {
    var r = chart.getBoundingClientRect();
    var fx = Math.min(Math.max((e.clientX - r.left) / r.width, 0), 0.999);
    pos = fx * samples.length; show(Math.floor(pos));
  }
  wrap.addEventListener('pointerdown', function (e) { dragging = true; playing = false; wrap.setPointerCapture(e.pointerId); scrub(e); });
  wrap.addEventListener('pointermove', function (e) { if (dragging) scrub(e); });
  wrap.addEventListener('pointerup', function () { dragging = false; });
  wrap.addEventListener('pointercancel', function () { dragging = false; });

  var visible = true;
  if ('IntersectionObserver' in window) new IntersectionObserver(function (en) { visible = en[0].isIntersecting; }).observe(fig);
  function tick(now) {
    var dt = Math.min((now - last) / 1000, 0.1); last = now;
    if (playing && visible && !document.hidden) { pos = (pos + dt * HZ) % samples.length; show(Math.floor(pos)); }
    requestAnimationFrame(tick);
  }
  show(Math.floor(samples.length * 0.18)); pos = samples.length * 0.18;
  requestAnimationFrame(tick);
})();
