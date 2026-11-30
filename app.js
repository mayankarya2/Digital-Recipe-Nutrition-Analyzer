// ---------- FRONTEND LOGIC ----------
const $ = s => document.querySelector(s);
const UNITS = ['g', 'kg', 'ml', 'l', 'cup', 'tbsp', 'tsp', 'piece', 'oz', 'lb'];
const DV = { calories: 2000, protein: 50, carbs: 275, fat: 78, fiber: 28, sugar: 50, sodium: 2300 }; // daily reference values
let lastResult = null;
let view = 'serving';           // 'serving' or 'total'
let allFoods = [];

const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const showError = msg => { const e = $('#error'); e.textContent = msg || ''; e.hidden = !msg; };

async function api(url, options) {
  const res = await fetch(url, options && { headers: { 'Content-Type': 'application/json' }, ...options });
  const data = await res.json();
  if (!res.ok) throw new Error(data.error || 'Something went wrong');
  return data;
}

// ---------- ingredient rows ----------
function addRow(name = '', qty = '', unit = 'g') {
  const div = document.createElement('div');
  div.className = 'ing';
  div.innerHTML = `
    <input class="name" list="foodList" placeholder="Ingredient (e.g. rice)" aria-label="Ingredient name" value="${esc(name)}">
    <input class="qty" type="number" min="0" step="any" placeholder="Qty" aria-label="Quantity" value="${esc(qty)}">
    <select class="unit" aria-label="Unit">${UNITS.map(u => `<option ${u === unit ? 'selected' : ''}>${u}</option>`).join('')}</select>
    <button class="x" type="button" aria-label="Remove ingredient">&times;</button>`;
  div.querySelector('.x').onclick = () => div.remove();
  $('#rows').appendChild(div);
}

function readRows() {
  return [...document.querySelectorAll('.ing')]
    .map(r => ({ name: r.querySelector('.name').value.trim(), quantity: r.querySelector('.qty').value, unit: r.querySelector('.unit').value }))
    .filter(r => r.name);
}

function setRows(list) {
  $('#rows').innerHTML = '';
  list.forEach(i => addRow(i.name, i.quantity, i.unit));
  if (!list.length) addRow();
}

// ---------- paste a list: "2 cups rice" ----------
const UNIT_MAP = { g: 'g', gm: 'g', gram: 'g', grams: 'g', kg: 'kg', ml: 'ml', l: 'l', litre: 'l', liter: 'l', cup: 'cup', cups: 'cup',
  tbsp: 'tbsp', tablespoon: 'tbsp', tablespoons: 'tbsp', tsp: 'tsp', teaspoon: 'tsp', teaspoons: 'tsp', oz: 'oz', lb: 'lb', lbs: 'lb',
  piece: 'piece', pieces: 'piece', pcs: 'piece', slice: 'piece', slices: 'piece', clove: 'piece', cloves: 'piece' };

function parseQty(s) {
  s = s.trim();
  const mixed = s.match(/^(\d+)\s+(\d+)\/(\d+)$/);
  if (mixed) return +mixed[1] + mixed[2] / mixed[3];
  const frac = s.match(/^(\d+)\/(\d+)$/);
  if (frac) return frac[1] / frac[2];
  return parseFloat(s);
}

function parseLine(line) {
  const m = line.trim().match(/^(\d+\s+\d+\/\d+|\d+\/\d+|\d*\.?\d+)?\s*([a-zA-Z]+)?\s*(?:of\s+)?(.*)$/);
  if (!m) return null;
  let [, q, u, rest] = m;
  const unit = u && UNIT_MAP[u.toLowerCase()];
  if (!unit) { rest = [u, rest].filter(Boolean).join(' '); }   // the word was part of the name, e.g. "2 onions"
  const name = rest.trim();
  if (!name) return null;
  return { name, quantity: q ? parseQty(q) : 1, unit: unit || (q ? 'piece' : 'piece') };
}

// ---------- calculate ----------
function payload() {
  return { name: $('#recipeName').value.trim(), servings: $('#servings').value, ingredients: readRows() };
}

async function calculate() {
  showError('');
  const body = payload();
  if (!body.ingredients.length) return showError('Add at least one ingredient.');
  try {
    lastResult = await api('/api/analyze', { method: 'POST', body: JSON.stringify(body) });
    render();
    $('#save').disabled = lastResult.items.length === 0;
  } catch (e) { showError(e.message); }
}

// ---------- render the Nutrition Facts label ----------
const pct = (key, val) => Math.round((val / DV[key]) * 100) + '%';
const line = (label, key, val, unit, cls = '') =>
  `<div class="line ${cls}"><span>${label} ${val}${unit}</span><span class="pct">${pct(key, val)}</span></div>`;

function render() {
  const r = lastResult, n = view === 'serving' ? r.perServing : r.totals;
  $('#empty').hidden = true;
  const out = $('#output');
  out.hidden = false;

  // calorie shares for the donut
  const p = n.protein * 4, c = n.carbs * 4, f = n.fat * 9, sum = p + c + f || 1;
  const a = (p / sum) * 100, b = a + (c / sum) * 100;
  const donut = `conic-gradient(var(--leaf) 0 ${a}%, var(--turmeric) ${a}% ${b}%, var(--sky) ${b}% 100%)`;

  const notes = [
    ...r.insights.map(t => `<li class="${t.type}">${esc(t.text)}</li>`),
    ...r.unmatched.map(u => `<li class="skip"><b>${esc(u.name)}</b> was left out. ${esc(u.reason)}</li>`)
  ].join('');

  out.innerHTML = `
    <div class="switch" role="group" aria-label="Show values for">
      <button type="button" data-v="serving" aria-pressed="${view === 'serving'}">Per serving</button>
      <button type="button" data-v="total" aria-pressed="${view === 'total'}">Whole recipe</button>
    </div>
    <div class="label">
      <div class="title">Nutrition Facts</div>
      <div class="recipe">${esc(r.name)}</div>
      <div class="meta">${view === 'serving' ? `1 serving (recipe makes ${r.servings})` : `Whole recipe (${r.servings} serving${r.servings > 1 ? 's' : ''})`}</div>
      <div class="cal"><div><small>Calories</small></div><b>${Math.round(n.calories)}</b></div>
      <div class="dv">% Daily Value*</div>
      ${line('Total Fat', 'fat', n.fat, 'g', 'main')}
      ${line('Total Carbohydrate', 'carbs', n.carbs, 'g', 'main')}
      ${line('Dietary Fiber', 'fiber', n.fiber, 'g', 'sub')}
      ${line('Total Sugars', 'sugar', n.sugar, 'g', 'sub')}
      ${line('Protein', 'protein', n.protein, 'g', 'main')}
      ${line('Sodium', 'sodium', Math.round(n.sodium), 'mg', 'main')}
      <div class="meta" style="border:0;margin-top:6px">*Based on a 2,000 calorie diet.</div>
    </div>

    <div class="macro">
      <div class="donut" style="background:${donut}" role="img" aria-label="Share of calories from protein, carbs and fat"></div>
      <ul class="legend">
        <li><i style="background:var(--leaf)"></i>Protein ${Math.round(a)}% of calories</li>
        <li><i style="background:var(--turmeric)"></i>Carbs ${Math.round(b - a)}% of calories</li>
        <li><i style="background:var(--sky)"></i>Fat ${Math.round(100 - b)}% of calories</li>
      </ul>
    </div>

    ${notes ? `<ul class="notes">${notes}</ul>` : ''}

    <div class="scroll"><table class="breakdown">
      <thead><tr><th>Ingredient</th><th>g</th><th>kcal</th><th>Prot</th><th>Carb</th><th>Fat</th></tr></thead>
      <tbody>${r.items.map(i => `<tr><td>${esc(i.food)}</td><td>${i.grams}</td><td>${i.calories}</td><td>${i.protein}</td><td>${i.carbs}</td><td>${i.fat}</td></tr>`).join('')}</tbody>
    </table></div>`;

  out.querySelectorAll('.switch button').forEach(btn => btn.onclick = () => { view = btn.dataset.v; render(); });
}

// ---------- save / saved recipes ----------
async function saveRecipe() {
  showError('');
  try {
    await api('/api/recipes', { method: 'POST', body: JSON.stringify(payload()) });
    $('#save').textContent = 'Saved';
    setTimeout(() => ($('#save').textContent = 'Save recipe'), 1500);
    loadSaved();
  } catch (e) { showError(e.message); }
}

async function loadSaved() {
  const list = await api('/api/recipes');
  $('#savedList').innerHTML = list.length ? list.map(r => `
    <div class="saved">
      <div><b>${esc(r.name)}</b><br><span class="muted">${r.servings} serving${r.servings > 1 ? 's' : ''}, about ${Math.round(r.calories / r.servings)} kcal each</span></div>
      <div class="btns">
        <button class="btn ghost" data-open="${r.id}" type="button">Open</button>
        <button class="btn ghost" data-del="${r.id}" type="button">Delete</button>
      </div>
    </div>`).join('') : '<p class="muted">No saved recipes yet. Calculate a recipe, then choose Save recipe.</p>';

  document.querySelectorAll('[data-open]').forEach(b => b.onclick = async () => {
    const r = await api('/api/recipes/' + b.dataset.open);
    $('#recipeName').value = r.name;
    $('#servings').value = r.servings;
    setRows(r.ingredients);
    window.scrollTo({ top: 0, behavior: 'smooth' });
    calculate();
  });
  document.querySelectorAll('[data-del]').forEach(b => b.onclick = async () => {
    if (!confirm('Delete this recipe?')) return;
    await api('/api/recipes/' + b.dataset.del, { method: 'DELETE' });
    loadSaved();
  });
}

// ---------- food library ----------
function showFood(f) {
  document.querySelectorAll('.food').forEach(el => el.classList.toggle('on', el.dataset.id == f.id));
  $('#foodDetail').innerHTML = `
    <h3>${esc(f.name)}</h3>
    <p class="cat">${esc(f.category)}</p>
    <p>${esc(f.info)}</p>
    <div class="label" style="margin-top:12px">
      <div class="title" style="font-size:1.3rem">Per 100 g</div>
      <div class="cal"><small>Calories</small><b style="font-size:2rem">${f.calories}</b></div>
      <div class="line main"><span>Fat</span><span>${f.fat} g</span></div>
      <div class="line main"><span>Carbohydrate</span><span>${f.carbs} g</span></div>
      <div class="line sub"><span>Fibre</span><span>${f.fiber} g</span></div>
      <div class="line sub"><span>Sugars</span><span>${f.sugar} g</span></div>
      <div class="line main"><span>Protein</span><span>${f.protein} g</span></div>
      <div class="line main"><span>Sodium</span><span>${f.sodium} mg</span></div>
    </div>
    <p class="muted">${f.g_per_cup ? `1 cup is about ${f.g_per_cup} g. ` : ''}${f.g_per_piece ? `1 piece is about ${f.g_per_piece} g.` : ''}</p>
    <button class="btn primary" id="useFood" type="button">Add to my recipe</button>`;
  $('#useFood').onclick = () => {
    const empty = [...document.querySelectorAll('.ing')].find(r => !r.querySelector('.name').value);
    if (empty) empty.remove();
    addRow(f.name, '', f.g_per_piece ? 'piece' : 'g');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };
}

async function loadFoods(q = '') {
  const foods = await api('/api/foods?q=' + encodeURIComponent(q));
  if (!q) {
    allFoods = foods;
    $('#foodList').innerHTML = foods.map(f => `<option value="${esc(f.name)}">`).join('');
  }
  $('#foodGrid').innerHTML = foods.length
    ? foods.map(f => `<button class="food" data-id="${f.id}" type="button"><b>${esc(f.name)}</b><small>${esc(f.category)}, ${f.calories} kcal</small></button>`).join('')
    : '<p class="muted">No foods match. Try a different word.</p>';
  document.querySelectorAll('.food').forEach(el => el.onclick = () => showFood(foods.find(f => f.id == el.dataset.id)));
}

// ---------- wire up the page ----------
$('#addRow').onclick = () => addRow();
$('#analyze').onclick = calculate;
$('#save').onclick = saveRecipe;
$('#togglePaste').onclick = () => { $('#pasteBox').hidden = !$('#pasteBox').hidden; };
$('#parsePaste').onclick = () => {
  const list = $('#pasteText').value.split('\n').map(parseLine).filter(Boolean);
  if (!list.length) return showError('Type one ingredient per line, like "2 cups rice".');
  showError('');
  setRows(list);
  $('#pasteBox').hidden = true;
};
let timer;
$('#foodSearch').oninput = e => { clearTimeout(timer); timer = setTimeout(() => loadFoods(e.target.value.trim()), 200); };
document.querySelectorAll('.tab').forEach(t => t.onclick = () => {
  document.querySelectorAll('.tab').forEach(x => { x.classList.toggle('on', x === t); x.setAttribute('aria-selected', x === t); });
  $('#tab-library').hidden = t.dataset.tab !== 'library';
  $('#tab-saved').hidden = t.dataset.tab !== 'saved';
  if (t.dataset.tab === 'saved') loadSaved();
});

setRows([{ name: 'Rice (raw)', quantity: 1, unit: 'cup' }, { name: 'Onion', quantity: 1, unit: 'piece' }, { name: 'Vegetable oil', quantity: 2, unit: 'tbsp' }]);
loadFoods();
