// ---------- DATABASE (SQLite, built into Node.js, nothing to compile) ----------
// Creates the tables and fills the foods table with starter data on first run.
// All nutrition values are APPROXIMATE and given per 100 g of the food.
const { DatabaseSync } = require('node:sqlite');
const path = require('path');

const db = new DatabaseSync(path.join(__dirname, 'nutrition.db'));
db.exec('PRAGMA journal_mode = WAL');
db.exec('PRAGMA foreign_keys = ON');

// Small helper: run a function inside one database transaction (all or nothing)
db.transaction = fn => (...args) => {
  db.exec('BEGIN');
  try { const result = fn(...args); db.exec('COMMIT'); return result; }
  catch (err) { db.exec('ROLLBACK'); throw err; }
};

db.exec(`
CREATE TABLE IF NOT EXISTS foods (
  id        INTEGER PRIMARY KEY AUTOINCREMENT,
  name      TEXT NOT NULL UNIQUE,
  aliases   TEXT DEFAULT '',          -- comma separated other names (dahi, atta ...)
  category  TEXT NOT NULL,
  calories  REAL NOT NULL,            -- kcal per 100 g
  protein   REAL NOT NULL,            -- g per 100 g
  carbs     REAL NOT NULL,
  fat       REAL NOT NULL,
  fiber     REAL NOT NULL,
  sugar     REAL NOT NULL,
  sodium    REAL NOT NULL,            -- mg per 100 g
  g_per_cup   REAL,                   -- grams in 1 cup (used for cup/tbsp/tsp/ml)
  g_per_piece REAL,                   -- grams in 1 piece / slice / clove
  info      TEXT DEFAULT ''           -- short food information shown to the user
);

CREATE TABLE IF NOT EXISTS recipes (
  id         INTEGER PRIMARY KEY AUTOINCREMENT,
  name       TEXT NOT NULL,
  servings   INTEGER NOT NULL DEFAULT 1,
  calories   REAL, protein REAL, carbs REAL, fat REAL,
  fiber      REAL, sugar REAL, sodium REAL,   -- totals for the whole recipe
  created_at TEXT DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS recipe_items (
  id         INTEGER PRIMARY KEY AUTOINCREMENT,
  recipe_id  INTEGER NOT NULL REFERENCES recipes(id) ON DELETE CASCADE,
  food_name  TEXT NOT NULL,             -- what the user typed
  food_id    INTEGER REFERENCES foods(id),
  quantity   REAL NOT NULL,
  unit       TEXT NOT NULL
);
`);

// name, aliases, category, kcal, protein, carbs, fat, fiber, sugar, sodium(mg), g/cup, g/piece, info
const SEED = [
  ['Rice (raw)', 'rice,white rice,basmati rice,chawal', 'Grains', 365, 7.1, 80, 0.7, 1.3, 0.1, 5, 185, null, 'Staple grain. Mostly starch, so it is an energy food. Roughly triples in weight when cooked.'],
  ['Wheat flour (atta)', 'atta,wheat flour,flour,whole wheat flour,maida', 'Grains', 340, 12, 72, 1.7, 11, 0.4, 2, 120, null, 'Whole wheat flour keeps the bran, so it has more fibre than refined flour.'],
  ['Oats', 'oats,rolled oats,oatmeal', 'Grains', 389, 17, 66, 7, 10.6, 1, 2, 80, null, 'Rich in beta-glucan fibre, which helps keep cholesterol in check.'],
  ['Pasta (raw)', 'pasta,macaroni,spaghetti,noodles', 'Grains', 371, 13, 75, 1.5, 3.2, 2.7, 6, 100, null, 'Made from durum wheat. Absorbs water and about doubles in weight when cooked.'],
  ['Bread (white)', 'bread,white bread,bread slice', 'Grains', 265, 9, 49, 3.2, 2.7, 5, 491, null, 28, 'Quick carbs. Packaged bread can be high in sodium.'],
  ['Besan (gram flour)', 'besan,gram flour,chickpea flour', 'Grains', 387, 22, 58, 6.7, 11, 11, 64, 92, null, 'Made from ground chickpeas. High in protein for a flour.'],
  ['Toor dal (raw)', 'toor dal,arhar dal,tur dal,pigeon pea,dal,lentils', 'Pulses', 343, 22, 63, 1.5, 15, 3, 17, 200, null, 'Pigeon peas. Good plant protein and fibre, usually eaten with rice or roti.'],
  ['Moong dal (raw)', 'moong dal,moong,green gram,mung beans', 'Pulses', 347, 24, 63, 1.2, 16, 6.7, 15, 200, null, 'Light and easy to digest. One of the higher-protein pulses.'],
  ['Chickpeas (raw)', 'chickpeas,chana,kabuli chana,chole,garbanzo', 'Pulses', 364, 19, 61, 6, 17, 11, 24, 200, null, 'High in protein and fibre. Soak overnight before cooking.'],
  ['Paneer', 'paneer,cottage cheese', 'Dairy', 265, 18, 1.2, 21, 0, 1.2, 22, 225, null, 'Fresh Indian cheese. Very good protein source, but also high in fat.'],
  ['Milk (whole)', 'milk,full cream milk,doodh', 'Dairy', 61, 3.2, 4.8, 3.3, 0, 5, 43, 244, null, 'Source of calcium, protein and vitamin B12.'],
  ['Curd (yogurt)', 'curd,yogurt,yoghurt,dahi', 'Dairy', 61, 3.5, 4.7, 3.3, 0, 4.7, 46, 245, null, 'Fermented milk with live cultures that support gut health.'],
  ['Cheese (cheddar)', 'cheese,cheddar,cheese slice', 'Dairy', 403, 25, 1.3, 33, 0, 0.5, 621, 113, 20, 'Concentrated protein and fat. Watch the sodium.'],
  ['Butter', 'butter,makhan', 'Fats & Oils', 717, 0.9, 0.1, 81, 0, 0.1, 11, 227, null, 'Mostly saturated fat. A little goes a long way.'],
  ['Ghee', 'ghee,clarified butter', 'Fats & Oils', 900, 0, 0, 100, 0, 0, 0, 205, null, 'Clarified butter. Pure fat with a high smoke point.'],
  ['Vegetable oil', 'oil,vegetable oil,cooking oil,sunflower oil,mustard oil,olive oil,refined oil', 'Fats & Oils', 884, 0, 0, 100, 0, 0, 0, 218, null, 'Pure fat. 1 tablespoon is about 120 kcal.'],
  ['Sugar', 'sugar,cheeni,white sugar', 'Sweeteners', 387, 0, 100, 0, 0, 100, 1, 200, null, 'Pure sucrose. Calories but no other nutrients.'],
  ['Honey', 'honey,shahad', 'Sweeteners', 304, 0.3, 82, 0, 0.2, 82, 4, 340, null, 'Natural sugar. Slightly sweeter than table sugar, so you can use a bit less.'],
  ['Salt', 'salt,namak,table salt', 'Spices', 0, 0, 0, 0, 0, 0, 38758, 288, null, 'Almost pure sodium chloride. 1 tsp is about 2,300 mg sodium, the full daily limit.'],
  ['Red chilli powder', 'chilli powder,red chili powder,chili powder,lal mirch', 'Spices', 282, 12, 50, 14, 35, 10, 30, 100, null, 'Adds heat from capsaicin. Used in small amounts.'],
  ['Egg', 'egg,eggs,anda', 'Protein', 143, 12.6, 0.7, 9.5, 0, 0.4, 142, null, 50, 'Complete protein with all essential amino acids. 1 large egg is about 50 g.'],
  ['Chicken breast (raw)', 'chicken,chicken breast,boneless chicken', 'Protein', 120, 22.5, 0, 2.6, 0, 0, 45, 140, null, 'Lean, high-protein meat. Cook fully to be safe.'],
  ['Tofu', 'tofu,soya paneer', 'Protein', 76, 8, 1.9, 4.8, 0.3, 0.6, 7, 250, null, 'Soy curd. Plant protein with little carbohydrate.'],
  ['Almonds', 'almonds,badam', 'Nuts & Seeds', 579, 21, 22, 50, 12.5, 4.4, 1, 143, null, 'Healthy unsaturated fats, vitamin E and fibre. Calorie dense.'],
  ['Peanuts', 'peanuts,groundnut,moongfali', 'Nuts & Seeds', 567, 26, 16, 49, 8.5, 4, 18, 146, null, 'Protein-rich legume that is eaten like a nut.'],
  ['Potato', 'potato,potatoes,aloo', 'Vegetables', 77, 2, 17, 0.1, 2.2, 0.8, 6, 150, 150, 'Starchy vegetable with potassium and vitamin C.'],
  ['Onion', 'onion,onions,pyaz', 'Vegetables', 40, 1.1, 9.3, 0.1, 1.7, 4.2, 4, 160, 110, 'Adds flavour to almost every curry. Low in calories.'],
  ['Tomato', 'tomato,tomatoes,tamatar', 'Vegetables', 18, 0.9, 3.9, 0.2, 1.2, 2.6, 5, 180, 120, 'Rich in lycopene, which becomes easier to absorb when cooked.'],
  ['Spinach', 'spinach,palak', 'Vegetables', 23, 2.9, 3.6, 0.4, 2.2, 0.4, 79, 30, null, 'Leafy green rich in iron, folate and vitamin K.'],
  ['Carrot', 'carrot,carrots,gajar', 'Vegetables', 41, 0.9, 9.6, 0.2, 2.8, 4.7, 69, 128, 60, 'High in beta-carotene, which the body turns into vitamin A.'],
  ['Cauliflower', 'cauliflower,gobi,phool gobi', 'Vegetables', 25, 1.9, 5, 0.3, 2, 1.9, 30, 100, null, 'Low-calorie, high-fibre vegetable.'],
  ['Green peas', 'peas,green peas,matar', 'Vegetables', 81, 5.4, 14, 0.4, 5.7, 5.7, 5, 145, null, 'One of the higher-protein vegetables, with plenty of fibre.'],
  ['Capsicum', 'capsicum,bell pepper,shimla mirch', 'Vegetables', 20, 0.9, 4.6, 0.2, 1.7, 2.4, 3, 150, 120, 'Very high in vitamin C, especially the red kind.'],
  ['Garlic', 'garlic,lasun', 'Vegetables', 149, 6.4, 33, 0.5, 2.1, 1, 17, 136, 3, 'Used in small amounts. 1 clove is about 3 g.'],
  ['Ginger', 'ginger,adrak', 'Vegetables', 80, 1.8, 18, 0.8, 2, 1.7, 13, 96, null, 'Adds flavour and is traditionally used for digestion.'],
  ['Coriander leaves', 'coriander,cilantro,dhania,coriander leaves', 'Vegetables', 23, 2.1, 3.7, 0.5, 2.8, 0.9, 46, 16, null, 'Fresh herb. Usually added at the end as a garnish.'],
  ['Banana', 'banana,bananas,kela', 'Fruits', 89, 1.1, 23, 0.3, 2.6, 12, 1, 150, 118, 'Quick energy and a good source of potassium.'],
  ['Apple', 'apple,apples,seb', 'Fruits', 52, 0.3, 14, 0.2, 2.4, 10, 1, 125, 180, 'Contains pectin fibre. Eat the skin for extra fibre.'],
  ['Lemon', 'lemon,lime,nimbu', 'Fruits', 29, 1.1, 9.3, 0.3, 2.8, 2.5, 2, 244, 60, 'High in vitamin C. Mostly used for its juice and acidity.'],
];

const count = db.prepare('SELECT COUNT(*) AS n FROM foods').get().n;
if (count === 0) {
  const insert = db.prepare(`INSERT INTO foods
    (name, aliases, category, calories, protein, carbs, fat, fiber, sugar, sodium, g_per_cup, g_per_piece, info)
    VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?)`);
  db.transaction(rows => rows.forEach(r => insert.run(...r)))(SEED);
  console.log(`Seeded ${SEED.length} foods.`);
}

module.exports = db;
