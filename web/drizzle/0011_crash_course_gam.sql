-- The Core Module Crash Course (January sitting) now also covers the General Academic Module (GAM).
-- Only the summary, the "Included" list and the syllabus change; dates, schedule, sessions and fee stay as set in the admin panel.
UPDATE "batches"
SET "data" = "data" || '{
  "summary": "Five intensive weeks for the 16 Jan dMAT: the three Core subtests plus General Academic Module (GAM) strategy, with a full mock every week and a live review.",
  "includes": [
    "15 live sessions with recordings",
    "Core subtests and General Academic Module (GAM) strategy",
    "Weekly full mock with live review",
    "Full Pack: all 10 full mocks and 40 section tests",
    "Doubt-clearing group"
  ],
  "syllabus": [
    {"title": "Week 1: Figure Sequences", "points": ["Movement rules: straight, diagonal, border paths, bouncing", "Growing steps (x + 1), rotation and colour cycles", "Spotting several figures with different rules at once"]},
    {"title": "Week 2: Mathematical Equations", "points": ["Substitution chains and solving in your head", "Range reasoning: using the 1–20 limit (e.g. A + B = 2)", "Speed techniques and checking answers"]},
    {"title": "Week 3: Latin Squares", "points": ["Direct and multi-step deductions", "Which field to fill first", "Time management across 20 tasks in 25 minutes"]},
    {"title": "Week 4: General Academic Module (GAM)", "points": ["Reading academic texts fast: structure first, details when a question needs them", "Calculating from tables, graphs and formulas without a calculator", "Eliminating wrong options and pacing 10 texts in 90 minutes"]},
    {"title": "Week 5: Full mocks and exam strategy", "points": ["Full mocks (Core + GAM) under exam conditions", "Live review of the hardest questions", "Exam-day plan: timing, breaks and guessing"]}
  ]
}'::jsonb
WHERE "slug" = 'core-crash-course-jan';
