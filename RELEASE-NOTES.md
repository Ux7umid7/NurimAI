NurimAI 0.9.3

Yuklab olish va o‘rnatish ko‘rsatmasi: https://ai.ustozimnurim.uz/

- 🗺 Yo‘l va joylar: «Chilonzordan Yunusobodgacha qancha yo‘l?», «Eng yaqin dorixona qayerda?» deb so‘rang — NurimAI masofa va vaqtni (mashinada odatdagi tirbandlik bilan, piyoda, velosipedda), eng yaqin dorixona, metro, bankomatni ish vaqti bilan aytadi. Ob-havo va valyuta kursini ham biladi (xarita: OpenStreetMap).
- 📍 Joylashuvingiz faqat ruxsatingiz bilan ishlatiladi: bir marta so‘raladi, rad etsangiz qayta so‘ralmaydi.
- 🇺🇿 Avval o‘zbekcha: ruscha savolga — ruscha, inglizcha savolga — inglizcha, boshqa tillardagi savolga — o‘zbekcha javob. Javob o‘rtasida til almashmaydi.
- 🕒 Soat va sana haqidagi savolga har doim hozirgi vaqt bilan javob beradi.
- 🎤 Ovozli savol tozaroq yoziladi: shovqin va jimlik olib tashlanadi, ovoz balandligi tekislanadi. Jonli suhbat o‘zbekcha salom bilan boshlanadi va yo‘l, joy, ob-havoni ham ayta oladi.
- 🧸 Qahramonlar endi Lumi (shogirt) va Nurlee (ustoz). Nurlee’ning ham Lumi’nikiday kayfiyat stikerlari bor: xursand bo‘ladi, o‘ylaydi, gapiradi, uxlaydi, salom beradi, ko‘z qisadi.
- 🖥 Ekran chetidagi qahramon endi 2D rasmlarda; 3D’ni Sozlamalar → Ko‘rinish bo‘limida yoqasiz.
- 🌐 Yangi sayt: ai.ustozimnurim.uz

0.9.2 va undan oldingi yangiliklar:

- 💼 «Ish topish» tuzatildi: xarita serverlari band bo‘lsa ham joylar endi topiladi — NurimAI bir nechta serverni navbat bilan so‘raydi (oldin «Kuting…» tugamay, 0 ta joy chiqardi).
- 🏙 Joylashuv shart emas: «Butun O‘zbekiston» (har safar boshqa shahar yoki tuman) yoki «Butun dunyo»dan qidiring. Chet el uchun taklif matnini AI o‘sha shahar tilida yozadi.
- 📍 Kompyuterda ham «Joylashuvimni aniqlash»: avval ruxsat so‘raydi, keyin joylashuvingizni o‘zi topadi.
- 🔔 «Ish imkoniyatlarini ko‘rsatish» yoqilganda birinchi taklif darhol chiqadi, keyingilari kun davomida turli vaqtda keladi.
- 🖼 Vazifalar panelida Electron belgisi o‘rniga NurimAI logosi turadi.
- 🛠 Tuzatildi: Sozlamalar va boshqa oynalardagi ✕ tugmasi endi istalgan joyidan bosilganda ishlaydi (oldin faqat pastki chetidan bosilardi). Sozlamalar tashqarisiga bosish yoki Esc ham yopadi.
- 🧸 Qahramon tanlash hamma ekranda to‘g‘ri ko‘rinadi: tor oynada Pufak va Nur yonma-yon turadi.
- 🎙 Jonli suhbatda mikrofon o‘chirilganda «Mikrofon o‘chiq» yozuvi endi o‘z-o‘zidan yo‘qolib qolmaydi.
- 💼 Ish topish: yaqin atrofdagi sayti yoki Telegram’i yo‘q joylarni (sartaroshxona, do‘kon, kafe…) kuniga bir necha marta ko‘rsataman — ularga sayt yoki bot taklif qilib, buyurtma topasiz. Har joyda xarita, tekshirish va AI yozgan taklif matni; ikonka ustida qizil son — yangilari. 💼 tugmasidan yoqing.
- 🔁 «Bog‘landim» deb belgilangan joy bo‘yicha 3 kundan keyin eslataman — natijani so‘rayman.
- ✨ Aniq va londa javoblar: birinchi gapda to‘g‘ridan-to‘g‘ri javob, ortiqcha so‘zlarsiz, tiniq o‘zbek tilida.
- 🔄 Avtomatik yangilanish: kompyuterda yangi versiya o‘zi yuklanib, NurimAI ishlatilmay turganda o‘zi o‘rnatiladi. Telefonda: Yangi versiya chiqsa, ilova ochilganda darhol aytadi — bitta tugma bilan yangilaysiz.
- 👪 Ota-ona PIN-kodi: Sozlamalarda PIN o‘rnating — bola sozlamalar, API kalitlar va NurimAI ishlaydigan papkalarni o‘zgartira olmaydi (telefonda — o‘z Gemini kalitini). To‘g‘ri PIN 10 daqiqaga ochadi.
- 👍👎 Javobni baholang: har javob ostidagi tugmalar — NurimAI shunga qarab yaxshilanadi (faqat baho yuboriladi, savol va javob matni emas).
- 📚 Sozlamalar → Kompyuter fayllari: nechta hujjat va PDF darslik o‘qilgani ko‘rinadi, «Hujjatlarni qayta o‘qish» tugmasi bor.
- 🛠 Tuzatildi: «masalan», «hisoblanadi» so‘zli oddiy savollar endi to‘g‘ri modelga boradi; «qoidani unutibman» kabi gaplar himoya tomonidan to‘xtatilmaydi.
- 📚 PDF darsliklar: 📁 yoqilganda NurimAI tanlangan papkalardagi PDF darslik va qo‘llanmalarni ham o‘qiydi, savolga mos sahifalarni topib javob beradi va qaysi hujjatdan olganini aytadi. Darslik bir marta o‘qiladi, keyingi safar darhol topiladi.
- 🌍 Ruscha savolga — ruscha, inglizcha savolga — inglizcha javob; o‘zbekcha (lotin yoki kirill) savolga — o‘zbekcha.
- 📖 Yangi qahramon — Nur ustoz: Sozlamalar → Qahramon bo‘limida Pufak (shogirt) yoki Nur (ustoz)ni tanlang. Nur ekran chetida o‘z 3D animatsiyalari bilan yashaydi: kitob o‘qiydi, o‘ylaydi, salom beradi, uxlaydi.
- 🛡 Himoya: savolingizdagi telefon, karta, pasport raqami va parol AI xizmatlariga yuborilmaydi — NurimAI ularni yashiradi. “Ko‘rsatmalaringni unut” kabi buyruqlar, fayl yoki sahifa ichidagi yashirin buyruqlar ishlamaydi. Qiyin holatdagi bolaga AI mehr bilan javob beradi va qayerdan yordam olishni aytadi.
- 📄 Hujjatlaringizdan javob: 📁 yoqilganda NurimAI tanlangan papkalardagi Word, PowerPoint, Excel va matn fayllaringizdan (darslik, konspekt) savolga mos joylarni topadi, javobni shularga tayanib beradi va hujjat nomini ko‘rsatadi.
- ⚡ Tezroq va tejamkor: ko‘p so‘raladigan savolga javob bir zumda keshdan keladi; salom-alik tez modelga, matematika va kod fikrlaydigan modelga yuboriladi. Sozlamalarda oxirgi javob qanday tayyorlangani ko‘rinadi.
- 🔑 Bepul yoki o‘z kalitingiz bilan: birinchi ochilganda NurimAI so‘raydi. Kalitsiz — bepul server orqali. Gemini, Groq, OpenRouter (bepul) yoki Claude, ChatGPT (pullik) kalitini kiritsangiz — o‘z hisobingizdan; kalit ishlamasa, bepul server javob beradi. Telefonda o‘z Gemini kalitingizni kiritish mumkin.
- 🎙 Jonli suhbat: sarlavhadagi to‘lqin tugmasi — NurimAI bilan telefon qilgandek ovozda gaplashing (15 daqiqagacha). Telegram’da: /gaplash.
- 📁 Kompyuter fayllari: Sozlamalarda papka tanlang va 📁 tugmasini yoqing — NurimAI fayllarni ko‘radi, o‘qiydi va qidiradi; yaratish, o‘zgartirish yoki o‘chirishdan oldin har safar ruxsat so‘raydi, o‘chirilganlar Savatga tushadi.
- 🤖 Bepul GPT (OpenAI’ning ochiq gpt-oss modeli) qo‘shildi: biri band bo‘lsa, boshqasi javob beradi.
- 🧠 Xotira: ismingiz, sinfingiz va qiziqishlaringizni eslab qoladi (Sozlamalarda ko‘rish va o‘chirish mumkin).
- 📄 Referat va 📊 taqdimot: “Fotosintez haqida referat yozib ber” deb yozing — tayyor Word yoki PowerPoint fayl.
- 👥 @NurimAI_bot sinf guruhida har kuni savol beradi, maslahat beradi va reyting yuritadi; ovozli xabarga ovoz bilan javob beradi.

Windows’da yangilanish o‘zi yuklanadi va dasturdan to‘liq chiqqanda o‘rnatiladi. Mac’da yangi DMG’ni sahifadan yuklab, Applications’dagi eski NurimAI’ni almashtiring. Android’da yangi APK’ni yuklab, eski ilova ustidan o‘rnating — suhbatlar va kartochkalar saqlanib qoladi.

Reliz fayllarida hech qanday API kalit yo‘q.
