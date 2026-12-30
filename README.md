# Gym Buddy

An offline gym tracker for iPhone and Mac. Claude writes the plans; the app runs them.

## How it works
1. Answer the setup questions once.
2. On the **Plan** screen, tap **Copy request** and paste it into Claude.
3. Copy Claude's reply, paste it back into the app, then check and save the plan.
4. Train. Each session has a gym and a road version. Everything is logged on the device, with no internet needed.

The next request includes recent results, ratings and notes, so each plan builds on the last.

- **Streak:** weeks in a row (Monday to Sunday) that hit the target. Illness pauses it; road workouts count.
- **Data:** stored only on the device, never in this repository. Use **Settings > Save a backup** regularly. Devices do not sync.
- **Weights:** kilograms.

## For developers
Plain HTML, CSS and JavaScript with no build step or dependencies.

- `npm start` serves the app at http://localhost:8080
- `npm test` checks the rules (Node 20 or later)
- `js/exercises.js` is the exercise library, `js/logic.js` the streak, progression and plan rules, `js/app.js` the screens
- **Change `VERSION` in `sw.js` with every release**, or installed copies keep the old app
- Keep existing exercise ids: saved workouts refer to them
