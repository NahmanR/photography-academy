# Photography Academy

מקור אחד, שלוש מהדורות:

- `docs/index.html` – האתר ב־GitHub Pages: נגן YouTube פנימי, ושמירה אונליין במאגר נתונים פרטי ונפרד. במאגר הזה אין נתוני למידה.

- `dist/claude/index.html` – הדף הפרטי ב־Claude. התקדמות והערות נשמרות במסד הנתונים של הדף (`records`, `history`, `backups`), קריאה וכתיבה לבעלים בלבד. יכולות נדרשות: `db`, `user`, `downloads`.
- `dist/share/photography-academy.html` – קובץ עצמאי נקי, שמירה בדפדפן בלבד.

## פקודות
- `npm ci`, `npm test`, `npm run build` (Node 22)
- עדכון תוכן: `npm run content:build`, ואז `npm run build`

## מבנה
- `web/assets/app.js` – ממשק וניווט. `CLAUDE` מבדיל בין המהדורות; `edition.mjs` מקבל את הערך בזמן הבנייה.
- `web/assets/storage.mjs` – אחסון מקומי, תור שינויים, סנכרון והתנגשויות.
- `web/assets/claude-cloud.mjs` – החיבור למסד הנתונים של Claude.
- `web/assets/github-cloud.mjs` – החיבור למאגר הנתונים הפרטי. המפתח נשמר בדפדפן בלבד, מוגבל למאגר אחד, והשמירה נדחית אם המאגר ציבורי.
- `tools/build.mjs` – אריזה לקובץ יחיד לכל מהדורה.

ב־Claude אי אפשר להטמיע YouTube, ולכן הסרטונים נפתחים שם בלשונית נפרדת והמיקום נשמר ידנית.
