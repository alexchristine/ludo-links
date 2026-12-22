/* Ludo motion: vài chuyển động chuyển thể từ ui-motion-kit (UI Motion Prompts) sang JS thuần,
   không cần React hay thư viện ngoài. Lò xo dùng ω₀ (rad/s) và ζ như spring(ω₀, ζ) trong kit.
   Khi hệ điều hành bật "giảm chuyển động", mọi thứ nhảy thẳng tới trạng thái cuối. */
(function (w) {
  'use strict';
  var mq = w.matchMedia ? w.matchMedia('(prefers-reduced-motion: reduce)') : null;
  var reduced = function () { return !!(mq && mq.matches); };
  var clamp = function (x, a, b) { a = a == null ? 0 : a; b = b == null ? 1 : b; return Math.min(b, Math.max(a, x)); };
  var lerp = function (a, b, k) { return a + (b - a) * k; };
  var seg = function (x, a, b) { return clamp((x - a) / (b - a)); };
  var easeOut = function (k) { return 1 - Math.pow(1 - clamp(k), 3); };
  var easeBack = function (k) { var c = clamp(k) - 1; return 1 + 2.9 * c * c * c + 1.9 * c * c; };

  /* Playhead: gọi fn(giây) mỗi khung hình từ 0 tới duration; tại duration mọi giá trị ở trạng thái cuối. */
  function tween(duration, fn, done) {
    var id = 0, start = 0, stopped = false;
    if (reduced()) { fn(duration); if (done) done(); return { stop: function () {} }; }
    function frame(now) {
      if (stopped) return;
      if (!start) start = now;
      var t = (now - start) / 1000;
      if (t >= duration) { fn(duration); if (done) done(); return; }
      fn(t);
      id = requestAnimationFrame(frame);
    }
    fn(0);
    id = requestAnimationFrame(frame);
    return { stop: function () { stopped = true; cancelAnimationFrame(id); } };
  }

  /* Giá trị chạy theo lò xo, ngắt giữa chừng được (giữ vận tốc). */
  function value(x, onChange) {
    var v = 0, target = x, spec = null, id = 0;
    function step(now, last) {
      var dt = Math.min(0.05, (now - last) / 1000), n = Math.max(1, Math.ceil(dt * 240)), h = dt / n;
      var k = spec[0] * spec[0], c = 2 * spec[1] * spec[0];
      for (var i = 0; i < n; i++) { v += (-k * (x - target) - c * v) * h; x += v * h; }
      if (Math.abs(x - target) < 0.0005 * spec[2] && Math.abs(v) < 0.005 * spec[2]) { x = target; v = 0; onChange(x); id = 0; return; }
      onChange(x);
      id = requestAnimationFrame(function (t) { step(t, now); });
    }
    var api = {
      get: function () { return x; },
      jump: function (to) { cancelAnimationFrame(id); id = 0; x = target = to; v = 0; onChange(x); },
      to: function (to, omega, zeta, scale) {
        target = to; spec = [omega, zeta, scale || 1];
        if (reduced()) return api.jump(to);
        if (!id) { var t0 = performance.now(); id = requestAnimationFrame(function (t) { step(t, t0); }); }
      }
    };
    onChange(x);
    return api;
  }

  /* Nhấn: lún xuống trong 0,1 s, thả ra bật lại bằng lò xo. Dùng chung cho chuột, cảm ứng và bàn phím. */
  function press(el, render, omega, zeta) {
    var p = value(0, render), downAt = -1e9, held = false, timer = 0;
    function down() { clearTimeout(timer); held = true; downAt = performance.now(); p.to(1, 40, 1); }
    function up() {
      if (!held) return; held = false;
      timer = setTimeout(function () { p.to(0, omega || 20, zeta || 0.42); }, Math.max(0, 100 - (performance.now() - downAt)));
    }
    el.addEventListener('pointerdown', down);
    ['pointerup', 'pointerleave', 'pointercancel', 'blur', 'keyup'].forEach(function (e) { el.addEventListener(e, up); });
    el.addEventListener('keydown', function (e) { if ((e.key === 'Enter' || e.key === ' ') && !e.repeat) down(); });
    return p;
  }
  function pressScale(el, depth) {
    return press(el, function (d) { el.style.transform = d ? 'scale(' + (1 - (depth || 0.05) * d).toFixed(4) + ')' : ''; });
  }

  /* Lắc đầu "không": biên độ·sin(2π·9t)·e^(−6t) trong 0,8 s. */
  function shake(el, amp) {
    return tween(0.8, function (t) {
      el.style.transform = t >= 0.8 ? '' : 'translateX(' + (amp * Math.sin(2 * Math.PI * 9 * t) * Math.exp(-6 * t)).toFixed(2) + 'px)';
    });
  }

  /* Hiện ra: mờ → rõ, trồi lên vài px. */
  function enter(el, delay, dy) {
    dy = dy == null ? 10 : dy;
    if (reduced()) return;
    el.style.opacity = 0; el.style.transform = 'translateY(' + dy + 'px)';
    setTimeout(function () {
      tween(0.3, function (t) {
        var k = easeOut(t / 0.3);
        el.style.opacity = k; el.style.transform = k >= 1 ? '' : 'translateY(' + (dy * (1 - k)).toFixed(2) + 'px)';
        if (k >= 1) el.style.opacity = '';
      });
    }, (delay || 0) * 1000);
  }

  /* SmoothCount: đếm nhanh tới số mới trong 0,62 s, phình nhẹ 5%. */
  function count(el, to, format) {
    format = format || function (n) { return String(n); };
    var from = +(el.dataset.lmN || 0);
    el.dataset.lmN = to;
    if (el._lmTw) el._lmTw.stop();
    if (from === to) { el.textContent = format(to); return; }
    el.style.display = 'inline-block';
    el._lmTw = tween(0.9, function (t) {
      el.textContent = format(t >= 0.62 ? to : Math.round(lerp(from, to, easeOut(t / 0.62))));
      var s = 1 + 0.05 * Math.sin(Math.PI * seg(t, 0, 0.7));
      el.style.transform = t >= 0.9 ? '' : 'scale(' + s.toFixed(4) + ')';
    });
  }

  /* OdometerRoll: mỗi chữ số lăn qua các số ở giữa, cột bên phải chạy trước. */
  function odometer(el, delay) {
    var text = el.textContent.trim();
    if (!/\d/.test(text) || reduced()) return;
    el.setAttribute('aria-label', text);
    el.classList.add('lm-odo');
    var cols = [], digits = text.replace(/\D/g, '').length, k = 0;
    el.innerHTML = '';
    text.split('').forEach(function (ch) {
      var s = document.createElement('span');
      s.setAttribute('aria-hidden', 'true');
      if (!/\d/.test(ch)) { s.textContent = ch; el.appendChild(s); return; }
      s.className = 'lm-odo-c';
      var strip = document.createElement('span');
      strip.className = 'lm-odo-s';
      strip.textContent = '0123456789'.split('').join('\n');
      s.appendChild(strip);
      s.appendChild(document.createTextNode(ch)); /* giữ bề rộng đúng của chữ số */
      el.appendChild(s);
      cols.push([strip, +ch, digits - 1 - k++]);
    });
    setTimeout(function () {
      tween(0.65 + 0.05 * digits, function (t) {
        cols.forEach(function (c) {
          var pos = c[1] * easeOut(seg(t, 0.05 * c[2], 0.05 * c[2] + 0.6));
          c[0].style.transform = 'translateY(' + (-pos * 1.2).toFixed(3) + 'em)';
        });
      });
    }, (delay || 0) * 1000);
  }

  /* SlidingPill: một khối nền trượt tới nút đang chọn; hai mép chạy trên hai lò xo khác nhau nên khối giãn ra khi di chuyển. */
  function pill(group, isOn) {
    var box = document.createElement('span');
    box.className = 'lm-pill';
    box.setAttribute('aria-hidden', 'true');
    group.appendChild(box); /* đặt cuối để không làm lệch :first-child của các nút */
    group.classList.add('lm-has-pill');
    var e = { l: 0, r: 0, t: 0, b: 0 }, ready = false, lastL = 0;
    function draw() {
      var maxX = group.scrollWidth, l = clamp(e.l, 0, maxX), r = clamp(e.r, 0, maxX); /* lò xo vượt đà nhưng khối không tràn khỏi nhóm */
      box.style.transform = 'translate(' + l.toFixed(2) + 'px,' + e.t.toFixed(2) + 'px)';
      box.style.width = Math.max(0, r - l).toFixed(2) + 'px';
      box.style.height = Math.max(0, e.b - e.t).toFixed(2) + 'px';
    }
    var L = value(0, function (v) { e.l = v; draw(); }), R = value(0, function (v) { e.r = v; draw(); });
    var T = value(0, function (v) { e.t = v; draw(); }), B = value(0, function (v) { e.b = v; draw(); });
    function update(jump) {
      var on = Array.prototype.filter.call(group.querySelectorAll('button'), isOn)[0];
      box.style.opacity = on ? 1 : 0;
      if (!on) return;
      var g = group.getBoundingClientRect(), r = on.getBoundingClientRect();
      var sx = group.scrollLeft, sy = group.scrollTop;
      var l = r.left - g.left + sx, rr = r.right - g.left + sx, t = r.top - g.top + sy, b = r.bottom - g.top + sy;
      box.style.borderRadius = getComputedStyle(on).borderRadius;
      if (jump || !ready) { L.jump(l); R.jump(rr); T.jump(t); B.jump(b); ready = true; lastL = l; return; }
      var sameRow = Math.abs(t - T.get()) < 4, right = l > lastL;
      if (sameRow) {
        L.to(l, right ? 11 : 19, right ? 0.72 : 0.55, 40); R.to(rr, right ? 19 : 11, right ? 0.55 : 0.72, 40);
      } else { [[L, l], [R, rr]].forEach(function (p) { p[0].to(p[1], 16, 0.6, 40); }); }
      T.to(t, 16, 0.6, 40); B.to(b, 16, 0.6, 40);
      lastL = l;
    }
    w.addEventListener('resize', function () { update(true); });
    if (document.fonts && document.fonts.ready) document.fonts.ready.then(function () { update(true); });
    update(true);
    return update;
  }

  /* PlaceholderRoll: chữ gợi ý trong ô tìm kiếm lăn qua các ví dụ; dừng khi đang gõ hoặc ô đang được chọn. */
  function placeholderRoll(input, prefix, words, every) {
    if (!words.length) return;
    var wrap = input.parentNode, cs = getComputedStyle(input);
    if (getComputedStyle(wrap).position === 'static') wrap.style.position = 'relative';
    var ov = document.createElement('span');
    ov.className = 'lm-roll';
    ov.setAttribute('aria-hidden', 'true');
    var pre = document.createElement('span'); pre.textContent = prefix + ' ';
    var slot = document.createElement('span'); slot.className = 'lm-roll-slot';
    ov.appendChild(pre); ov.appendChild(slot);
    wrap.appendChild(ov);
    var keep = input.getAttribute('placeholder') || '';
    input.setAttribute('placeholder', '');
    if (!input.getAttribute('aria-label') && !input.labels.length) input.setAttribute('aria-label', keep);
    function place() {
      ov.style.left = (input.offsetLeft + parseFloat(cs.paddingLeft) + parseFloat(cs.borderLeftWidth)) + 'px';
      ov.style.top = input.offsetTop + 'px';
      ov.style.height = input.offsetHeight + 'px';
      ov.style.width = Math.max(0, input.clientWidth - parseFloat(cs.paddingLeft) - parseFloat(cs.paddingRight)) + 'px';
      ov.style.font = cs.font;
    }
    var i = 0, cur = null;
    function show(word, animate) {
      var s = document.createElement('span');
      s.className = 'lm-roll-w'; s.textContent = word;
      slot.appendChild(s);
      if (cur) {
        var old = cur;
        if (animate) tween(0.28, function (t) {
          var k = easeOut(t / 0.28);
          old.style.transform = 'translateY(' + (-110 * k) + '%)'; old.style.opacity = 1 - k;
          s.style.transform = 'translateY(' + (110 * (1 - k)) + '%)'; s.style.opacity = k;
        }, function () { old.remove(); });
        else old.remove();
      }
      cur = s;
    }
    function paused() { return input.value || document.activeElement === input; }
    function sync() { ov.style.visibility = input.value ? 'hidden' : 'visible'; ov.classList.toggle('lm-focus', document.activeElement === input); }
    place(); show(words[0], false); sync();
    ['input', 'focus', 'blur'].forEach(function (e) { input.addEventListener(e, sync); });
    w.addEventListener('resize', place);
    if (document.fonts && document.fonts.ready) document.fonts.ready.then(place);
    if (reduced()) return;
    setInterval(function () {
      if (paused() || document.hidden) return;
      i = (i + 1) % words.length;
      show(words[i], true);
    }, (every || 2.4) * 1000);
  }

  /* NoResults: kính lúp to lắc đầu, dấu "?" bật ra. */
  var LENS = '<svg class="lm-lens" viewBox="-36 -36 72 72" width="64" height="64" fill="none" aria-hidden="true">' +
    '<circle cx="-5.7" cy="-5.7" r="21.3" fill="currentColor" fill-opacity=".08" stroke="currentColor" stroke-width="5.5"/>' +
    '<path d="M9.9 9.9 28.4 28.4" stroke="currentColor" stroke-width="5.5" stroke-linecap="round"/>' +
    '<text class="lm-q" x="-5.7" y="3.3" text-anchor="middle">?</text></svg>';
  function noResults(el) {
    var svg = el.querySelector('.lm-lens');
    if (!svg) {
      /* gói chữ (kể cả link) vào một khối để bố cục flex không tách chúng ra */
      var t = document.createElement('span'); t.className = 'lm-empty-t';
      while (el.firstChild) t.appendChild(el.firstChild);
      el.appendChild(t);
      el.insertAdjacentHTML('afterbegin', LENS); svg = el.querySelector('.lm-lens'); el.classList.add('lm-empty');
    }
    var q = svg.querySelector('.lm-q');
    tween(1.2, function (t) {
      var r = t >= 1.2 || t < 0.05 ? 0 : 20 * Math.sin(2 * Math.PI * 3.2 * (t - 0.05)) * Math.exp(-4 * (t - 0.05));
      svg.style.transform = 'scale(' + easeOut(t / 0.2).toFixed(3) + ') rotate(' + r.toFixed(2) + 'deg)';
      q.style.transform = 'scale(' + easeBack(seg(t, 0.15, 0.4)).toFixed(3) + ')';
      el.style.opacity = easeOut(t / 0.2);
    });
  }

  /* CopyFeedback: chữ trên nút đổi thành dấu tích tự vẽ + "Đã sao chép", rồi trở lại sau 1,5 s. */
  var CHECK = '<svg class="lm-check" viewBox="-20 -16 40 32" aria-hidden="true"><polyline points="-15,1 -4.5,11.5 15.5,-10" fill="none" stroke="currentColor" stroke-width="4" stroke-linecap="round" stroke-linejoin="round"/></svg>';
  function copyButton(btn, getText, label) {
    pressScale(btn, 0.06);
    var keep = null, timer = 0;
    btn.addEventListener('click', function (ev) {
      ev.preventDefault();
      var text = getText();
      (navigator.clipboard ? navigator.clipboard.writeText(text) : Promise.reject()).then(function () {
        if (keep === null) keep = btn.innerHTML;
        clearTimeout(timer);
        btn.innerHTML = CHECK + '<span>' + (label || 'Đã sao chép') + '</span>';
        btn.classList.add('lm-copied');
        var line = btn.querySelector('polyline'), len = line.getTotalLength ? line.getTotalLength() : 45;
        line.style.strokeDasharray = len;
        var svg = btn.querySelector('.lm-check');
        tween(0.3, function (t) {
          line.style.strokeDashoffset = (len * (1 - seg(t, 0.04, 0.24))).toFixed(2);
          svg.style.transform = 'scale(' + easeBack(seg(t, 0.04, 0.3)).toFixed(3) + ')';
        });
        timer = setTimeout(function () { btn.innerHTML = keep; keep = null; btn.classList.remove('lm-copied'); }, 1500);
      }).catch(function () { w.prompt('Sao chép:', text); });
    });
  }

  /* ScalePop: hộp thoại bật lên từ 72% với chút vượt đà, thu nhỏ khi đóng. */
  function popDialog(dlg, panel) {
    var busy = null;
    var open = function () {
      if (busy) busy.stop();
      dlg.showModal();
      busy = tween(0.45, function (t) {
        var s = lerp(0.72, 1, easeBack(t / 0.42));
        panel.style.transform = t >= 0.45 ? '' : 'scale(' + s.toFixed(4) + ')';
        panel.style.opacity = easeOut(t / 0.16);
      });
    };
    var close = function () {
      if (!dlg.open) return;
      if (busy) busy.stop();
      busy = tween(0.36, function (t) {
        var k = easeOut(seg(t, 0.06, 0.3)), s = lerp(1, 0.86, k);
        panel.style.transform = 'scale(' + s.toFixed(4) + ')';
        panel.style.opacity = 1 - k;
        dlg.style.setProperty('--lm-dim', (1 - k).toFixed(3));
      }, function () { dlg.close(); panel.style.transform = ''; panel.style.opacity = ''; dlg.style.removeProperty('--lm-dim'); });
    };
    dlg.addEventListener('cancel', function (e) { e.preventDefault(); close(); });
    return { open: open, close: close };
  }

  w.LudoMotion = { reduced: reduced, tween: tween, value: value, press: press, pressScale: pressScale, shake: shake, enter: enter,
    count: count, odometer: odometer, pill: pill, placeholderRoll: placeholderRoll, noResults: noResults,
    copyButton: copyButton, popDialog: popDialog, easeOut: easeOut, easeBack: easeBack, seg: seg, lerp: lerp, clamp: clamp };
})(window);
