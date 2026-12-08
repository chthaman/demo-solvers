// FitTogether: a free calorie, activity and weight tracker for two people.
// All data lives in this phone's browser storage (localStorage). Use Settings → Export to back up.

const KEY = 'fittogether-data-v1';
const COLORS = ['#22c55e', '#f472b6'];

// ---------- data ----------
function defaultData() {
  return {
    profiles: [
      { id: 'p1', name: 'Husband', sex: 'male', age: 35, heightCm: 172, startWeight: 80, targetWeight: 72, goalKcal: 0, stepGoal: 8000 },
      { id: 'p2', name: 'Wife', sex: 'female', age: 32, heightCm: 160, startWeight: 66, targetWeight: 58, goalKcal: 0, stepGoal: 8000 },
    ],
    current: 'p1',
    logs: { p1: {}, p2: {} },      // logs[pid][yyyy-mm-dd] = {foods:[], ex:[], steps:0}
    weights: { p1: [], p2: [] },   // [{date, kg}]
    myFoods: [],                   // same columns as FOODS in foods.js
    gemini: { key: '', model: 'gemini-flash-latest' },
    lastWeighPrompt: '',
  };
}
let D;
try { D = JSON.parse(localStorage.getItem(KEY)) || defaultData(); } catch { D = defaultData(); }
D = Object.assign(defaultData(), D);
// one-time updates for data saved by older versions
if (D.profiles[0].name === 'Me') D.profiles[0].name = 'Husband';
if (D.gemini.model === 'gemini-2.5-flash') D.gemini.model = 'gemini-flash-latest';
const save = () => { try { localStorage.setItem(KEY, JSON.stringify(D)); } catch (e) { toast('Could not save: ' + e.message); } };

const $ = s => document.querySelector(s);
const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const iso = d => { const z = new Date(d); z.setMinutes(z.getMinutes() - z.getTimezoneOffset()); return z.toISOString().slice(0, 10); };
const today = () => iso(new Date());
let day = today();
let tab = 'today';

const prof = (pid = D.current) => D.profiles.find(p => p.id === pid);
const other = () => D.profiles.find(p => p.id !== D.current);
function log(pid = D.current, date = day) {
  D.logs[pid] = D.logs[pid] || {};
  return D.logs[pid][date] = D.logs[pid][date] || { foods: [], ex: [], steps: 0 };
}
const peek = (pid, date) => (D.logs[pid] || {})[date] || { foods: [], ex: [], steps: 0 };
function latestWeight(pid = D.current) {
  const w = [...(D.weights[pid] || [])].sort((a, b) => a.date.localeCompare(b.date));
  return w.length ? w[w.length - 1].kg : prof(pid).startWeight;
}

// ---------- calorie maths ----------
function bmr(p) {
  const kg = latestWeight(p.id);
  return 10 * kg + 6.25 * p.heightCm - 5 * p.age + (p.sex === 'male' ? 5 : -161);
}
// Daily eating goal: lightly active maintenance minus 500 kcal (about 0.5 kg/week loss)
function goalKcal(p = prof()) {
  if (p.goalKcal > 0) return p.goalKcal;
  const floor = p.sex === 'male' ? 1500 : 1200;
  return Math.max(floor, Math.round((bmr(p) * 1.375 - 500) / 10) * 10);
}
const stepKcal = (steps, pid) => Math.round(steps * 0.04 * latestWeight(pid) / 70);
const sum = (a, f) => a.reduce((s, x) => s + (f(x) || 0), 0);
function dayTotals(pid, date) {
  const L = peek(pid, date);
  const eaten = Math.round(sum(L.foods, f => f.kcal * f.qty));
  const n = {};
  NUTR_KEYS.forEach(k => n[k] = Math.round(sum(L.foods, f => (f[k] || 0) * f.qty)));
  n.goodFat = Math.max(0, n.fat - n.satFat);
  const exK = Math.round(sum(L.ex, e => e.kcal));
  const stK = stepKcal(L.steps || 0, pid);
  return { eaten, ...n, exK, stK, burned: exK + stK, steps: L.steps || 0, net: eaten - exK - stK };
}

// ---------- nutrients ----------
const NUTR_KEYS = ['protein', 'carbs', 'fat', 'satFat', 'fiber', 'sugar'];
// type: 'min' = try to reach it, 'max' = stay under it
const NUTR = [
  { k: 'protein', label: 'Protein', icon: '💪', type: 'min' },
  { k: 'fiber', label: 'Fiber', icon: '🥦', type: 'min' },
  { k: 'carbs', label: 'Carbs', icon: '🍚', type: 'max' },
  { k: 'sugar', label: 'Sugar', icon: '🍬', type: 'max' },
  { k: 'fat', label: 'Total fat', icon: '🫒', type: 'max' },
  { k: 'goodFat', label: 'Good fats (unsaturated)', icon: '🥜', type: 'info' },
  { k: 'satFat', label: 'Saturated fat (bad fat)', icon: '🧈', type: 'max' },
];
// Recommended daily targets, tuned for weight loss with prediabetes:
// protein 1.2 g per kg of target weight (keeps muscle while losing fat),
// carbs about 40% of calories, saturated fat under 7%, fiber 14 g per 1000 kcal (at least 25-30 g),
// sugar under 10% of calories, fat fills the remaining calories.
function recTargets(p) {
  const kcal = goalKcal(p);
  const protein = Math.round(Math.min(1.2 * p.targetWeight, kcal * 0.3 / 4));
  const carbs = Math.round(kcal * 0.40 / 4);
  const fat = Math.round(Math.max(kcal * 0.25, kcal - protein * 4 - carbs * 4) / 9);
  return {
    protein, carbs, fat,
    satFat: Math.round(kcal * 0.07 / 9),
    goodFat: fat - Math.round(kcal * 0.07 / 9),
    fiber: Math.round(Math.max(p.sex === 'male' ? 30 : 25, kcal / 1000 * 14)),
    sugar: Math.round(kcal * 0.10 / 4),
  };
}
function targets(p = prof()) {
  const t = recTargets(p), o = p.macros || {};
  Object.keys(o).forEach(k => { if (o[k] > 0) t[k] = o[k]; });
  return t;
}
const toFood = (a, mine) => ({ name: a[0], unit: a[1], kcal: a[2], protein: a[3] || 0, carbs: a[4] || 0, fat: a[5] || 0,
  satFat: a[6] || 0, fiber: a[7] || 0, sugar: a[8] || 0, mine });
function nutrBars(t, tg) {
  return NUTR.map(n => {
    const v = t[n.k], g = tg[n.k], pct = g ? v / g : 0;
    const over = n.type === 'max' && pct > 1, done = n.type === 'min' && pct >= 1;
    const col = over ? 'var(--red)' : done ? 'var(--green)' : n.type === 'max' ? 'var(--orange)' : n.type === 'info' ? 'var(--blue)' : 'var(--blue)';
    const word = n.type === 'min' ? 'aim' : n.type === 'max' ? 'under' : 'about';
    return `<div style="margin:6px 0"><div style="display:flex;justify-content:space-between;font-size:14px"><span>${n.icon} ${n.label}</span>
      <span><b>${v}g</b> <span class="mute">/ ${word} ${g}g ${over ? '⚠️' : done ? '✅' : ''}</span></span></div>
      <div class="bar" style="height:7px"><i style="width:${Math.min(100, pct * 100)}%;background:${col}"></i></div></div>`;
  }).join('');
}

const EXERCISES = [ // [name, MET]
  ['Walking (brisk)', 4.3], ['Walking (easy)', 3], ['Running', 9.8], ['Cycling', 7], ['Gym: weights', 5],
  ['Yoga', 2.8], ['Surya namaskar', 4], ['Swimming', 7], ['Badminton', 5.5], ['Cricket', 5],
  ['Football', 7], ['Dance / Zumba', 6.5], ['HIIT', 8], ['Skipping rope', 11], ['Stairs climbing', 8],
  ['Housework / cleaning', 3.3], ['Pilates', 3], ['Tennis', 7.3], ['Trekking / hiking', 6], ['Stretching', 2.3],
];

// ---------- UI helpers ----------
function toast(msg) { const t = $('#toast'); t.textContent = msg; t.classList.remove('hidden'); clearTimeout(t._h); t._h = setTimeout(() => t.classList.add('hidden'), 2200); }
function openSheet(html, full) { $('#sheet').innerHTML = html; $('#modal').classList.toggle('full', !!full); $('#modal').classList.remove('hidden'); $('#sheet').scrollTop = 0; }
function closeSheet() { $('#modal').classList.add('hidden'); render(); }
$('#modal').addEventListener('click', e => { if (e.target.id === 'modal') closeSheet(); });

function renderHeader() {
  $('#who').innerHTML = D.profiles.map((p, i) =>
    `<button style="--c:${COLORS[i]}" class="${p.id === D.current ? 'on' : ''}" data-p="${p.id}">${esc(p.name)}</button>`).join('');
  $('#who').querySelectorAll('button').forEach(b => b.onclick = () => { D.current = b.dataset.p; save(); render(); });
  const d = new Date(day + 'T12:00');
  $('#dateLabel').textContent = day === today() ? 'Today' : d.toLocaleDateString(undefined, { weekday: 'short', day: 'numeric', month: 'short' });
  $('#nextDay').style.visibility = day >= today() ? 'hidden' : 'visible';
}
const shift = n => { const d = new Date(day + 'T12:00'); d.setDate(d.getDate() + n); day = iso(d); render(); };
$('#prevDay').onclick = () => shift(-1);
$('#nextDay').onclick = () => shift(1);
document.querySelectorAll('nav button').forEach(b => b.onclick = () => {
  tab = b.dataset.tab; document.querySelectorAll('nav button').forEach(x => x.classList.toggle('on', x === b)); render(); window.scrollTo(0, 0);
});

function ring(pct, color, label, sub) {
  const r = 52, c = 2 * Math.PI * r, p = Math.min(1, Math.max(0, pct));
  return `<svg width="130" height="130" viewBox="0 0 130 130">
    <circle cx="65" cy="65" r="${r}" fill="none" stroke="#0b1222" stroke-width="12"/>
    <circle cx="65" cy="65" r="${r}" fill="none" stroke="${pct > 1 ? '#ef4444' : color}" stroke-width="12" stroke-linecap="round"
      stroke-dasharray="${c * p} ${c}" transform="rotate(-90 65 65)"/>
    <text x="65" y="64" text-anchor="middle" fill="#f1f5f9" font-size="24" font-weight="700">${label}</text>
    <text x="65" y="84" text-anchor="middle" fill="#94a3b8" font-size="12">${sub}</text></svg>`;
}

// ---------- views ----------
const views = {};

views.today = () => {
  const p = prof(), t = dayTotals(p.id, day), goal = goalKcal(p);
  const left = goal - t.net;
  const L = log();
  const streak = calcStreak(p.id);
  return `
  <div class="card"><div class="ringwrap">
    ${ring(t.net / goal, COLORS[D.profiles.indexOf(p)], Math.abs(left), left >= 0 ? 'kcal left' : 'kcal over')}
    <div><button class="chip" onclick="goalSheet()">🎯 Goal ${goal} kcal ✏️</button>
      <div>🍛 Eaten <b>${t.eaten}</b></div><div>🔥 Burned <b>${t.burned}</b></div>
      <div>💪 Protein <b>${t.protein}g</b> · 🥦 Fiber <b>${t.fiber}g</b></div>
      ${streak ? `<div class="mute" style="margin-top:6px">🔥 ${streak}-day logging streak</div>` : ''}</div>
  </div></div>
  <div class="card"><h3 style="display:flex;justify-content:space-between">Nutrition <button class="chip" onclick="macroSheet()">🎯 Targets ✏️</button></h3>
    ${nutrBars(t, targets(p))}
    <div class="mute">Green ✅ = reached. Orange bars are limits: stay under them. ⚠️ = over the limit.</div></div>
  <div class="card"><h3>👣 Steps</h3>
    <div style="display:flex;justify-content:space-between;align-items:end"><span class="big">${t.steps.toLocaleString()}</span><span class="mute">of ${p.stepGoal.toLocaleString()} · ${t.stK} kcal</span></div>
    <div class="bar"><i style="width:${Math.min(100, t.steps / p.stepGoal * 100)}%"></i></div>
    <button class="btn sec" onclick="stepSheet()">Enter steps</button></div>
  <div class="card"><h3>Meals (${L.foods.length})</h3>
    ${L.foods.slice(-4).map(f => `<div class="row"><span>${esc(f.name)} <span class="meta">× ${f.qty}</span></span><b>${Math.round(f.kcal * f.qty)}</b></div>`).join('') || '<div class="mute">Nothing logged yet</div>'}
    <div class="btns"><button class="btn" onclick="foodSearch()">+ Add food</button>${D.gemini.key ? '<button class="btn sec" onclick="scanPhoto()">📷 Scan</button>' : ''}</div></div>
  <div class="card"><h3>Both of you today</h3>${bothToday()}</div>
  ${weighReminder()}`;
};

function bothToday() {
  return D.profiles.map((p, i) => {
    const t = dayTotals(p.id, day), g = goalKcal(p);
    return `<div style="margin:6px 0"><div style="display:flex;justify-content:space-between"><b style="color:${COLORS[i]}">${esc(p.name)}</b><span class="mute">${t.net} / ${g} kcal · ${t.steps.toLocaleString()} steps</span></div>
      <div class="bar"><i style="width:${Math.min(100, t.net / g * 100)}%;background:${t.net > g ? '#ef4444' : COLORS[i]}"></i></div></div>`;
  }).join('');
}

function calcStreak(pid) {
  let n = 0; const d = new Date();
  if (!peek(pid, iso(d)).foods.length) d.setDate(d.getDate() - 1);
  while (peek(pid, iso(d)).foods.length) { n++; d.setDate(d.getDate() - 1); }
  return n;
}

function weighReminder() {
  const w = D.weights[D.current] || [];
  const last = w.map(x => x.date).sort().pop();
  const days = last ? (new Date(today()) - new Date(last)) / 864e5 : 99;
  if (days < 7) return '';
  return `<div class="card" style="border:1px solid var(--orange)"><h3>⚖️ Weekly weigh-in time</h3>
    <div class="mute">${last ? `Last weigh-in was ${Math.round(days)} days ago.` : 'Add your first weight to start the chart.'} Weigh in the morning, before breakfast.</div>
    <button class="btn" onclick="weightSheet()">Add weight</button></div>`;
}

views.food = () => {
  const L = log(), t = dayTotals(D.current, day);
  return `
  <div class="btns"><button class="btn" onclick="foodSearch()">+ Add food</button>
    <button class="btn sec" onclick="${D.gemini.key ? 'scanPhoto()' : "toast('Add a free Gemini key in Settings to scan photos')"}">📷 Scan photo</button></div>
  <div class="card" style="margin-top:12px"><h3>${esc(prof().name)}'s food · ${t.eaten} kcal</h3>
  <div class="mute" style="margin-bottom:6px">P ${t.protein}g · C ${t.carbs}g · F ${t.fat}g (sat ${t.satFat}g) · Fiber ${t.fiber}g · Sugar ${t.sugar}g</div>
  ${L.foods.map((f, i) => `<div class="row"><div>${esc(f.name)}<div class="meta">${f.qty} × ${esc(f.unit)} · ${f.time || ''}</div></div>
     <div style="display:flex;align-items:center;gap:4px"><b>${Math.round(f.kcal * f.qty)}</b>
     <button class="x" title="Share with ${esc(other().name)}" onclick="shareFood(${i})">👫</button>
     <button class="x" onclick="delFood(${i})">✕</button></div></div>`).join('') || '<div class="mute">Nothing logged yet</div>'}
  </div>
  <div class="mute">Tip: tap 👫 to copy a dish to ${esc(other().name)}'s log when you ate the same thing.</div>
  ${recentChips()}`;
};

function recentChips() {
  const seen = new Map();
  Object.keys(D.logs[D.current] || {}).sort().reverse().slice(0, 14).forEach(d =>
    D.logs[D.current][d].foods.forEach(f => { if (!seen.has(f.name) && seen.size < 12) seen.set(f.name, f); }));
  if (!seen.size) return '';
  window._recent = [...seen.values()];
  return `<div class="card" style="margin-top:12px"><h3>Quick add (recent)</h3><div class="chips">${window._recent.map((f, i) =>
    `<button class="chip" onclick="quickAdd(${i})">${esc(f.name)} ×${f.qty}</button>`).join('')}</div></div>`;
}
window.quickAdd = i => { const f = window._recent[i]; addFood({ ...f, time: timeNow() }); toast('Added ' + f.name); render(); };
window.delFood = i => { log().foods.splice(i, 1); save(); render(); };
window.shareFood = i => { const f = log().foods[i]; addFood({ ...f }, other().id); toast(`Added to ${other().name}'s day`); };
const timeNow = () => new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
function addFood(f, pid = D.current) { log(pid).foods.push(f); save(); }

const allFoods = () => [...D.myFoods.map(f => toFood(f, true)), ...FOODS.map(f => toFood(f))];
window.foodSearch = () => {
  openSheet(`<div class="searchtop"><div style="display:flex;gap:8px;align-items:center">
      <input id="q" type="search" placeholder="Search: dosa, dates, almonds, oats…" autocomplete="off" style="margin:0">
      <button class="chip" style="padding:10px 12px" onclick="closeSheet()">Done</button></div>
      <button class="chip" style="margin-top:8px" onclick="customFood()">+ Create my own food</button></div>
    <div class="results" id="res"></div>`, true);
  const show = () => {
    const q = $('#q').value.trim().toLowerCase();
    const words = q.split(/\s+/).filter(Boolean);
    const list = allFoods().filter(f => { const n = (f.name + ' ' + f.unit).toLowerCase(); return words.every(w => n.includes(w)); }).slice(0, 40);
    window._list = list;
    $('#res').innerHTML = list.map((f, i) => `<div class="row" onclick="pickFood(${i})"><div>${esc(f.name)}${f.mine ? ' ⭐' : ''}<div class="meta">${esc(f.unit)} · P ${f.protein} · C ${f.carbs} · F ${f.fat} · Fib ${f.fiber}</div></div><b>${f.kcal}</b></div>`).join('') || '<div class="mute">No match. Create your own below.</div>';
  };
  $('#q').oninput = show; show();
};
window.pickFood = i => {
  const f = window._list[i];
  const small = /piece|half|^\d+g$|tbsp/.test(f.unit) && f.kcal < 70; // counted foods like almonds, dates
  openSheet(`<h2>${esc(f.name)}</h2><div class="mute">Per ${esc(f.unit)}: ${f.kcal} kcal · Protein ${f.protein}g · Carbs ${f.carbs}g · Fat ${f.fat}g (saturated ${f.satFat}g) · Fiber ${f.fiber}g · Sugar ${f.sugar}g</div>
    <label>How many?</label>
    <div class="qty"><button onclick="bump(-1)">−</button><input id="qty" type="number" step="${small ? 1 : 0.5}" value="1" inputmode="decimal"><button onclick="bump(1)">+</button></div>
    <div class="chips">${(small ? [1, 2, 3, 5, 8, 10, 15, 20] : [0.5, 1, 1.5, 2, 3]).map(n => `<button class="chip" onclick="$('#qty').value=${n};upd()">${n}</button>`).join('')}</div>
    <div class="mute">Type any amount${small ? ', e.g. 7 for 7 ' + esc(f.unit) + 's' : ''}.</div>
    <div id="tot" style="font-size:22px;font-weight:700;margin-top:6px"></div>
    <label style="display:flex;gap:8px;align-items:center;margin-top:8px"><input type="checkbox" id="both" style="width:auto;margin:0"> Also add to ${esc(other().name)}'s log</label>
    <div class="btns"><button class="btn sec" onclick="foodSearch()">Back</button><button class="btn" id="addBtn">Add</button></div>`, true);
  window.upd = () => { const q = +$('#qty').value || 0; $('#tot').textContent = `${Math.round(f.kcal * q)} kcal · ${Math.round(f.protein * q * 10) / 10}g protein`; };
  window.bump = n => { const step = small ? n : n / 2; $('#qty').value = Math.max(small ? 1 : 0.5, (+$('#qty').value || 0) + step); upd(); };
  $('#qty').oninput = upd; upd();
  $('#addBtn').onclick = () => {
    const item = { ...f, qty: +$('#qty').value || 1, time: timeNow() }; delete item.mine;
    addFood(item); if ($('#both').checked) addFood({ ...item }, other().id);
    toast('Added ' + f.name); foodSearch();
  };
};
window.customFood = (pre = {}) => {
  openSheet(`<h2>My own food</h2>
    <label>Name</label><input id="cn" value="${esc(pre.name || '')}" placeholder="e.g. Amma's chicken curry">
    <label>Portion / unit</label><input id="cu" value="${esc(pre.unit || '')}" placeholder="e.g. bowl, piece, 100g">
    <label>Calories per portion</label><input id="ck" type="number" inputmode="numeric" value="${pre.kcal || ''}">
    <div class="mute">Grams per portion (check the pack label; leave blank if unknown)</div>
    <div style="display:grid;grid-template-columns:1fr 1fr;gap:0 8px">
    ${[['cp', 'Protein'], ['cc', 'Carbs'], ['cf', 'Total fat'], ['csf', 'Saturated fat'], ['cfi', 'Fiber'], ['csu', 'Sugar']].map(([id, l]) =>
      `<div><label>${l}</label><input id="${id}" type="number" inputmode="decimal"></div>`).join('')}</div>
    <button class="btn" id="cs">Save & add 1 portion</button><button class="btn sec" onclick="foodSearch()">Back</button>`);
  $('#cs').onclick = () => {
    const n = $('#cn').value.trim(), k = +$('#ck').value;
    if (!n || !k) return toast('Name and calories are needed');
    const f = [n, $('#cu').value.trim() || 'portion', k, ...['cp', 'cc', 'cf', 'csf', 'cfi', 'csu'].map(id => +$('#' + id).value || 0)];
    D.myFoods = D.myFoods.filter(x => x[0] !== n); D.myFoods.unshift(f);
    const item = { ...toFood(f), qty: 1, time: timeNow() }; delete item.mine; addFood(item);
    toast('Saved ' + n); foodSearch();
  };
};

views.move = () => {
  const L = log(), t = dayTotals(D.current, day);
  return `
  <div class="card"><h3>Burned today</h3><div class="grid3">
    <div><b>${t.steps.toLocaleString()}</b><span class="mute">steps</span></div>
    <div><b>${t.stK}</b><span class="mute">step kcal</span></div>
    <div><b>${t.exK}</b><span class="mute">exercise kcal</span></div></div>
    <button class="btn sec" onclick="stepSheet()">Enter steps</button></div>
  <button class="btn" onclick="exSheet()">+ Add exercise</button>
  <div class="card" style="margin-top:12px"><h3>Exercise</h3>
  ${L.ex.map((e, i) => `<div class="row"><div>${esc(e.name)}<div class="meta">${e.min} min</div></div><div><b>${e.kcal}</b> <button class="x" onclick="delEx(${i})">✕</button></div></div>`).join('') || '<div class="mute">No exercise yet. Even a 20 minute walk after dinner helps blood sugar.</div>'}
  </div>
  <div class="card"><h3>📲 Automatic steps from iPhone</h3><div class="mute">See Settings → "Steps automation" to set up a free Shortcut that sends your Apple Health steps here.</div></div>`;
};
window.delEx = i => { log().ex.splice(i, 1); save(); render(); };
window.stepSheet = () => {
  openSheet(`<h2>Steps for ${esc(prof().name)}</h2><div class="mute">Open the Health app → Steps and copy today's number.</div>
    <input id="st" type="number" inputmode="numeric" value="${log().steps || ''}" placeholder="e.g. 7500">
    <button class="btn" id="sv">Save</button><button class="btn sec" onclick="closeSheet()">Cancel</button>`);
  $('#sv').onclick = () => { log().steps = Math.max(0, +$('#st').value || 0); save(); closeSheet(); };
};
window.exSheet = () => {
  openSheet(`<h2>Add exercise</h2>
    <label>Activity</label><select id="en">${EXERCISES.map((e, i) => `<option value="${i}">${e[0]}</option>`).join('')}<option value="-1">Other (enter calories)</option></select>
    <label>Minutes</label><input id="em" type="number" inputmode="numeric" value="30">
    <div id="ekWrap" style="display:none"><label>Name</label><input id="eo"><label>Calories burned</label><input id="ek" type="number" inputmode="numeric"></div>
    <div class="big" id="et"></div>
    <label style="display:flex;gap:8px;align-items:center"><input type="checkbox" id="eboth" style="width:auto;margin:0"> We did this together (add for ${esc(other().name)} too)</label>
    <button class="btn" id="es">Add</button><button class="btn sec" onclick="closeSheet()">Cancel</button>`);
  const calc = (pid = D.current) => {
    const i = +$('#en').value;
    if (i < 0) return +$('#ek').value || 0;
    return Math.round(EXERCISES[i][1] * latestWeight(pid) * (+$('#em').value || 0) / 60);
  };
  const upd = () => { $('#ekWrap').style.display = +$('#en').value < 0 ? 'block' : 'none'; $('#et').textContent = calc() + ' kcal'; };
  ['en', 'em', 'ek'].forEach(id => $('#' + id).oninput = upd); upd();
  $('#es').onclick = () => {
    const i = +$('#en').value, name = i < 0 ? ($('#eo').value || 'Exercise') : EXERCISES[i][0], min = +$('#em').value || 0;
    log().ex.push({ name, min, kcal: calc() });
    if ($('#eboth').checked) log(other().id).ex.push({ name, min, kcal: calc(other().id) });
    save(); toast('Added ' + name); closeSheet();
  };
};

views.progress = () => {
  const rows = D.profiles.map((p, i) => {
    const cur = latestWeight(p.id), lost = p.startWeight - cur, need = p.startWeight - p.targetWeight;
    const pct = need > 0 ? Math.max(0, Math.min(1, lost / need)) : 0;
    return `<div style="margin:10px 0"><div style="display:flex;justify-content:space-between"><b style="color:${COLORS[i]}">${esc(p.name)}</b>
      <span>${cur} kg → <b>${p.targetWeight} kg</b></span></div>
      <div class="bar"><i style="width:${pct * 100}%;background:${COLORS[i]}"></i></div>
      <div class="mute">${lost >= 0 ? `${lost.toFixed(1)} kg down` : `${(-lost).toFixed(1)} kg up`} · ${Math.max(0, cur - p.targetWeight).toFixed(1)} kg to go · ${Math.round(pct * 100)}%</div></div>`;
  }).join('');
  return `
  <div class="card"><h3>🎯 Race to target</h3>${rows}<button class="btn" onclick="weightSheet()">Add weight for ${esc(prof().name)}</button></div>
  <div class="card"><h3>⚖️ Weight trend</h3><canvas id="cW" height="220"></canvas></div>
  <div class="card"><h3>🍛 Net calories, last 14 days</h3><canvas id="cK" height="220"></canvas><div class="mute">Dashed line is the goal. Below it means on track.</div></div>
  <div class="card"><h3>👣 Steps, last 14 days</h3><canvas id="cS" height="200"></canvas></div>
  <div class="card"><h3>🥗 ${esc(prof().name)}'s nutrition, 7-day average</h3>${weekAvg()}</div>
  <div class="card"><h3>🏅 Badges</h3>${badges()}</div>
  <div class="card"><h3>Weigh-in history (${esc(prof().name)})</h3>
    ${[...(D.weights[D.current] || [])].sort((a, b) => b.date.localeCompare(a.date)).map(w => `<div class="row"><span>${w.date}</span><span><b>${w.kg} kg</b> <button class="x" onclick="delW('${w.date}')">✕</button></span></div>`).join('') || '<div class="mute">No weigh-ins yet</div>'}</div>`;
};
window.delW = d => { D.weights[D.current] = D.weights[D.current].filter(w => w.date !== d); save(); render(); };
window.weightSheet = () => {
  openSheet(`<h2>Weigh-in: ${esc(prof().name)}</h2>
    <label>Date</label><input id="wd" type="date" value="${today()}">
    <label>Weight (kg)</label><input id="wk" type="number" step="0.1" inputmode="decimal" value="${latestWeight()}">
    <button class="btn" id="ws">Save</button><button class="btn sec" onclick="closeSheet()">Cancel</button>`);
  $('#ws').onclick = () => {
    const kg = +$('#wk').value, date = $('#wd').value;
    if (!kg || !date) return toast('Enter a weight');
    D.weights[D.current] = (D.weights[D.current] || []).filter(w => w.date !== date).concat({ date, kg });
    save(); toast('Saved ' + kg + ' kg'); closeSheet();
  };
};

function weekAvg() {
  const p = prof(), days = lastNDays(7).filter(d => peek(p.id, d).foods.length);
  if (!days.length) return '<div class="mute">Log some meals to see your weekly averages.</div>';
  const avg = {}; ['eaten', ...NUTR_KEYS, 'goodFat'].forEach(k => avg[k] = Math.round(sum(days, d => dayTotals(p.id, d)[k]) / days.length));
  return `<div class="mute">Based on ${days.length} logged day(s) · average ${avg.eaten} kcal/day</div>${nutrBars(avg, targets(p))}`;
}
function lastNDays(n) { const out = []; const d = new Date(); for (let i = n - 1; i >= 0; i--) { const x = new Date(d); x.setDate(d.getDate() - i); out.push(iso(x)); } return out; }

function badges() {
  const p = prof(), list = [];
  const days = Object.keys(D.logs[p.id] || {}).filter(d => D.logs[p.id][d].foods.length).length;
  const s = calcStreak(p.id);
  const maxSteps = Math.max(0, ...Object.values(D.logs[p.id] || {}).map(l => l.steps || 0));
  const lost = p.startWeight - latestWeight(p.id);
  const exCount = sum(Object.values(D.logs[p.id] || {}), l => l.ex.length);
  [[days >= 1, '🥇 First log'], [s >= 3, '🔥 3-day streak'], [s >= 7, '🔥 7-day streak'], [s >= 30, '🏆 30-day streak'],
   [maxSteps >= 10000, '👟 10k steps day'], [exCount >= 10, '💪 10 workouts'], [lost >= 1, '⬇️ 1 kg down'],
   [lost >= 3, '⬇️ 3 kg down'], [lost >= 6, '🎉 6 kg down (back to before!)'], [latestWeight(p.id) <= p.targetWeight, '🎯 Target reached']]
    .forEach(([ok, t]) => list.push(`<span class="badge" style="opacity:${ok ? 1 : .3}">${t}</span>`));
  return list.join('');
}

const charts = [];
function drawCharts() {
  charts.splice(0).forEach(c => c.destroy());
  if (!window.Chart || !$('#cW')) return;
  Chart.defaults.color = '#94a3b8'; Chart.defaults.borderColor = '#334155';
  const opts = { responsive: true, plugins: { legend: { labels: { boxWidth: 12 } } } };
  // Weight: both people, plus target lines
  const allDates = [...new Set(D.profiles.flatMap(p => (D.weights[p.id] || []).map(w => w.date)))].sort();
  const ds = [];
  D.profiles.forEach((p, i) => {
    const m = Object.fromEntries((D.weights[p.id] || []).map(w => [w.date, w.kg]));
    ds.push({ label: p.name, data: allDates.map(d => m[d] ?? null), borderColor: COLORS[i], backgroundColor: COLORS[i], spanGaps: true, tension: .3 });
    ds.push({ label: p.name + ' target', data: allDates.map(() => p.targetWeight), borderColor: COLORS[i], borderDash: [6, 6], pointRadius: 0, borderWidth: 1 });
  });
  charts.push(new Chart($('#cW'), { type: 'line', data: { labels: allDates.map(d => d.slice(5)), datasets: ds }, options: opts }));
  const days = lastNDays(14), lbl = days.map(d => d.slice(8));
  charts.push(new Chart($('#cK'), { type: 'bar', data: { labels: lbl, datasets: [
    ...D.profiles.map((p, i) => ({ label: p.name, data: days.map(d => dayTotals(p.id, d).net), backgroundColor: COLORS[i], borderRadius: 4 })),
    ...D.profiles.map((p, i) => ({ type: 'line', label: p.name + ' goal', data: days.map(() => goalKcal(p)), borderColor: COLORS[i], borderDash: [5, 5], pointRadius: 0, borderWidth: 1 })),
  ] }, options: opts }));
  charts.push(new Chart($('#cS'), { type: 'bar', data: { labels: lbl, datasets:
    D.profiles.map((p, i) => ({ label: p.name, data: days.map(d => peek(p.id, d).steps || 0), backgroundColor: COLORS[i], borderRadius: 4 })) }, options: opts }));
}

views.settings = () => {
  const base = location.href.split('?')[0].split('#')[0];
  return `
  ${D.profiles.map((p, i) => `<div class="card"><h3 style="color:${COLORS[i]}">Person ${i + 1}</h3>
    <label>Name</label><input data-f="name" data-i="${i}" value="${esc(p.name)}">
    <label>Sex (for calorie maths)</label><select data-f="sex" data-i="${i}"><option ${p.sex === 'male' ? 'selected' : ''}>male</option><option ${p.sex === 'female' ? 'selected' : ''}>female</option></select>
    <label>Age</label><input data-f="age" data-i="${i}" type="number" value="${p.age}">
    <label>Height (cm)</label><input data-f="heightCm" data-i="${i}" type="number" value="${p.heightCm}">
    <label>Starting weight (kg)</label><input data-f="startWeight" data-i="${i}" type="number" step="0.1" value="${p.startWeight}">
    <label>Target weight (kg)</label><input data-f="targetWeight" data-i="${i}" type="number" step="0.1" value="${p.targetWeight}">
    <label>Daily step goal</label><input data-f="stepGoal" data-i="${i}" type="number" value="${p.stepGoal}">
    <label>Daily calorie target (0 = automatic, now ${goalKcal(p)} kcal)</label><input data-f="goalKcal" data-i="${i}" type="number" value="${p.goalKcal}">
  </div>`).join('')}
  <div class="card"><h3>📷 Photo scan (optional, free)</h3>
    <div class="mute">Get a free API key at aistudio.google.com/apikey → "Create API key". Leave the model as gemini-flash-latest. It is stored only on this phone. The free tier is plenty for a few photos a day. Note: on the free tier Google may use requests to improve its products.</div>
    <label>Gemini API key</label><input id="gk" value="${esc(D.gemini.key)}" placeholder="AIza…" autocomplete="off">
    <label>Model</label><input id="gm" value="${esc(D.gemini.model)}">
    <button class="btn sec" id="gs">Save key</button></div>
  <div class="card"><h3>📲 Steps automation (iPhone Shortcuts)</h3><div class="mute" style="line-height:1.5">
    1. Open the <b>Shortcuts</b> app → Automation → + → <b>Time of Day</b> (e.g. 9:30 PM, daily) → Run Immediately.<br>
    2. Add action <b>Find Health Samples</b>: Type = Steps, Start Date is Today.<br>
    3. Add <b>Calculate Statistics</b>: Sum of Health Samples.<br>
    4. Add <b>URL</b>: <code style="word-break:break-all">${esc(base)}?p=${D.current}&steps=</code> then insert the Statistics variable at the end.<br>
    5. Add <b>Open URLs</b>.<br>
    Each night it opens FitTogether and saves your steps. (${esc(prof().name)}'s code is <b>${D.current}</b>; switch person at the top to see the other code.)</div></div>
  <div class="card"><h3>💾 Backup & move data</h3>
    <div class="mute">Data lives only on this phone. Export now and then (save to Files or iCloud Drive). Import on another phone to copy everything.</div>
    <button class="btn sec" onclick="exportData()">Export backup</button>
    <label class="btn sec">Import backup<input type="file" accept="application/json,.json" style="display:none" onchange="importData(this)"></label>
    <button class="btn red" onclick="if(confirm('Delete ALL data on this phone?')){localStorage.removeItem(KEY);location.reload()}">Reset everything</button></div>
  <div class="mute" style="text-align:center">Calorie numbers are estimates. Check with your doctor for a target that suits prediabetes.</div>`;
};
function bindSettings() {
  document.querySelectorAll('[data-f]').forEach(el => el.onchange = () => {
    const p = D.profiles[+el.dataset.i], f = el.dataset.f;
    p[f] = (f === 'name' || f === 'sex') ? el.value : (+el.value || 0);
    save(); renderHeader(); toast('Saved');
  });
  const gs = $('#gs'); if (gs) gs.onclick = () => { D.gemini.key = $('#gk').value.trim(); D.gemini.model = $('#gm').value.trim() || 'gemini-flash-latest'; save(); toast('Saved'); };
}
window.exportData = () => {
  const blob = new Blob([JSON.stringify(D, null, 1)], { type: 'application/json' });
  const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = `fittogether-${today()}.json`; a.click();
};
window.importData = inp => {
  const r = new FileReader();
  r.onload = () => { try { const x = JSON.parse(r.result); if (!x.profiles) throw 0; D = Object.assign(defaultData(), x); save(); toast('Imported'); render(); } catch { toast('Not a valid backup file'); } };
  r.readAsText(inp.files[0]);
};

window.goalSheet = () => {
  const p = prof(), auto = (p.goalKcal = p.goalKcal || 0, goalKcal({ ...p, goalKcal: 0 }));
  openSheet(`<h2>Targets for ${esc(p.name)}</h2>
    <label>Daily calorie target (kcal)</label><input id="gc" type="number" inputmode="numeric" value="${goalKcal(p)}">
    <div class="chips">${[1200, 1400, 1500, 1600, 1800, 2000].map(n => `<button class="chip" onclick="$('#gc').value=${n}">${n}</button>`).join('')}
      <button class="chip" onclick="$('#gc').value=0">Automatic (${auto})</button></div>
    <div class="mute">Automatic = your body's needs minus 500 kcal, about 0.5 kg loss per week.</div>
    <label style="margin-top:10px;display:block">Target weight (kg)</label><input id="gt" type="number" step="0.1" inputmode="decimal" value="${p.targetWeight}">
    <label>Daily step goal</label><input id="gs2" type="number" inputmode="numeric" value="${p.stepGoal}">
    <button class="btn" id="gsv">Save</button><button class="btn sec" onclick="closeSheet()">Cancel</button>`);
  $('#gsv').onclick = () => {
    const k = Math.max(0, +$('#gc').value || 0);
    p.goalKcal = k === auto ? 0 : k; p.targetWeight = +$('#gt').value || p.targetWeight; p.stepGoal = +$('#gs2').value || p.stepGoal;
    save(); toast('Targets saved'); closeSheet();
  };
};

window.macroSheet = () => {
  const p = prof(), rec = recTargets(p), o = p.macros || {};
  openSheet(`<h2>Nutrition targets: ${esc(p.name)}</h2>
    <div class="mute" style="line-height:1.5">Recommended from ${esc(p.name)}'s calorie target (${goalKcal(p)} kcal), target weight (${p.targetWeight} kg), height, age and sex.
    Tuned for losing weight with prediabetes:<br>
    • <b>Protein</b> 1.2 g per kg of target weight, so you lose fat and not muscle.<br>
    • <b>Carbs</b> about 40% of calories. Prefer millets, ragi, dal and vegetables over white rice and maida.<br>
    • <b>Fiber</b> 25 to 30 g or more. Slows the sugar spike after meals.<br>
    • <b>Sugar</b> under 10% of calories (includes sweets, juice, sweet coffee and tea).<br>
    • <b>Saturated fat</b> under 7% (ghee, butter, coconut oil, cream, fried snacks).<br>
    • <b>Good fats</b>: most of your fat should come from nuts, seeds, groundnut/mustard/olive oil and fish.<br>
    Leave a box empty to use the recommendation.</div>
    ${NUTR.filter(n => n.k !== 'goodFat').map(n => `<label>${n.icon} ${n.label} (g) · recommended ${rec[n.k]}</label>
      <input data-m="${n.k}" type="number" inputmode="numeric" value="${o[n.k] || ''}" placeholder="${rec[n.k]}">`).join('')}
    <button class="btn" id="msv">Save</button><button class="btn sec" id="mrs">Use all recommendations</button>
    <div class="mute">Check with your doctor or a dietitian, especially for carbs with prediabetes.</div>`);
  $('#msv').onclick = () => { p.macros = {}; document.querySelectorAll('[data-m]').forEach(el => { if (+el.value > 0) p.macros[el.dataset.m] = +el.value; }); save(); toast('Targets saved'); closeSheet(); };
  $('#mrs').onclick = () => { p.macros = {}; save(); toast('Using recommendations'); closeSheet(); };
};

// ---------- photo scan with Gemini ----------
window.scanPhoto = () => {
  openSheet(`<h2>📷 Scan your plate</h2><div class="mute">Take a clear photo from above. Results are estimates, so adjust before adding.</div>
    <label class="btn">Take / choose photo<input id="ph" type="file" accept="image/*" capture="environment" style="display:none"></label>
    <img id="prev" style="width:100%;border-radius:12px;margin-top:10px;display:none"><div id="scanOut"></div>
    <button class="btn sec" onclick="closeSheet()">Close</button>`);
  $('#ph').onchange = async e => {
    const file = e.target.files[0]; if (!file) return;
    $('#prev').src = URL.createObjectURL(file); $('#prev').style.display = 'block';
    $('#scanOut').innerHTML = '<p class="mute">Looking at your food…</p>';
    try { showScan(await geminiScan(await shrink(file))); }
    catch (err) {
      const quota = /quota|exhausted|429|rate/i.test(err.message);
      $('#scanOut').innerHTML = `<p style="color:var(--red)">${quota ? 'Free Gemini limit reached for now. Please log this meal by hand.' : esc(err.message)}</p>
        <button class="btn" onclick="foodSearch()">Log manually instead</button>`;
    }
  };
};
function shrink(file) {
  return new Promise((res, rej) => {
    const img = new Image();
    img.onload = () => {
      const s = Math.min(1, 1024 / Math.max(img.width, img.height)), c = document.createElement('canvas');
      c.width = img.width * s; c.height = img.height * s; c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
      res(c.toDataURL('image/jpeg', 0.8).split(',')[1]);
    };
    img.onerror = () => rej(new Error('Could not read the photo'));
    img.src = URL.createObjectURL(file);
  });
}
async function geminiScan(b64) {
  const prompt = `You are a nutrition assistant for a family in Bangalore, India. Identify each food item in this photo and estimate the portion and calories. Use typical South Indian / Indian home or restaurant portions. Respond ONLY with JSON: {"items":[{"name":string,"portion":string,"kcal":number,"protein_g":number,"carbs_g":number,"fat_g":number,"sat_fat_g":number,"fiber_g":number,"sugar_g":number}]}`;
  const r = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(D.gemini.model)}:generateContent?key=${encodeURIComponent(D.gemini.key)}`, {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ contents: [{ parts: [{ text: prompt }, { inline_data: { mime_type: 'image/jpeg', data: b64 } }] }],
      generationConfig: { responseMimeType: 'application/json', temperature: 0.2 } }),
  });
  const j = await r.json();
  if (!r.ok) throw new Error('Gemini error ' + r.status + ': ' + (j.error?.message || ''));
  const txt = j.candidates?.[0]?.content?.parts?.map(p => p.text).join('') || '';
  const items = JSON.parse(txt.replace(/^```json|```$/g, '').trim()).items || [];
  if (!items.length) throw new Error('No food found in the photo. Try another angle.');
  return items;
}
function showScan(items) {
  window._scan = items;
  $('#scanOut').innerHTML = `<h3 style="margin-top:12px">Found:</h3>` + items.map((it, i) => `
    <div class="card" style="background:#0b1222"><label style="display:flex;gap:8px;align-items:center"><input type="checkbox" checked data-s="${i}" style="width:auto;margin:0"><b>${esc(it.name)}</b></label>
    <div class="mute">${esc(it.portion || '')} · P ${Math.round(it.protein_g || 0)} · C ${Math.round(it.carbs_g || 0)} · F ${Math.round(it.fat_g || 0)} · Fib ${Math.round(it.fiber_g || 0)}</div><label>Calories</label><input type="number" data-k="${i}" value="${Math.round(it.kcal || 0)}"></div>`).join('') +
    `<label style="display:flex;gap:8px;align-items:center"><input type="checkbox" id="sboth" style="width:auto;margin:0"> Also add to ${esc(other().name)}'s log</label>
    <button class="btn" id="sAdd">Add selected</button>`;
  $('#sAdd').onclick = () => {
    window._scan.forEach((it, i) => {
      if (!document.querySelector(`[data-s="${i}"]`).checked) return;
      const f = { name: it.name, unit: it.portion || 'portion', kcal: +document.querySelector(`[data-k="${i}"]`).value || 0,
        protein: Math.round(it.protein_g || 0), carbs: Math.round(it.carbs_g || 0), fat: Math.round(it.fat_g || 0),
        satFat: Math.round(it.sat_fat_g || 0), fiber: Math.round(it.fiber_g || 0), sugar: Math.round(it.sugar_g || 0), qty: 1, time: timeNow() };
      // keep nutrients in proportion if calories were edited
      const k0 = it.kcal || f.kcal; if (k0 && f.kcal !== k0) NUTR_KEYS.forEach(k => f[k] = Math.round(f[k] * f.kcal / k0));
      addFood(f); if ($('#sboth').checked) addFood({ ...f }, other().id);
    });
    toast('Added'); closeSheet();
  };
}

// ---------- steps from Shortcuts (?p=p1&steps=1234) ----------
(function handleUrl() {
  const q = new URLSearchParams(location.search);
  if (q.has('steps')) {
    const pid = D.profiles.some(p => p.id === q.get('p')) ? q.get('p') : D.current;
    const date = /^\d{4}-\d{2}-\d{2}$/.test(q.get('date') || '') ? q.get('date') : today();
    log(pid, date).steps = Math.round(+q.get('steps') || 0); save();
    setTimeout(() => toast(`Saved ${log(pid, date).steps.toLocaleString()} steps for ${prof(pid).name}`), 300);
    history.replaceState(null, '', location.pathname);
  }
})();

// ---------- render ----------
function render() {
  renderHeader();
  $('#view').innerHTML = views[tab]();
  if (tab === 'progress') drawCharts();
  if (tab === 'settings') bindSettings();
}
render();
if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(() => {});
