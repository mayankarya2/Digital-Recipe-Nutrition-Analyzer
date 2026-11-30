# Digital Nutrition Recipe Analyzer

Enter recipe ingredients and get approximate nutrition values (calories, protein, carbs, fat, fibre, sugar, sodium)
as a Nutrition Facts label, per serving and for the whole recipe. Also browse food information and save recipes.

## Tech stack
- Frontend: HTML, CSS, JavaScript (in `public/`)
- Backend: Node.js + Express (`server.js`)
- Database: SQLite via Node's built-in `node:sqlite` (needs Node 22.13 or newer) (`db.js`, file `nutrition.db` is created automatically)

## How to run
1. Install Node.js (LTS) from https://nodejs.org
2. Open a terminal in this folder and run:
   npm install
   npm start
3. Open http://localhost:3000 in your browser.

## Project structure
- package.json    : dependencies and the start command
- db.js           : tables (foods, recipes, recipe_items) + starter food data
- server.js       : REST API and the nutrition calculation
- public/index.html, style.css, app.js : the website

## API
- GET    /api/foods?q=word  : search foods
- GET    /api/foods/:id     : one food
- POST   /api/analyze       : calculate nutrition (nothing is saved)
- POST   /api/recipes       : calculate and save a recipe
- GET    /api/recipes       : list saved recipes
- GET    /api/recipes/:id   : open one saved recipe
- DELETE /api/recipes/:id   : delete a recipe

## Add more foods
Add a row to the SEED list in db.js, delete `nutrition.db`, and run `npm start` again.
