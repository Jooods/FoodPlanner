# Peso Budget Meal Planner

1. Confirm `.env` has your real Supabase **Project URL** (`https://<project-ref>.supabase.co`), secret key, and Gemini key.
2. Install and run:

```bash
npm install
npm start
```

3. Open http://localhost:3000

The app loads `food_products` from Supabase, then uses **gemini-3.5-flash-lite** (free-tier Flash Lite) to build breakfast, lunch, and dinner for the number of days you enter.
