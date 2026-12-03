# NurimAI ↔ Ustozim Nurim platformasi

NurimAI [ustozimnurim.uz](https://ustozimnurim.uz) platformasiga ulanishga tayyor, lekin hozircha **ulanmagan**: platformaga hech narsa yuborilmaydi va foydalanuvchiga hech narsa ko'rsatilmaydi. Ulash kodi `src/shared/platform.js` faylida.

## 1-bosqich: kurs havolalari (API kerak emas)

`PLATFORM.enabled = true` qilinsa, savol platformadagi kurs mavzusiga tegishli bo'lganda javob ostida havola chiqadi. Masalan, Python haqidagi savol ostida:

> 🎓 Ustozim Nurim’da «Python asoslari» kursi: https://ustozimnurim.uz/kurslar/python-asoslari

Kurslar ro'yxati platformaning ochiq sitemap'idan olingan (`COURSES`). Yangi kurs qo'shilsa, shu ro'yxatga qo'shiladi.

## 2-bosqich: hisob va natijalar (platforma API'si kerak)

`PLATFORM.api` ga platforma API manzili yoziladi. Platforma tomoni quyidagilarni berishi kerak:

| So'rov | Nima qaytaradi |
|---|---|
| OAuth 2.0 (PKCE) — "Ustozim Nurim bilan kirish" | foydalanuvchi tokeni (faqat o'qish va natija yozish huquqi bilan) |
| `GET /v1/courses` | `[{ slug, title, url, topics[] }]` — kurslar katalogi |
| `GET /v1/me` | `{ id, name, courses: [{ slug, progress }] }` — o'quvchining kurslari |
| `POST /v1/events` | o'quvchi roziligi bilan NurimAI natijalari: `{ kind: 'quiz'\|'cards', topic, score, total, at }` |

## NurimAI tomonida keyin qilinadigan ishlar

- Kirish tugmasi va tokenni shifrlab saqlash. Kompyuterda bu `safeStorage`, telefonda `localStorage`.
- Telefon ilovasining CSP `connect-src` ro'yxatiga platforma API manzilini qo'shish.
- Ustoz rejimidagi test va kartochka natijalarini (rozilik bilan) `progress()` orqali yuborish.
- O'quvchining kursiga qarab javobni moslashtirish. Masalan, kursda qaysi mavzuda turganini hisobga olish.

Savol va suhbat matni platformaga yuborilmaydi: faqat o'quvchi rozi bo'lgan natijalar ketadi.
