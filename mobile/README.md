# Savat — mobil ilova (Android va iPhone)

Saytdagi do'kon (index.html) ning alohida, haqiqiy mobil ilovasi. Bitta kod — Android va iPhone uchun (Expo / React Native).
Sayt bilan bir xil Supabase (www.savatmarket.uz/api/sb orqali), bir xil kalitlar, bir xil narx qoidalari.

- `App.tsx` — ilova ildizi, pastki 5 bo'limli menyu
- `src/lib` — sayt bilan umumiy mantiq: narxlar (pricing.ts), API (api.ts), tarjimalar (i18n.ts, saytdan nusxa), ikonlar
- `src/screens` — sahifalar, `src/components` — umumiy qismlar
- Admin panel faqat saytda qoladi.

## Yig'ish
GitHub Actions (`.github/workflows/mobile-build.yml`) `mobile-app` shoxiga push bo'lganda:
Android APK (artifact `savat-android-apk`), emulyatorda tekshiruv rasmlari va iPhone simulyator yig'ishini qiladi.

Mahalliy: `npm ci`, keyin `npx expo start` (Expo Go) yoki `npx expo prebuild` + Android Studio / Xcode.

Eslatma: sayt tarjimalari o'zgarsa, `src/lib/i18n.ts` ni ham yangilang.

Natijalar (APK, emulyator va iPhone simulyator rasmlari) `mobile-ci-out` shoxiga ham qo'yiladi
(bu shox Vercel'da deploy qilinmaydi).

## Hozirgi APK haqida
Sinov uchun yig'ilgan: test kaliti bilan imzolangan (debug keystore). Telefonga to'g'ridan o'rnatiladi
("noma'lum manbalardan o'rnatish"ga ruxsat berib). Google Play uchun o'z kaliti bilan yangi yig'ish kerak.

## Do'konlarga chiqarish (keyin, egasining roziligi bilan)
- **Google Play:** Play Console akkaunti ($25, bir marta). Yangi yuklash kaliti (upload key) yaratiladi,
  `.aab` yig'iladi (`./gradlew bundleRelease`), do'kon sahifasi, maxfiylik siyosati havolasi, skrinshotlar.
- **App Store (iPhone):** Apple Developer Program ($99/yil, egasi ochadi). Keyin: bundle id
  `uz.savatmarket.app` ni ro'yxatdan o'tkazish, imzolash sertifikati va profil (EAS Build yoki Mac + Xcode),
  TestFlight orqali telefonda sinash, App Store Connect sahifasi, maxfiylik siyosati, ko'rib chiqishga yuborish.
  Kod tayyor: GitHub'da iPhone simulyatori uchun yig'ilib, ochilib tekshirilgan.
- Apple qoidasi: ilovada akkaunt ochish bo'lgani uchun akkauntni o'chirish imkoni ham talab qilinadi
  (hozir saytda ham yo'q — App Store'ga yuborishdan oldin qo'shish kerak).
