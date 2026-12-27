import { today as zoned } from './model.ts';
/* Vision Board, carried over from the original index.html. The screens and
   rules are the same; only where the data comes from changed. Personal figures
   come from the workspace, never from this file. */
const IMG = Object.fromEntries(
  Object.entries(import.meta.glob('./img/*', { eager: true, query: '?url', import: 'default' }))
    .map(([path, url]) => [path.split('/').pop().split('.')[0], url]));

/** Today in the person's time zone, as a local date. */
const nowDate = () => { const [y, m, d] = zoned().split('-').map(Number); return new Date(y, m - 1, d); };

const BRAND = { name: 'FREEDOM MISSION', line: 'Construye tu vida.', logo: IMG.freedommission };

let MONEY, POSITION, ROADMAP, GOALS, PROTECT, BUSINESSES, VISION, STANDARD;
/** @type {{days: any, challenge: any}} */
let record = { days: {}, challenge: null };
let onDay = () => {};

/** Fill the board. `money` holds current figures in dollars; `save(day, entry)`
    is called whenever today changes. */
export function load(board, goals, money, days, challenge, save) {
  MONEY = money;
  POSITION = board.position.map((p) => ({ ...p, value: MONEY[p.metric], from: p.kind === 'down' ? money.debtBaseline : p.from }));
  ROADMAP = board.roadmap;
  GOALS = goals;
  PROTECT = board.protect;
  BUSINESSES = board.businesses;
  VISION = board.vision.map((v) => (v.metric ? { ...v, current: MONEY[v.metric] } : v));
  STANDARD = board.standard;
  record = { days, challenge };
  onDay = save;
}
/** The original four position cards. */
export const positionCards = () => '<div class="grid-2">' + POSITION.map(stat).join('') + '</div>';

function positionProgress(m) {
  if (m.value === null || m.value === undefined) return 0;
  if (m.kind === 'down') {
    if (!m.from || m.from <= m.target) return 0;
    return clamp01((m.from - m.value) / (m.from - m.target));
  }
  // below zero there is no progress to show, only distance still to cover
  if (m.kind === 'floor0' && m.value <= 0) return 0;
  return m.target ? clamp01(m.value / m.target) : 0;
}

function money(n, compact) {
  if (n === null || n === undefined) return '$—';
  var sign = n < 0 ? '-' : '';   // -$3,000 reads; $-3,000 does not
  var a = Math.abs(n);
  if (compact && a >= 1000) {
    var v = a / 1000;
    if (v >= 1000) {
      var m = v / 1000;
      return sign + '$' + (v % 1000 === 0 ? m.toFixed(0) : m.toFixed(1)) + 'M';
    }
    return sign + '$' + Math.round(v) + 'K';
  }
  return sign + '$' + Math.round(a).toLocaleString('en-US');
}

function pct(ratio) {
  return Math.round(ratio * 100) + '%';
}

function num(n) {
  return n === null || n === undefined ? 0 : n;
}

function clamp01(n) {
  return Math.max(0, Math.min(1, n));
}

function esc(s) {
  return String(own(s)).replace(/&/g, '&amp;').replace(/</g, '&lt;')
    .replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}

function pad2(n) { return (n < 10 ? '0' : '') + n; }

function dayKey(d) {
  d = d || nowDate();
  return d.getFullYear() + '-' + pad2(d.getMonth() + 1) + '-' + pad2(d.getDate());
}

function weekKeys() {
  var now = nowDate();
  var since = (now.getDay() + 6) % 7;   // days since Monday
  var out = [];
  for (var i = 0; i <= since; i++) {
    var d = new Date(now.getFullYear(), now.getMonth(), now.getDate() - since + i);
    out.push(dayKey(d));
  }
  return out;
}

function readStandard() {
  return record.days;
}

/* A day is { items: {id: 0|1|2}, saved: bool }. `saved` is the DONE button:
   the entry is filed and the circles stop responding. A day that does not
   exist yet is created blank; earlier days are never touched. */
function standardDay(key) {
  var days = record.days;
  var e = days[key];
  if (!e) {
    e = days[key] = { items: {}, saved: false };
  } else if (!e.items) {
    // entries written before DONE existed were a bare item map
    var items = {};
    for (var k in e) { if (typeof e[k] === 'number') items[k] = e[k]; }
    e = days[key] = { items: items, saved: false };
  }
  return e;
}

function cycleStandard(id) {
  var item = null;
  for (var i = 0; i < STANDARD.length; i++) {
    if (STANDARD[i].id === id) item = STANDARD[i];
  }
  if (!item) return;
  var day = standardDay(dayKey());
  if (day.saved) return;                // filed days do not move
  var states = item.na ? 3 : 2;         // n/a only where it is meaningful
  day.items[id] = ((day.items[id] || 0) + 1) % states;
  onDay(dayKey(), day);
}

function toggleSaved() {
  var day = standardDay(dayKey());
  day.saved = !day.saved;
  onDay(dayKey(), day);
}

// Counts only what was actually required. All five marked N/A is not a day.
function dayTally(day) {
  var items = (day && day.items) || {};
  var eligible = 0, done = 0;
  for (var i = 0; i < STANDARD.length; i++) {
    var v = items[STANDARD[i].id] || 0;
    if (v === 2) continue;
    eligible++;
    if (v === 1) done++;
  }
  return { eligible: eligible, done: done, full: eligible > 0 && done === eligible };
}

/* A fixed calendar window, not a rolling count: 9 Oct to 31 Dec 2026, 84
   days. It never restarts. A missed day costs the streak and nothing else —
   the dates keep advancing to the 31st either way. Start and end live in
   the saved state, written on first run, so the window stays put even if
   the defaults ever move. */
function challengeWindow() {
  return record.challenge;
}

function parseKey(k) {
  var a = k.split('-');
  return new Date(+a[0], +a[1] - 1, +a[2]);
}

function isSunday(d) { return d.getDay() === 0; }

/* Every date in the window as one continuous sequence — the challenge is
   one run, not three months. Each entry already carries the state its
   circle draws, plus a flag on the first of November and December so the
   map keeps a quiet sense of where the months turn.

   Sundays are recovery by the calendar, never by a checkbox: they are not
   completed, not missed, and they are out of the denominator. Rest that was
   planned is not a gap in the record. */
function missionMap() {
  var all = readStandard();
  var w = challengeWindow();
  var cur = parseKey(w.start);
  var end = parseKey(w.end);
  var todayK = dayKey();
  var days = [], completed = 0, missed = 0, recovery = 0;

  while (cur <= end) {
    var k = dayKey(cur);
    var e = all[k];
    var state;
    if (isSunday(cur)) { state = 'recovery'; recovery++; }
    else if (k > todayK) state = 'future';
    else if (e && e.saved && dayTally(e).full) { state = 'done'; completed++; }
    else if (k === todayK) state = 'open';
    else { state = 'miss'; missed++; }

    days.push({
      key: k,
      state: state,
      today: k === todayK,
      // day 1 opens the run, so only later months count as a transition
      monthStart: days.length > 0 && cur.getDate() === 1,
      month: cur.getMonth()
    });
    cur = new Date(cur.getFullYear(), cur.getMonth(), cur.getDate() + 1);
  }
  return {
    days: days,
    total: days.length,          // 84 calendar days, the map stays whole
    eligible: days.length - recovery,  // what can actually be executed
    recovery: recovery,
    completed: completed,
    missed: missed
  };
}

/* `streak` is consecutive executed days ending today, or ending yesterday
   while today is still open, so an unfinished morning never reads as a
   failure. Recovery Sundays are stepped over: they neither add to the
   streak nor break it. The walk stops at the start of the window. */
function challenge() {
  var all = readStandard();
  var m = missionMap();
  var startD = parseKey(challengeWindow().start);
  function prev(d) {
    return new Date(d.getFullYear(), d.getMonth(), d.getDate() - 1);
  }
  var d = nowDate();
  var todayE = all[dayKey(d)];
  if (isSunday(d) || !(todayE && todayE.saved)) d = prev(d);
  var streak = 0;
  while (d >= startD) {
    if (isSunday(d)) { d = prev(d); continue; }   // rest day, keep walking
    var e = all[dayKey(d)];
    if (e && e.saved && dayTally(e).full) { streak++; d = prev(d); }
    else break;
  }
  return {
    completed: m.completed, missed: m.missed, recovery: m.recovery,
    eligible: m.eligible, streak: streak, total: m.total
  };
}

/* ======================================================================
   4. PIECES
   ====================================================================== */

function section(title, aside) {
  return '<div class="section"><span class="label">' + esc(title) +
    '</span><span class="rule"></span>' +
    (aside ? '<span class="kicker">' + esc(aside) + '</span>' : '') + '</div>';
}

function bar(value, accent) {
  return '<div class="bar' + (accent ? ' accent' : '') + '"><i style="width:' +
    (clamp01(value) * 100) + '%"></i></div>';
}

function stat(m) {
  var pr = positionProgress(m);
  var pctLabel = pct(pr) + (m.verb ? ' ' + own(m.verb) : '');
  var targetLabel = 'Meta ' + money(m.target, true) + own(m.targetSuffix || '');
  return '<div class="card stat"><span class="label">' + esc(m.label) + '</span>' +
    '<div><div class="num">' + money(m.value) + '</div>' +
    '<div style="margin-top:14px">' + bar(pr, true) + '</div>' +
    '<div class="stat-foot">' +
    '<span class="kicker">' + pctLabel + '</span>' +
    '<span class="kicker">' + targetLabel + '</span>' +
    '</div></div></div>';
}

function kv(k, v) {
  return '<div class="kv"><span class="label">' + esc(k) + '</span>' +
    '<span class="v">' + v + '</span></div>';
}

/* The brand mark, used on the lock screen and the Home header. */
function brandMark() {
  if (!BRAND.logo) return esc(BRAND.name);
  return '<img class="brand-logo" src="' + esc(BRAND.logo) + '" alt="' +
    esc(BRAND.name) + '" data-logo>' +
    '<span class="brand-text" hidden>' + esc(BRAND.name) + '</span>';
}

/* Wordmark if the file is there, the name in type if it isn't. */
function logo(b) {
  if (!b.logo) return '<span class="biz-name">' + esc(b.name) + '</span>';
  return '<img class="biz-logo" src="' + esc(IMG[b.logo] || b.logo) + '" alt="' + esc(b.name) + '"' +
    (b.logoHeight ? ' style="height:' + b.logoHeight + 'px"' : '') +
    ' data-logo>' +
    '<span class="biz-name" hidden>' + esc(b.name) + '</span>';
}

function action(text) {
  return '<div class="action"><span class="arrow">→</span>' +
    '<span class="txt">' + esc(text) + '</span></div>';
}

/* ---- photo: local file, then stock, then a quiet typographic slug ---- */

function photo(image, alt, opts) {
  opts = opts || {};
  var cls = 'vimg' + (opts.dim ? ' locked' : '') + (opts.className ? ' ' + opts.className : '');
  // No image yet: the dark gradient behind it stands in on its own. The
  // overlay already carries the name, so no typographic placeholder here.
  var inner = image
    ? '<img src="' + esc(IMG[image] || image) + '" alt="' + esc(alt) + '" loading="lazy" ' +
      'decoding="async" data-photo>' +
      '<span class="ph">' + esc(alt) + '</span>'
    : '';
  return '<div class="' + cls + '">' + inner +
    '<span class="scrim"></span>' +
    (opts.children || '') +
    '</div>';
}

/* ======================================================================
   5. SCREENS
   ====================================================================== */

// Equal spacing between milestones, so the bar reads instantly instead of
// being technically proportional and visually useless at the low end.
function levelProgress(v, levels) {
  if (v === null || v === undefined || !levels.length) return 0;
  var prev = 0;
  for (var i = 0; i < levels.length; i++) {
    if (v < levels[i]) {
      if (levels[i] <= prev) return i / levels.length; // below the first rung
      return (i + clamp01((v - prev) / (levels[i] - prev))) / levels.length;
    }
    prev = levels[i];
  }
  return 1;
}

/* The roadmap and the goal cards; the Wealth screen arranges them. */
function wealthParts(skip = []) {
  var nw = num(MONEY.netWorth);
  var p = levelProgress(nw, ROADMAP);

  var dots = ROADMAP.map(function (l, i) {
    return '<b class="' + (nw >= l ? 'on' : '') + '" style="left:' +
      ((i + 1) / ROADMAP.length * 100) + '%"></b>';
  }).join('');

  var marks = ROADMAP.map(function (l) {
    return '<span class="' + (nw >= l ? 'on' : '') + '">' + money(l, true) + '</span>';
  }).join('');

  var roadmap =
    '<div class="card card-lg">' +
    '<div class="road"><i style="width:' + (p * 100) + '%"></i>' + dots + '</div>' +
    '<div class="road-marks">' + marks + '</div></div>';

  var cards = GOALS.filter(function (g) { return !skip.includes(g.id); }).map(function (g) {
    return '<div>' +
      (g.label
        ? '<div class="kicker" style="margin:0 0 10px 4px">' + esc(g.label) + '</div>'
        : '') +
      '<div class="goal">' +
      '<div class="goal-top"><span class="pill">' + esc(g.status) + '</span></div>' +
      photo(g.image, g.name, {
        className: 'goal-media',
        dim: true,
        children:
          '<div class="goal-over">' +
          '<div style="font-size:21px;font-weight:500;letter-spacing:-0.025em">' +
          esc(g.name) + '</div>' +
          '<div class="kicker" style="margin-top:9px">Meta ' + money(g.price) +
          (g.priceNote ? ' ' + esc(g.priceNote) : '') + '</div>' +
          '</div>'
      }) +
      '<div class="goal-body">' +
      (g.purpose
        ? '<p class="muted" style="margin:0 0 16px;font-size:13.5px;line-height:1.45">' +
          esc(g.purpose) + '</p>'
        : '') +
      '<div class="label" style="margin-bottom:14px">Requisitos para desbloquear</div>' +
      '<ul class="unlock">' + g.unlock.map(function (u) {
        return '<li class="' + (u.met ? 'met' : '') + '"><i class="dot"></i><span>' + esc(u.text) +
          (u.met ? '<span class="sr"> (cumplido)</span>' : '') + '</span></li>';
      }).join('') + '</ul>' + (g.foot || '') + '</div></div></div>';
  }).join('');

  return { roadmap: roadmap, cards: cards };
}


function visionValue(g, v) {
  if (g.kind === 'money') return money(v); // money() already renders null as $—
  if (v === null || v === undefined) return '\u2014';
  if (g.kind === 'kg') return v + ' KG';
  return String(v);
}

var VISION_STATUS = {
  not_started: 'Por empezar',
  in_progress: 'En progreso',
  completed: 'Lograda'
};

function visionStatus(g) {
  // an explicit status wins: a goal can be underway before its first
  // measurement exists. Remove the field and the status derives itself again.
  if (g.status) return g.status;
  if (g.current === null || g.current === undefined) return 'not_started';
  var hit = g.direction === 'down' ? g.current <= g.target : g.current >= g.target;
  if (hit) return 'completed';
  return g.current === 0 ? 'not_started' : 'in_progress';
}

// Returns null when no honest bar can be drawn — a falling number with no
// starting point has no meaningful percentage.
function visionProgress(g) {
  if (g.kind === 'status') return null;
  if (g.direction === 'down') {
    // check the baseline before anything else: with no starting weight there
    // is no percentage to draw, and a 0% bar would claim no progress rather
    // than admit we cannot know
    if (g.from === null || g.from === undefined || g.from <= g.target) return null;
    if (g.current === null || g.current === undefined) return 0;
    return clamp01((g.from - g.current) / (g.from - g.target));
  }
  if (g.current === null || g.current === undefined) return 0;
  return clamp01(g.current / g.target);
}

function todayLabel() {
  return nowDate().toLocaleDateString('es-DO',
    { weekday: 'long', day: 'numeric', month: 'long' });
}

function standardCard() {
  var key = dayKey();
  var day = standardDay(key);

  var rows = STANDARD.map(function (it) {
    var v = day.items[it.id] || 0;
    var cls = (v === 1 ? 'on' : v === 2 ? 'off' : '') + (day.saved ? ' locked' : '');
    var dot = v === 1 ? 'done' : v === 2 ? 'na' : '';
    return '<button class="std-row ' + cls + '" data-std="' + it.id + '"' +
      (day.saved ? ' disabled' : '') + '>' +
      '<span class="std-dot ' + dot + '"><i></i></span>' +
      '<span><span class="std-name">' + esc(it.name) + '</span>' +
      '<span class="std-desc" style="display:block">' + esc(it.desc) + '</span></span>' +
      '</button>';
  }).join('');

  var t = dayTally(day);

  var wDone = 0, wEligible = 0;
  weekKeys().forEach(function (k) {
    var wt = dayTally(readStandard()[k]);
    wEligible += wt.eligible;
    wDone += wt.done;
  });

  // Saving an unfinished day is allowed — it just files as incomplete and
  // breaks the streak, rather than being silently lost.
  var btn = !day.saved
    ? '<button class="std-done" data-save="1">Listo</button>'
    : t.full
      ? '<button class="std-done saved" data-save="1">Día completado</button>'
      : '<button class="std-done partial" data-save="1">Día guardado \u00b7 Incompleto</button>';

  return '<div class="card card-lg" id="std">' + rows +
    '<div class="std-foot">' +
    '<div class="row-between" style="align-items:baseline">' +
    '<span class="label">Hoy</span>' +
    '<span class="num-sm">' + t.done +
    '<span class="faint"> / ' + t.eligible + '</span></span></div>' +
    '<div class="row-between" style="margin-top:9px;align-items:baseline">' +
    '<span class="kicker">Esta semana</span>' +
    '<span class="kicker">' + wDone + ' / ' + wEligible + '</span></div>' +
    btn +
    '</div></div>';
}

function missionMapCard() {
  var m = missionMap();
  var c = challenge();

  var dots = m.days.map(function (d) {
    var cls = d.state === 'done' ? 'done'
      : d.state === 'recovery' ? 'rec'
        : d.state === 'miss' ? 'miss' : '';
    if (d.monthStart) cls += ' mstart';
    if (d.today) cls += ' today';
    return '<i class="mm-dot ' + cls + '"></i>';
  }).join('');

  function cell(label, value) {
    return '<div><span class="kicker">' + esc(label) + '</span>' +
      '<span class="v">' + value + '</span></div>';
  }

  return '<div class="card card-lg" id="missionmap">' +
    '<div class="row-between" style="margin-bottom:20px;align-items:baseline">' +
    '<span class="kicker">' + m.total + ' días</span>' +
    '<span class="kicker">Termina el año con evidencia.</span></div>' +
    '<div class="mm-grid">' + dots + '</div>' +
    '<div class="mm-legend">' +
    '<span><i class="k-exec"></i>Cumplido</span>' +
    '<span><i class="k-rec"></i>Descanso</span>' +
    '<span><i class="k-off"></i>Sin cumplir o futuro</span>' +
    '</div>' +
    '<div class="mm-sum">' +
    cell('Cumplidos', c.completed +
      '<span class="faint" style="font-size:12px"> / ' + m.eligible + '</span>') +
    cell('Sin cumplir', String(c.missed)) +
    cell('Racha', c.streak +
      '<span class="faint" style="font-size:12px"> ' +
      (c.streak === 1 ? 'día' : 'días') + '</span>') +
    '</div></div>';
}

// Repaint just these two cards so the page keeps its scroll position.
function refreshStandard() {
  var a = document.getElementById('std');
  var b = document.getElementById('missionmap');
  if (a) a.outerHTML = standardCard();
  if (b) b.outerHTML = missionMapCard();
}

function screenLife() {
  var cards = VISION.map(function (g) {
    var st = visionStatus(g);
    var p = visionProgress(g);
    var tone = st === 'completed' ? 'done' : st === 'in_progress' ? 'on' : '';

    var headline = g.kind === 'status'
      ? esc(g.goal)
      : visionValue(g, g.target) +
        (g.suffix ? ' <span class="faint" style="font-size:14px;letter-spacing:0">' +
          esc(g.suffix) + '</span>' : '');

    var reading = g.reading
      ? '<div class="reading">' +
        '<div class="label">Leyendo ahora</div>' +
        '<div class="r-title">' + esc(g.reading.title) + '</div>' +
        '<div class="kicker">' + esc(g.reading.status) + '</div></div>'
      : '';

    var body = g.kind === 'status'
      ? ''
      : '<div class="divided">' +
        kv('Actual', visionValue(g, g.current)) +
        kv('Meta', visionValue(g, g.target)) +
        '</div>' +
        (p === null ? '' : '<div style="margin-top:16px">' + bar(p, true) + '</div>') +
        reading;

    return '<div class="goal">' +
      '<div class="goal-top"><span class="pill ' + tone + '">' +
      VISION_STATUS[st] + '</span></div>' +
      photo(g.image, g.name, {
        className: 'goal-media life',
        dim: true,   // same locked treatment as the Wealth goal cards
        children:
          '<div class="goal-over">' +
          '<div class="kicker" style="margin-bottom:8px">' + esc(g.name) + '</div>' +
          '<div style="font-size:21px;font-weight:500;letter-spacing:-0.025em;' +
          'line-height:1.2">' + headline + '</div></div>'
      }) +
      (body ? '<div class="goal-body">' + body + '</div>' : '') +
      '</div>';
  }).join('');

  var total = PROTECT.reduce(function (s, p) { return s + p.monthly; }, 0);

  var protect = '<div class="card card-lg">' +
    PROTECT.map(function (p) {
      return '<div class="line"><span class="n">' + esc(p.name) + '</span>' +
        '<span class="a">' + money(p.monthly) +
        '<span class="faint" style="font-size:12px"> / mes</span></span></div>';
    }).join('') +
    '<div class="line total"><span class="n">Total</span>' +
    '<span class="a">' + money(total) +
    '<span class="faint" style="font-size:13px"> / mes</span></span></div>' +
    '</div>';

  return '<div class="scroll">' +
    '<header class="screen-head"><h1 class="screen-title">Vida</h1>' +
    '<div class="brand-sub"><span class="kicker">Visión a 12 meses</span></div></header>' +
    '<div class="stack">' + cards + '</div>' +
    section('Proteger') + protect +
    '</div>';
}


function milestoneDone(m, value) {
  return m.done !== undefined ? m.done : value >= m.at;
}

// Milestones are spaced evenly, not proportionally: the gap from 5 to 10
// clients matters as much as the gap from 0 to 1, and even spacing is what
// reads in a glance.
function missionProgress(b) {
  var ms = b.milestones, n = ms.length, done = 0;
  while (done < n && milestoneDone(ms[done], b.value)) done++;
  if (done >= n) return 1;
  var cur = ms[done];
  if (cur.at === undefined) return done / n; // a hand-flipped gate earns no partial credit
  var prev = 0;
  for (var j = done - 1; j >= 0; j--) {
    if (ms[j].at !== undefined) { prev = ms[j].at; break; }
  }
  var frac = cur.at > prev ? (b.value - prev) / (cur.at - prev) : 0;
  return (done + clamp01(frac)) / n;
}

function currentMilestone(b) {
  for (var i = 0; i < b.milestones.length; i++) {
    if (!milestoneDone(b.milestones[i], b.value)) return b.milestones[i].name;
  }
  return 'Completo';
}

function screenBusiness() {
  var cards = BUSINESSES.map(function (b) {
    var p = missionProgress(b);
    var n = b.milestones.length;

    var dots = b.milestones.map(function (m, i) {
      return '<b class="' + (milestoneDone(m, b.value) ? 'on' : '') + '" style="left:' +
        ((i + 1) / n * 100) + '%"></b>';
    }).join('');

    var marks = b.milestones.map(function (m) {
      return '<span class="' + (milestoneDone(m, b.value) ? 'on' : '') + '">' +
        esc(m.name) + '</span>';
    }).join('');

    return '<div class="card card-lg">' +
      logo(b) +

      '<div class="label" style="margin-top:22px">Misión principal</div>' +
      '<div style="font-size:19px;font-weight:500;letter-spacing:-0.02em;margin-top:9px">' +
      esc(b.mission) + '</div>' +
      (b.countLabel
        ? '<div class="label" style="margin-top:22px">' + esc(b.countLabel) + '</div>'
        : '') +
      '<div class="num-lg" style="margin-top:' + (b.countLabel ? 9 : 16) + 'px">' + b.value +
      '<span class="faint" style="font-size:20px;letter-spacing:-0.02em"> / ' +
      b.target + '</span></div>' +

      '<div style="margin-top:26px">' +
      '<div class="road"><i style="width:' + (p * 100) + '%"></i>' + dots + '</div>' +
      '<div class="road-marks wide">' + marks + '</div></div>' +

      '<div class="divided" style="margin-top:28px">' +
      (b.showCurrentMilestone === false
        ? ''
        : kv('Hito actual', esc(currentMilestone(b)))) +
      b.money.map(function (m) {
        return kv(m.label, money(m.value) + (m.suffix
          ? '<span class="faint" style="font-size:12px"> ' + esc(m.suffix) + '</span>'
          : ''));
      }).join('') +
      '</div>' +

      '<div style="margin-top:20px">' +
      '<div class="label" style="margin-bottom:9px">' +
      esc(b.nextLabel || 'Siguiente acción') + '</div>' +
      action(b.action) + '</div>' +
      '</div>';
  }).join('');

  return '<div class="scroll">' +
    '<header class="screen-head">' +
    '<h1 class="brand-title">Negocios</h1>' +
    '<div class="brand-sub"><span class="kicker">Construye los motores.</span></div>' +
    '</header>' +
    '<div class="stack">' + cards + '</div></div>';
}

/** The period the mission map is drawing. */
export const windowOf = () => (record.challenge || { start: "", end: "" });

/* The original board was written in English; these are its own texts. */
const OWN = {
  'Monthly Income': 'Ingreso mensual', Books: 'Libros', Body: 'Cuerpo', 'Family Experience': 'Experiencia familiar', '/ month': '/ mes', '/ mo': '/ mes', 'in 12 months': 'en 12 meses', 'In progress': 'En progreso', 'Take Parents on 1 Major Trip': 'Llevar a mis padres a un gran viaje',
  'First 10 Clients': 'Primeros 10 clientes', 'First 10 Paid Subscribers': 'Primeros 10 suscriptores pagos', '4 Profitable Events / 12 Months': '4 eventos rentables en 12 meses', 'Events completed': 'Eventos completados', Revenue: 'Ingresos', 'Total revenue': 'Ingresos totales', 'Total profit': 'Ganancia total', MRR: 'Ingreso recurrente',
  'Launch Sales': 'Lanzar ventas', '1st Client': '1.er cliente', '5 Clients': '5 clientes', '10 Clients': '10 clientes', 'V1 Live': 'V1 en vivo', '1st Paid Subscriber': '1.er suscriptor', '5 Paid Subscribers': '5 suscriptores', '10 Paid Subscribers': '10 suscriptores', 'Event 1': 'Evento 1', 'Event 2': 'Evento 2', 'Event 3': 'Evento 3', 'Event 4': 'Evento 4',
  'Next event': 'Próximo evento', Placeholder: 'Por definir', 'Contact 10 qualified prospects': 'Contactar 10 prospectos calificados', 'Record remaining exercise videos': 'Grabar los videos de ejercicios que faltan', "Dad's First Car": 'El primer auto de papá', 'Family mission': 'Misión familiar', 'Buy my father his first car.': 'Comprarle a mi padre su primer auto.', cash: 'en efectivo',
  'Consumer Debt = $0': 'Deuda de consumo en $0', '$6,000 fully saved in cash': '$6,000 ahorrados en efectivo', 'Emergency cash remains intact': 'El fondo de emergencia queda intacto', 'No financing': 'Sin financiamiento', 'Purchase must not reduce business operating capital': 'La compra no reduce el capital de los negocios', '$100,000 Net Worth': 'Patrimonio de $100,000', '$50,000 Liquid Net Worth': 'Patrimonio líquido de $50,000', '$0 Consumer Debt': 'Deuda de consumo en $0', 'Purchase 100% Cash': 'Compra 100% en efectivo', '$300,000 Net Worth': 'Patrimonio de $300,000', '$100,000+ Liquid Net Worth': 'Patrimonio líquido de $100,000 o más', 'Emergency Reserve Complete': 'Reserva de emergencia completa', 'Business Capital Untouched': 'Capital de los negocios intacto',
  'My Life': 'Mi vida', Parents: 'Padres', Daughter: 'Hija', Sister: 'Hermana', 'Future wealth': 'Riqueza futura', 'Current income': 'Ingreso actual', Train: 'Entrenar', 'Physical capacity': 'Capacidad física', Read: 'Leer', Knowledge: 'Conocimiento', Mindset: 'Mentalidad', 'Mental clarity': 'Claridad mental', 'Net Worth': 'Patrimonio', 'Liquid Net Worth': 'Patrimonio líquido', Debt: 'Deuda', cleared: 'pagada', '/mo': '/mes'
};
export const own = (x) => (Object.hasOwn(OWN, x) ? OWN[x] : x);

export { BRAND, brandMark, challenge, cycleStandard, dayTally, esc, missionMapCard, pct, photo, refreshStandard,
  screenBusiness, screenLife, section, standardCard, standardDay, todayLabel, toggleSaved, wealthParts };
