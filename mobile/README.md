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
