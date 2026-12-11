/* Forge Athletic — nav, scroll progress, reveal, booking form */

(function () {
  'use strict';

  /* ---------- mobile menu ---------- */
  var btn = document.getElementById('menuBtn');
  var links = document.getElementById('navLinks');

  if (btn && links) {
    btn.addEventListener('click', function () {
      var open = links.classList.toggle('open');
      btn.setAttribute('aria-expanded', open ? 'true' : 'false');
      btn.textContent = open ? 'Close' : 'Menu';
    });
    links.addEventListener('click', function (e) {
      if (e.target.tagName === 'A' && links.classList.contains('open')) {
        links.classList.remove('open');
        btn.setAttribute('aria-expanded', 'false');
        btn.textContent = 'Menu';
      }
    });
  }

  /* ---------- scroll progress ---------- */
  var bar = document.getElementById('progress');
  if (bar) {
    var tick = function () {
      var h = document.documentElement.scrollHeight - window.innerHeight;
      var pct = h > 0 ? (window.scrollY / h) * 100 : 0;
      bar.style.width = Math.min(100, Math.max(0, pct)) + '%';
    };
    window.addEventListener('scroll', tick, { passive: true });
    window.addEventListener('resize', tick);
    tick();
  }

  /* ---------- scroll reveal ---------- */
  var items = document.querySelectorAll('.reveal');
  if (items.length) {
    if (!('IntersectionObserver' in window) ||
        window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      for (var i = 0; i < items.length; i++) items[i].classList.add('in');
    } else {
      var io = new IntersectionObserver(function (entries) {
        entries.forEach(function (entry) {
          if (entry.isIntersecting) {
            entry.target.classList.add('in');
            io.unobserve(entry.target);
          }
        });
      }, { rootMargin: '0px 0px -8% 0px', threshold: 0.08 });
      for (var j = 0; j < items.length; j++) io.observe(items[j]);
    }
  }

  /* ---------- booking form ---------- */
  var form = document.getElementById('trialForm');
  if (!form) return;

  var thanks = document.getElementById('thanks');
  var failure = document.getElementById('failure');
  var refOut = document.getElementById('ref');
  var submit = form.querySelector('button[type="submit"]');
  var EMAIL = /^[^\s@]+@[^\s@]+\.[a-z]{2,}$/i;
  var ENDPOINT = '/api/trials';

  function mark(el, ok, message) {
    var field = el.closest('.field');
    if (!field) return ok;
    field.classList.toggle('invalid', !ok);
    el.setAttribute('aria-invalid', ok ? 'false' : 'true');
    var err = field.querySelector('.err');
    if (err && message) err.textContent = message;
    return ok;
  }

  function validate(el) {
    if (el.type === 'checkbox') return mark(el, el.checked);
    var v = el.value.trim();
    if (el.id === 'email') return mark(el, EMAIL.test(v));
    if (el.id === 'phone') return mark(el, v.replace(/\D/g, '').length >= 7);
    if (el.hasAttribute('required')) return mark(el, v.length > 0);
    return true;
  }

  function payload() {
    return {
      name: document.getElementById('name').value.trim(),
      email: document.getElementById('email').value.trim(),
      phone: document.getElementById('phone').value.trim(),
      program: document.getElementById('program').value,
      when: document.getElementById('when').value,
      message: document.getElementById('message').value.trim(),
      consent: document.getElementById('consent').checked,
      website: document.getElementById('website') ? document.getElementById('website').value : ''
    };
  }

  function showFailure(text) {
    failure.classList.add('on');
    failure.querySelector('p').textContent = text;
  }

  form.addEventListener('submit', function (e) {
    e.preventDefault();

    var fields = form.querySelectorAll('input[required], select[required]');
    var firstBad = null;
    for (var i = 0; i < fields.length; i++) {
      if (!validate(fields[i]) && !firstBad) firstBad = fields[i];
    }
    if (firstBad) { firstBad.focus(); return; }

    failure.classList.remove('on');
    submit.disabled = true;
    var label = submit.textContent;
    submit.textContent = 'Sending…';

    fetch(ENDPOINT, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload())
    })
      .then(function (res) {
        return res.json().catch(function () { return {}; }).then(function (body) {
          return { status: res.status, body: body };
        });
      })
      .then(function (r) {
        if (r.status === 201) {
          form.style.display = 'none';
          thanks.classList.add('on');
          if (refOut && r.body.id) refOut.textContent = r.body.id.slice(0, 8).toUpperCase();
          thanks.scrollIntoView({ behavior: 'smooth', block: 'center' });
          return;
        }
        if (r.status === 422 && r.body.errors) {
          Object.keys(r.body.errors).forEach(function (key) {
            var el = document.getElementById(key);
            if (el) mark(el, false, r.body.errors[key]);
          });
          var firstKey = Object.keys(r.body.errors)[0];
          var firstEl = firstKey && document.getElementById(firstKey);
          if (firstEl) firstEl.focus();
          showFailure('Check the highlighted fields and send again.');
          return;
        }
        if (r.status === 429) {
          showFailure('Too many requests from this connection. Try again in a few minutes.');
          return;
        }
        showFailure('Something went wrong on our side. Call the front desk on +234 800 000 0000.');
      })
      .catch(function () {
        showFailure('Could not reach the booking service. Start the server with "npm start", or call +234 800 000 0000.');
      })
      .then(function () {
        submit.disabled = false;
        submit.textContent = label;
      });
  });

  form.addEventListener('input', function (e) {
    var field = e.target.closest('.field');
    if (field && field.classList.contains('invalid')) validate(e.target);
  });

  form.addEventListener('change', function (e) {
    if (e.target.type === 'checkbox' || e.target.tagName === 'SELECT') validate(e.target);
  });
})();

/* ---------- admin ---------- */
(function () {
  'use strict';
  var list = document.getElementById('trials');
  if (!list) return;

  var gate = document.getElementById('gate');
  var gateForm = document.getElementById('gateForm');
  var tokenInput = document.getElementById('token');
  var panel = document.getElementById('panel');
  var count = document.getElementById('count');
  var KEY = 'forge_admin_token';

  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }

  function render(rows) {
    count.textContent = rows.length + (rows.length === 1 ? ' request' : ' requests');
    if (!rows.length) {
      list.innerHTML = '<p class="empty">No trial requests yet. Submit the booking form to see one here.</p>';
      return;
    }
    list.innerHTML = rows.map(function (r) {
      var when = new Date(r.createdAt).toLocaleString('en-GB', {
        day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit'
      });
      return '<article class="tcard' + (r.status === 'contacted' ? ' done' : '') + '">' +
        '<div>' +
          '<h3>' + esc(r.name) + '</h3>' +
          '<p class="who">' + esc(r.email) + ' · ' + esc(r.phone) + '</p>' +
          '<p class="who" style="margin-top:6px">' + esc(r.program) + ' — ' + esc(r.when || 'any time') + '</p>' +
          (r.message ? '<p class="msg">' + esc(r.message) + '</p>' : '') +
        '</div>' +
        '<div class="side">' +
          '<p class="when">' + esc(when) + '</p>' +
          '<p class="when">' + esc(String(r.id).slice(0, 8).toUpperCase()) + '</p>' +
          '<button class="mini-btn" data-id="' + esc(r.id) + '" data-status="' +
            (r.status === 'contacted' ? 'new' : 'contacted') + '">' +
            (r.status === 'contacted' ? 'Reopen' : 'Mark contacted') +
          '</button>' +
        '</div>' +
      '</article>';
    }).join('');
  }

  function load(token) {
    return fetch('/api/trials', { headers: { 'x-admin-token': token } })
      .then(function (res) {
        if (res.status === 401) throw new Error('unauthorised');
        return res.json();
      })
      .then(function (body) {
        gate.style.display = 'none';
        panel.style.display = 'block';
        sessionStorage.setItem(KEY, token);
        render(body.trials || []);
      });
  }

  gateForm.addEventListener('submit', function (e) {
    e.preventDefault();
    var token = tokenInput.value.trim();
    if (!token) return;
    load(token).catch(function () {
      tokenInput.closest('.field').classList.add('invalid');
      sessionStorage.removeItem(KEY);
    });
  });

  list.addEventListener('click', function (e) {
    var b = e.target.closest('.mini-btn');
    if (!b) return;
    var token = sessionStorage.getItem(KEY);
    fetch('/api/trials/' + b.dataset.id, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json', 'x-admin-token': token },
      body: JSON.stringify({ status: b.dataset.status })
    }).then(function () { return load(token); });
  });

  var saved = sessionStorage.getItem(KEY);
  if (saved) load(saved).catch(function () { sessionStorage.removeItem(KEY); });
})();

/* ---------- counters ---------- */
(function () {
  'use strict';
  var nums = document.querySelectorAll('[data-count]');
  if (!nums.length) return;

  if (!('IntersectionObserver' in window) ||
      window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
    nums.forEach(function (n) { n.textContent = n.dataset.count; });
    return;
  }

  function run(el) {
    var target = Number(el.dataset.count) || 0;
    var start = performance.now();
    var dur = 900;
    function step(now) {
      var p = Math.min(1, (now - start) / dur);
      var eased = 1 - Math.pow(1 - p, 3);
      el.textContent = Math.round(target * eased);
      if (p < 1) requestAnimationFrame(step);
      else el.textContent = target;
    }
    requestAnimationFrame(step);
  }

  var io = new IntersectionObserver(function (entries) {
    entries.forEach(function (e) {
      if (e.isIntersecting) { run(e.target); io.unobserve(e.target); }
    });
  }, { threshold: 0.6 });

  nums.forEach(function (n) { io.observe(n); });
})();

/* ---------- section rail ---------- */
(function () {
  'use strict';
  var links = document.querySelectorAll('[data-rail]');
  var sections = document.querySelectorAll('[data-section]');
  if (!links.length || !sections.length) return;

  function sync() {
    var mid = window.scrollY + window.innerHeight * 0.35;
    var current = '';
    sections.forEach(function (s) {
      if (s.offsetTop <= mid) current = s.dataset.section;
    });
    links.forEach(function (a) {
      a.classList.toggle('on', a.dataset.rail === current);
    });
  }

  window.addEventListener('scroll', sync, { passive: true });
  window.addEventListener('resize', sync);
  sync();
})();

/* ---------- testimonial slider ---------- */
(function () {
  'use strict';
  var track = document.getElementById('quotesTrack');
  var prev = document.getElementById('prev');
  var next = document.getElementById('next');
  if (!track || !prev || !next) return;

  function step() {
    var card = track.querySelector('.quote');
    return card ? card.getBoundingClientRect().width + 20 : 340;
  }

  function update() {
    var max = track.scrollWidth - track.clientWidth - 4;
    prev.disabled = track.scrollLeft <= 4;
    next.disabled = track.scrollLeft >= max;
  }

  prev.addEventListener('click', function () { track.scrollBy({ left: -step(), behavior: 'smooth' }); });
  next.addEventListener('click', function () { track.scrollBy({ left: step(), behavior: 'smooth' }); });
  track.addEventListener('scroll', update, { passive: true });
  window.addEventListener('resize', update);
  update();

  track.addEventListener('keydown', function (e) {
    if (e.key === 'ArrowRight') { e.preventDefault(); next.click(); }
    if (e.key === 'ArrowLeft') { e.preventDefault(); prev.click(); }
  });
})();

/* ---------- newsletter (demo) ---------- */
(function () {
  'use strict';
  var form = document.getElementById('news');
  if (!form) return;
  var input = document.getElementById('newsEmail');
  var note = document.getElementById('newsNote');
  var EMAIL = /^[^\s@]+@[^\s@]+\.[a-z]{2,}$/i;

  form.addEventListener('submit', function (e) {
    e.preventDefault();
    if (!EMAIL.test(input.value.trim())) {
      note.textContent = 'That email doesn\u2019t look right.';
      note.style.color = '#ff7a7a';
      input.focus();
      return;
    }
    note.textContent = 'Added. One message a month, and you can leave any time.';
    note.style.color = 'var(--acid)';
    form.reset();
  });
})();

/* ---------- subnav ---------- */
(function () {
  'use strict';
  var bar = document.getElementById('subnav');
  var hero = document.getElementById('top');
  if (!bar || !hero) return;

  function sync() {
    var trigger = hero.offsetHeight - 80;
    bar.classList.toggle('show', window.scrollY > trigger);
  }
  window.addEventListener('scroll', sync, { passive: true });
  window.addEventListener('resize', sync);
  sync();
})();

/* ---------- programme tabs ---------- */
(function () {
  'use strict';
  var tabs = Array.prototype.slice.call(document.querySelectorAll('.tab'));
  if (!tabs.length) return;

  function select(tab) {
    tabs.forEach(function (t) {
      var panel = document.getElementById(t.getAttribute('aria-controls'));
      var on = t === tab;
      t.classList.toggle('on', on);
      t.setAttribute('aria-selected', on ? 'true' : 'false');
      if (panel) {
        panel.classList.toggle('on', on);
        if (on) panel.removeAttribute('hidden');
        else panel.setAttribute('hidden', '');
      }
    });
  }

  tabs.forEach(function (tab, i) {
    tab.addEventListener('click', function () { select(tab); });
    tab.addEventListener('keydown', function (e) {
      var next = null;
      if (e.key === 'ArrowRight') next = tabs[(i + 1) % tabs.length];
      if (e.key === 'ArrowLeft') next = tabs[(i - 1 + tabs.length) % tabs.length];
      if (next) { e.preventDefault(); next.focus(); select(next); }
    });
  });
})();

/* ---------- gallery lightbox ---------- */
(function () {
  'use strict';
  var items = Array.prototype.slice.call(document.querySelectorAll('.cf, .gitem'));
  var lb = document.getElementById('lb');
  if (!items.length || !lb) return;

  var img = document.getElementById('lbImg');
  var cap = document.getElementById('lbCap');
  var btnClose = document.getElementById('lbClose');
  var btnPrev = document.getElementById('lbPrev');
  var btnNext = document.getElementById('lbNext');
  var index = 0;
  var lastFocus = null;

  function show(i) {
    index = (i + items.length) % items.length;
    var fig = items[index];
    var source = fig.querySelector('img');
    img.src = fig.dataset.full || source.src;
    img.alt = source.alt || '';
    var bits = fig.querySelectorAll('figcaption span');
    cap.textContent = bits.length ? bits[0].textContent + ' — ' + bits[1].textContent : '';
  }

  function open(i) {
    lastFocus = document.activeElement;
    show(i);
    lb.removeAttribute('hidden');
    document.body.style.overflow = 'hidden';
    btnClose.focus();
  }

  function close() {
    lb.setAttribute('hidden', '');
    document.body.style.overflow = '';
    if (lastFocus) lastFocus.focus();
  }

  items.forEach(function (fig, i) {
    fig.setAttribute('tabindex', '0');
    fig.setAttribute('role', 'button');
    fig.setAttribute('aria-label', 'Enlarge image');
    fig.addEventListener('click', function () { open(i); });
    fig.addEventListener('keydown', function (e) {
      if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); open(i); }
    });
  });

  btnClose.addEventListener('click', close);
  btnPrev.addEventListener('click', function () { show(index - 1); });
  btnNext.addEventListener('click', function () { show(index + 1); });
  lb.addEventListener('click', function (e) { if (e.target === lb) close(); });

  document.addEventListener('keydown', function (e) {
    if (lb.hasAttribute('hidden')) return;
    if (e.key === 'Escape') close();
    if (e.key === 'ArrowRight') show(index + 1);
    if (e.key === 'ArrowLeft') show(index - 1);
  });
})();

/* ---------- theme toggle ---------- */
(function () {
  'use strict';
  var btn = document.getElementById('themeBtn');
  if (!btn) return;
  var root = document.documentElement;

  function current() {
    return root.dataset.theme === 'dark' ? 'dark' : 'light';
  }

  function label() {
    btn.setAttribute('aria-label', current() === 'dark' ? 'Switch to light theme' : 'Switch to dark theme');
  }

  btn.addEventListener('click', function () {
    var next = current() === 'dark' ? 'light' : 'dark';
    if (next === 'dark') root.dataset.theme = 'dark';
    else root.removeAttribute('data-theme');
    try { localStorage.setItem('forge-theme', next); } catch (e) {}
    label();
  });

  label();
})();
