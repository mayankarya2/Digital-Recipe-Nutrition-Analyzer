// ---------- BACKEND (Node.js + Express) ----------
const express = require('express');
const path = require('path');
const db = require('./db');

const app = express();
app.use(express.json());
app.use(express.static(path.join(__dirname, 'public')));

const NUTRIENTS = ['calories', 'protein', 'carbs', 'fat', 'fiber', 'sugar', 'sodium'];
const round = n => Math.round(n * 10) / 10;

// ---- helpers ----
const norm = s => String(s || '').toLowerCase().replace(/[^a-z0-9 ]/g, ' ').replace(/\s+/g, ' ').trim();

// Find the best matching food for what the user typed ("2 tomatoes" -> Tomato)
function matchFood(text, foods) {
  const q = norm(text);
  if (!q) return null;
  let best = null, bestScore = 0;
  for (const f of foods) {
    const names = [f.name, ...f.aliases.split(',')].map(norm).filter(Boolean);
    let score = 0;
    for (const n of names) {
      if (n === q) score = Math.max(score, 3);
      else if (q.includes(n) || n.includes(q)) score = Math.max(score, 2);
      else if (q.split(' ').some(w => w.length > 2 && n.split(' ').includes(w))) score = Math.max(score, 1);
    }
    if (score > bestScore) { best = f; bestScore = score; }
  }
  return best;
}

// Convert quantity + unit into grams for a given food
function toGrams(food, qty, unit) {
  const cup = food.g_per_cup || 200;
  switch (unit) {
    case 'g': return qty;
    case 'kg': return qty * 1000;
    case 'oz': return qty * 28.35;
    case 'lb': return qty * 453.6;
    case 'ml': return (qty * cup) / 240;
    case 'l': return (qty * 1000 * cup) / 240;
    case 'cup': return qty * cup;
    case 'tbsp': return (qty * cup) / 16;
    case 'tsp': return (qty * cup) / 48;
    case 'piece': return food.g_per_piece ? qty * food.g_per_piece : null;
    default: return null;
  }
}

// Short health notes based on one serving
function insights(perServing) {
  const tips = [];
  if (perServing.calories > 700) tips.push({ type: 'warn', text: 'This is a high-calorie serving (over 700 kcal).' });
  else if (perServing.calories < 150) tips.push({ type: 'good', text: 'Light serving: under 150 kcal.' });
  if (perServing.protein >= 20) tips.push({ type: 'good', text: 'High in protein (20 g or more per serving).' });
  if (perServing.fiber >= 6) tips.push({ type: 'good', text: 'Good source of fibre (6 g or more per serving).' });
  if (perServing.sodium > 800) tips.push({ type: 'warn', text: 'High in sodium. Try using less salt.' });
  if (perServing.sugar > 20) tips.push({ type: 'warn', text: 'High in sugar (over 20 g per serving).' });
  if (perServing.fat > 30) tips.push({ type: 'warn', text: 'High in fat (over 30 g per serving).' });
  return tips;
}

// The main calculation used by both /api/analyze and /api/recipes
function analyze({ name, servings, ingredients }) {
  const foods = db.prepare('SELECT * FROM foods').all();
  const sv = Math.max(1, parseInt(servings) || 1);
  const total = Object.fromEntries(NUTRIENTS.map(n => [n, 0]));
  const items = [], unmatched = [];

  for (const ing of ingredients) {
    const qty = parseFloat(ing.quantity);
    const unit = String(ing.unit || 'g').toLowerCase();
    const label = String(ing.name || '').trim();
    if (!label) continue;
    if (!(qty > 0)) { unmatched.push({ name: label, reason: 'Enter a quantity greater than 0.' }); continue; }
    const food = matchFood(label, foods);
    if (!food) { unmatched.push({ name: label, reason: 'Not in the food database yet.' }); continue; }
    const grams = toGrams(food, qty, unit);
    if (grams === null) { unmatched.push({ name: label, reason: `No "${unit}" size known for ${food.name}. Use grams instead.` }); continue; }

    const row = { input: label, quantity: qty, unit, food_id: food.id, food: food.name, grams: round(grams) };
    for (const n of NUTRIENTS) {
      row[n] = round((food[n] * grams) / 100);
      total[n] += (food[n] * grams) / 100;
    }
    items.push(row);
  }

  const totals = {}, perServing = {};
  for (const n of NUTRIENTS) { totals[n] = round(total[n]); perServing[n] = round(total[n] / sv); }
  return { name: name || 'Untitled recipe', servings: sv, items, unmatched, totals, perServing, insights: insights(perServing) };
}

// ---- FOOD ROUTES ----
app.get('/api/foods', (req, res) => {
  const q = `%${String(req.query.q || '').toLowerCase()}%`;
  const rows = db.prepare(`SELECT * FROM foods
    WHERE lower(name) LIKE ? OR lower(aliases) LIKE ? OR lower(category) LIKE ?
    ORDER BY name`).all(q, q, q);
  res.json(rows);
});

app.get('/api/foods/:id', (req, res) => {
  const food = db.prepare('SELECT * FROM foods WHERE id = ?').get(req.params.id);
  if (!food) return res.status(404).json({ error: 'Food not found' });
  res.json(food);
});

// ---- ANALYZE (does not save anything) ----
app.post('/api/analyze', (req, res) => {
  const { ingredients } = req.body;
  if (!Array.isArray(ingredients) || ingredients.length === 0)
    return res.status(400).json({ error: 'Add at least one ingredient.' });
  res.json(analyze(req.body));
});

// ---- RECIPE ROUTES (save / list / open / delete) ----
app.post('/api/recipes', (req, res) => {
  const { ingredients } = req.body;
  if (!Array.isArray(ingredients) || ingredients.length === 0)
    return res.status(400).json({ error: 'Add at least one ingredient.' });
  const r = analyze(req.body);
  if (r.items.length === 0) return res.status(400).json({ error: 'No ingredient could be matched, so there is nothing to save.' });

  const save = db.transaction(() => {
    const info = db.prepare(`INSERT INTO recipes (name, servings, calories, protein, carbs, fat, fiber, sugar, sodium)
      VALUES (?,?,?,?,?,?,?,?,?)`).run(r.name, r.servings, ...NUTRIENTS.map(n => r.totals[n]));
    const ins = db.prepare('INSERT INTO recipe_items (recipe_id, food_name, food_id, quantity, unit) VALUES (?,?,?,?,?)');
    for (const it of r.items) ins.run(info.lastInsertRowid, it.input, it.food_id, it.quantity, it.unit);
    return info.lastInsertRowid;
  });
  res.status(201).json({ id: save(), ...r });
});

app.get('/api/recipes', (req, res) => {
  res.json(db.prepare('SELECT * FROM recipes ORDER BY id DESC').all());
});

app.get('/api/recipes/:id', (req, res) => {
  const recipe = db.prepare('SELECT * FROM recipes WHERE id = ?').get(req.params.id);
  if (!recipe) return res.status(404).json({ error: 'Recipe not found' });
  recipe.ingredients = db.prepare(
    'SELECT food_name AS name, quantity, unit FROM recipe_items WHERE recipe_id = ?').all(req.params.id);
  res.json(recipe);
});

app.delete('/api/recipes/:id', (req, res) => {
  db.prepare('DELETE FROM recipes WHERE id = ?').run(req.params.id);
  res.json({ ok: true });
});

const PORT = process.env.PORT || 3000;
app.listen(PORT, () => console.log(`Digital Nutrition Recipe Analyzer running at http://localhost:${PORT}`));
