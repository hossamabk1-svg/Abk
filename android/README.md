# مشوار · نسخة أندرويد للتجربة
التطبيق ده محاكاة محلية لمحرك الرحلة، مش خدمة حجز. مفهوش صلاحية إنترنت أو موقع. خريطة مغاغة وقراها من OpenStreetMap، والبحث محلي. دليل القرى يضم أسماء CAPMAS مع مرادفات شائعة. القرى ذات الموقع غير المؤكد تحتاج تحديد نقطة يدويًا بدل تخمين موقعها. الخط على الخريطة يوضح المكانين فقط ولا يمثل توجيهًا على الطريق. السعر ووقت الوصول وموقع السائق محاكاة. حسابات العميل والسائق والإدارة على نفس الجهاز؛ ما بتتزامنش مع أجهزة تانية. الرحلات تفضل محفوظة على الجهاز لحد مسح بيانات التجربة من الشاشة الرئيسية.

1. افتح «إلى أين؟»، ابحث عن شارع أو حدد نقطة من الخريطة، واختار الفئة وشوف السعر قبل التأكيد. خُد رمز الركوب من تفاصيل الرحلة.
2. من «حسابي»، بدّل للسائق، اقبل الرحلة، اضغط «وصلت للراكب»، واكتب الرمز. أنهِ الرحلة لعرض الإيصال التدريبي.
3. ارجع للعميل لتقييم الرحلة، أو افتح الإدارة للمراجعة.

## Build and test
Use Node 22+, JDK 17+, Android SDK platform 35, build-tools 35.0.0, zip and a current Android System WebView. From the repo root:

```sh
npm ci --prefix android
ANDROID_SDK_ROOT=/path/to/sdk bash android/build.sh
CHROMIUM=/path/to/chromium node android/smoke.cjs
npm test
```

The APK is saved in `android/build/ABK-Mashwar-Demo.apk`. The demo key is generated locally and is never a production release key. Keep the same local demo key to upgrade a matching installed APK in place.

The Android WebView serves local assets under a restricted HTTPS origin. The demo reuses the pilot fare and trip state machine with an in-app SQLite database and synthetic accounts; production server authentication and database defaults are unchanged. The UI smoke test checks the packaged assets in a phone-sized Chromium viewport, not an Android runtime or a physical phone.

## تحديثات المحتوى
نسخة التأسيس تستعلم من مصدر HTTPS محدد عند فتح التطبيق. بتتحقق من توقيع حزمة المحتوى قبل حفظها، وبتستخدمها في الفتح التالي بدون إعادة تثبيت. يفضل التطبيق متاح بخريطة النسخة الأساسية أو آخر حزمة موثوقة لو الاتصال مش شغال. تحديثات الواجهة والخرائط والأسعار التجريبية ممكنة عبر الحزمة؛ أي تغيير في كود أندرويد أو الصلاحيات يحتاج APK. مخزن الرحلات المحلي نفسه محفوظ. حزمة المحتوى مفيهاش حسابات أو رحلات أو مفاتيح خاصة.

## التطبيقات الثلاثة المتصلة (تجربة)
ابنِ كل تطبيق بـ `ABK_ROLE=rider|driver|admin ABK_HOST=<verified-pilot>.onrender.com bash android/build.sh`. لكل دور معرّف أندرويد مستقل. الـAPK لا يتضمن مفتاح حساب. تسجيل الدخول يتطلب مفتاحًا مطابقًا للدور من إدارة التجربة. الخدمة التجريبية تربط التطبيقات ببيانات مشتركة، ولا تفتح الحجز العام أو الدفع. النسخة المجانية تستخدم ذاكرة مؤقتة، لذلك قد تضيع سجلات التجارب عند إعادة تشغيل الخدمة. الإلغاء متاح للعميل والإدارة قبل البدء وللسائق بعد القبول وقبل البدء؛ الرحلة الجارية لا تُلغى من ذلك الزر.
