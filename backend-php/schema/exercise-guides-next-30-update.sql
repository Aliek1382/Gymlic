-- Fill only a missing image on an existing, visible shared exercise.
UPDATE exercises e
JOIN (
    SELECT 'Cable Crossover' AS name_en, '/exercise-guides/30-v1/cable-fly.webp' AS image_url
    UNION ALL SELECT 'Deadlift' AS name_en, '/exercise-guides/30-v1/deadlift.webp' AS image_url
    UNION ALL SELECT 'Barbell Shrug' AS name_en, '/exercise-guides/30-v1/shrug.webp' AS image_url
    UNION ALL SELECT 'Leg Curl' AS name_en, '/exercise-guides/30-v1/lying-leg-curl.webp' AS image_url
    UNION ALL SELECT 'Romanian Deadlift' AS name_en, '/exercise-guides/30-v1/romanian-deadlift.webp' AS image_url
    UNION ALL SELECT 'Standing Calf Raise' AS name_en, '/exercise-guides/30-v1/standing-calf-raise.webp' AS image_url
    UNION ALL SELECT 'Seated Calf Raise' AS name_en, '/exercise-guides/30-v1/seated-calf-raise.webp' AS image_url
    UNION ALL SELECT 'Dumbbell Shoulder Press' AS name_en, '/exercise-guides/30-v1/seated-dumbbell-press.webp' AS image_url
    UNION ALL SELECT 'Bent-Over Rear Delt Raise' AS name_en, '/exercise-guides/30-v1/bent-over-rear-delt-raise.webp' AS image_url
    UNION ALL SELECT 'Dumbbell Front Raise' AS name_en, '/exercise-guides/30-v1/front-raise.webp' AS image_url
    UNION ALL SELECT 'Dumbbell Curl' AS name_en, '/exercise-guides/30-v1/bicep-curl.webp' AS image_url
    UNION ALL SELECT 'Hammer Curl' AS name_en, '/exercise-guides/30-v1/hammer-curl.webp' AS image_url
    UNION ALL SELECT 'Preacher Curl' AS name_en, '/exercise-guides/30-v1/preacher-curl.webp' AS image_url
    UNION ALL SELECT 'Cable Curl' AS name_en, '/exercise-guides/30-v1/cable-curl.webp' AS image_url
    UNION ALL SELECT 'Triceps Pushdown' AS name_en, '/exercise-guides/30-v1/tricep-pushdown.webp' AS image_url
    UNION ALL SELECT 'Lying Triceps Extension (Skull Crusher)' AS name_en, '/exercise-guides/30-v1/skull-crusher.webp' AS image_url
    UNION ALL SELECT 'Triceps Dip' AS name_en, '/exercise-guides/30-v1/dip.webp' AS image_url
    UNION ALL SELECT 'Dumbbell Kickback' AS name_en, '/exercise-guides/30-v1/tricep-kickback.webp' AS image_url
    UNION ALL SELECT 'Overhead Triceps Extension' AS name_en, '/exercise-guides/30-v1/dumbbell-overhead-tricep-extension.webp' AS image_url
    UNION ALL SELECT 'Hanging Leg Raise' AS name_en, '/exercise-guides/30-v1/hanging-leg-raise.webp' AS image_url
    UNION ALL SELECT 'Cable Crunch' AS name_en, '/exercise-guides/30-v1/cable-crunch.webp' AS image_url
    UNION ALL SELECT 'Russian Twist' AS name_en, '/exercise-guides/30-v1/russian-twist.webp' AS image_url
    UNION ALL SELECT 'Running' AS name_en, '/exercise-guides/30-v1/running.webp' AS image_url
    UNION ALL SELECT 'Jump Rope' AS name_en, '/exercise-guides/30-v1/jump-rope.webp' AS image_url
    UNION ALL SELECT 'Elliptical Trainer' AS name_en, '/exercise-guides/30-v1/elliptical.webp' AS image_url
    UNION ALL SELECT 'Machine Chest Press' AS name_en, '/exercise-guides/30-v1/machine-chest-press.webp' AS image_url
    UNION ALL SELECT 'Front Squat' AS name_en, '/exercise-guides/30-v1/front-squat.webp' AS image_url
    UNION ALL SELECT 'Glute Bridge' AS name_en, '/exercise-guides/30-v1/glute-bridge.webp' AS image_url
    UNION ALL SELECT 'Incline Dumbbell Curl' AS name_en, '/exercise-guides/30-v1/incline-dumbbell-curl.webp' AS image_url
    UNION ALL SELECT 'T-Bar Row' AS name_en, '/exercise-guides/30-v1/t-bar-row.webp' AS image_url
) guides ON guides.name_en = e.name_en
SET e.image_url = guides.image_url
WHERE e.created_by IS NULL AND e.is_hidden = 0
  AND COALESCE(TRIM(e.image_url), '') = '';

-- Install the matching shared preset on databases missing that library entry.
INSERT INTO exercises (id, name, name_en, muscle_group, image_url, description, created_by)
SELECT UUID(), guides.name, guides.name_en, guides.muscle_group, guides.image_url, guides.description, NULL
FROM (
    SELECT 'Cable Crossover' AS name_en, 'کراس اُور سیم‌کش' AS name, 'سینه' AS muscle_group, '/exercise-guides/30-v1/cable-fly.webp' AS image_url, 'آماده‌سازی: بین دو قرقرهٔ بالا بایستید، دسته‌ها را بگیرید و کمی به جلو خم شوید.
اجرا: دست‌ها را قوسی جلوی بدن به هم نزدیک کنید و سینه را فشار دهید.
نکته: کشش ثابت کابل برای انقباض و شکل‌دهی سینه عالی است؛ بدن را تکان ندهید.
عضلات کمکی: دلتوئید جلویی.' AS description
    UNION ALL SELECT 'Deadlift' AS name_en, 'ددلیفت' AS name, 'پشت' AS muscle_group, '/exercise-guides/30-v1/deadlift.webp' AS image_url, 'آماده‌سازی: پاها به‌اندازهٔ عرض لگن، هالتر روی وسط کف پا و دست‌ها بیرون زانو.
اجرا: با فشار پاها و باز کردن لگن بایستید و هالتر را نزدیک بدن نگه دارید.
نکته: کمر کاملاً صاف بماند؛ در شروع با وزنهٔ سبک تکنیک را یاد بگیرید.
عضلات کمکی: باسن، همسترینگ، ذوزنقه و ساعد.' AS description
    UNION ALL SELECT 'Barbell Shrug' AS name_en, 'شراگ با هالتر' AS name, 'پشت' AS muscle_group, '/exercise-guides/30-v1/shrug.webp' AS image_url, 'آماده‌سازی: هالتر را با دست‌های صاف جلوی ران‌ها بگیرید.
اجرا: شانه‌ها را مستقیم به سمت گوش‌ها بالا بکشید، یک ثانیه نگه دارید و پایین بیاورید.
نکته: شانه‌ها را نچرخانید؛ برای وزنه‌های سنگین از مچ‌بند کمک بگیرید.
عضلات کمکی: ساعد.' AS description
    UNION ALL SELECT 'Leg Curl' AS name_en, 'پشت پا با دستگاه' AS name, 'پا' AS muscle_group, '/exercise-guides/30-v1/lying-leg-curl.webp' AS image_url, 'آماده‌سازی: روی دستگاه دمر یا نشسته قرار بگیرید و پد را پشت ساق، بالای پاشنه، تنظیم کنید.
اجرا: ساق‌ها را به سمت باسن خم کنید و آرام برگردید.
نکته: لگن از پد بلند نشود و حرکت را کنترل‌شده انجام دهید.
عضلات کمکی: ساق پا.' AS description
    UNION ALL SELECT 'Romanian Deadlift' AS name_en, 'ددلیفت رومانیایی' AS name, 'پا' AS muscle_group, '/exercise-guides/30-v1/romanian-deadlift.webp' AS image_url, 'آماده‌سازی: هالتر را جلوی ران‌ها بگیرید، زانوها کمی خم و کمر صاف.
اجرا: لگن را به عقب ببرید و هالتر را کنار پاها تا زیر زانو پایین بیاورید، سپس با فشار لگن بایستید.
نکته: هالتر نزدیک بدن بماند و کشش همسترینگ حس شود؛ کمر گرد نشود.
عضلات کمکی: باسن و کمر.' AS description
    UNION ALL SELECT 'Standing Calf Raise' AS name_en, 'ساق پا ایستاده' AS name, 'ساق پا' AS muscle_group, '/exercise-guides/30-v1/standing-calf-raise.webp' AS image_url, 'آماده‌سازی: روی دستگاه یا لبهٔ پله فقط جلوی کف پا را بگذارید.
اجرا: پاشنه‌ها را تا حد ممکن بالا ببرید و تا کشش کامل پایین بیاورید.
نکته: دامنهٔ کامل و مکث کوتاه در بالا مهم‌تر از وزنهٔ سنگین است.
عضلات کمکی: ندارد (ایزوله).' AS description
    UNION ALL SELECT 'Seated Calf Raise' AS name_en, 'ساق پا نشسته' AS name, 'ساق پا' AS muscle_group, '/exercise-guides/30-v1/seated-calf-raise.webp' AS image_url, 'آماده‌سازی: روی دستگاه بنشینید و پد را روی زانوها تنظیم کنید.
اجرا: پاشنه‌ها را بالا ببرید و آرام پایین بیاورید.
نکته: با زانوی خم عضلهٔ نعلی (سولئوس) بیشتر درگیر می‌شود.
عضلات کمکی: ندارد (ایزوله).' AS description
    UNION ALL SELECT 'Dumbbell Shoulder Press' AS name_en, 'پرس سرشانه دمبل' AS name, 'شانه' AS muscle_group, '/exercise-guides/30-v1/seated-dumbbell-press.webp' AS image_url, 'آماده‌سازی: نشسته با پشت صاف، دمبل‌ها را هم‌سطح شانه نگه دارید.
اجرا: دمبل‌ها را بالا بفشارید تا نزدیک هم شوند و با کنترل پایین بیاورید.
نکته: وزنه را بدون تکان بالا ببرید؛ مچ‌ها بالای آرنج باشند.
عضلات کمکی: سه‌سر بازو و ذوزنقه.' AS description
    UNION ALL SELECT 'Bent-Over Rear Delt Raise' AS name_en, 'نشر خم (دلتوئید خلفی)' AS name, 'شانه' AS muscle_group, '/exercise-guides/30-v1/bent-over-rear-delt-raise.webp' AS image_url, 'آماده‌سازی: با زانوی کمی خم، تنه را تقریباً موازی زمین کنید و دمبل‌ها را آویزان بگیرید.
اجرا: دست‌ها را به پهلو بالا ببرید تا هم‌سطح شانه شوند و برگردید.
نکته: وزنه سبک باشد و کمر صاف بماند.
عضلات کمکی: ذوزنقه و رومبوئید.' AS description
    UNION ALL SELECT 'Dumbbell Front Raise' AS name_en, 'نشر جلو با دمبل' AS name, 'شانه' AS muscle_group, '/exercise-guides/30-v1/front-raise.webp' AS image_url, 'آماده‌سازی: ایستاده با دمبل‌ها جلوی ران‌ها.
اجرا: یک یا دو دست را تا هم‌سطح شانه به جلو بالا ببرید و آرام پایین بیاورید.
نکته: بدن را تاب ندهید؛ در پرس‌ها این ناحیه بسیار درگیر می‌شود، پس حجم را متعادل نگه دارید.
عضلات کمکی: سینه (بالا) و ذوزنقه.' AS description
    UNION ALL SELECT 'Dumbbell Curl' AS name_en, 'جلو بازو دمبل' AS name, 'جلو بازو' AS muscle_group, '/exercise-guides/30-v1/bicep-curl.webp' AS image_url, 'آماده‌سازی: ایستاده یا نشسته با دمبل‌ها کنار بدن.
اجرا: دمبل‌ها را بالا بیاورید و در بالا مچ را کمی بچرخانید، سپس آرام پایین ببرید.
نکته: به‌صورت یک‌درمیان یا هم‌زمان انجام می‌شود؛ تاب‌دادن بدن ممنوع.
عضلات کمکی: براکیالیس و ساعد.' AS description
    UNION ALL SELECT 'Hammer Curl' AS name_en, 'جلو بازو چکشی' AS name, 'جلو بازو' AS muscle_group, '/exercise-guides/30-v1/hammer-curl.webp' AS image_url, 'آماده‌سازی: دمبل‌ها را با کف دست رو به هم (حالت چکشی) بگیرید.
اجرا: دمبل‌ها را بالا بیاورید و آرام پایین ببرید.
نکته: براکیالیس و ساعد را بیشتر درگیر می‌کند؛ آرنج‌ها ثابت بمانند.
عضلات کمکی: دوسر بازو و ساعد.' AS description
    UNION ALL SELECT 'Preacher Curl' AS name_en, 'جلو بازو لاری' AS name, 'جلو بازو' AS muscle_group, '/exercise-guides/30-v1/preacher-curl.webp' AS image_url, 'آماده‌سازی: روی نیمکت لاری بنشینید و بازوها را روی پد بگذارید.
اجرا: وزنه را بالا بیاورید و در پایین دست را کاملاً صاف نکنید.
نکته: اجازهٔ تقلب با بدن نمی‌دهد؛ پایین‌آوردن کامل با وزنهٔ سنگین فشار به تاندون می‌آورد.
عضلات کمکی: براکیالیس.' AS description
    UNION ALL SELECT 'Cable Curl' AS name_en, 'جلو بازو سیم‌کش' AS name, 'جلو بازو' AS muscle_group, '/exercise-guides/30-v1/cable-curl.webp' AS image_url, 'آماده‌سازی: روبه‌روی قرقرهٔ پایین بایستید و دستهٔ مستقیم یا EZ را بگیرید.
اجرا: دسته را بالا بیاورید و آرام برگردید.
نکته: کشش ثابت کابل در تمام دامنه؛ آرنج‌ها کنار بدن بماند.
عضلات کمکی: براکیالیس و ساعد.' AS description
    UNION ALL SELECT 'Triceps Pushdown' AS name_en, 'پشت بازو سیم‌کش میله صاف' AS name, 'پشت بازو' AS muscle_group, '/exercise-guides/30-v1/tricep-pushdown.webp' AS image_url, 'آماده‌سازی: روبه‌روی قرقرهٔ بالا بایستید، میلهٔ صاف را بگیرید و آرنج‌ها را به پهلو بچسبانید.
اجرا: میله را پایین فشار دهید تا دست‌ها صاف شوند و آرام برگردید.
نکته: فقط ساعد حرکت کند؛ شانه‌ها بالا نیایند.
عضلات کمکی: ندارد (ایزوله).' AS description
    UNION ALL SELECT 'Lying Triceps Extension (Skull Crusher)' AS name_en, 'پشت بازو هالتر خوابیده' AS name, 'پشت بازو' AS muscle_group, '/exercise-guides/30-v1/skull-crusher.webp' AS image_url, 'آماده‌سازی: روی نیمکت دراز بکشید و هالتر EZ را با دست‌های صاف بالای سینه نگه دارید.
اجرا: آرنج‌ها را خم کنید و هالتر را به سمت پیشانی پایین ببرید، سپس بالا بفشارید.
نکته: آرنج‌ها به هم نزدیک بماند؛ برای حفظ مفصل آرنج وزنه را متعادل انتخاب کنید.
عضلات کمکی: ندارد (ایزوله).' AS description
    UNION ALL SELECT 'Triceps Dip' AS name_en, 'دیپ روی موازی' AS name, 'پشت بازو' AS muscle_group, '/exercise-guides/30-v1/dip.webp' AS image_url, 'آماده‌سازی: روی میله‌های موازی بالا بروید و بدن را صاف نگه دارید.
اجرا: آرنج‌ها را خم کنید و پایین بروید تا بازو حدود ۹۰ درجه شود و بالا بیایید.
نکته: تنه عمودی بماند تا پشت بازو بیشتر درگیر شود؛ از عمق بیش از حد بپرهیزید.
عضلات کمکی: سینه و دلتوئید جلویی.' AS description
    UNION ALL SELECT 'Dumbbell Kickback' AS name_en, 'پشت بازو دمبل تک‌خم' AS name, 'پشت بازو' AS muscle_group, '/exercise-guides/30-v1/tricep-kickback.webp' AS image_url, 'آماده‌سازی: تنه را خم کنید و آرنج را کنار بدن، هم‌سطح تنه، نگه دارید.
اجرا: ساعد را عقب ببرید تا دست صاف شود و یک ثانیه منقبض کنید.
نکته: وزنه سبک و حرکت دقیق؛ فقط ساعد حرکت کند.
عضلات کمکی: ندارد (ایزوله).' AS description
    UNION ALL SELECT 'Overhead Triceps Extension' AS name_en, 'پشت بازو فرانسوی' AS name, 'پشت بازو' AS muscle_group, '/exercise-guides/30-v1/dumbbell-overhead-tricep-extension.webp' AS image_url, 'آماده‌سازی: نشسته یا ایستاده، یک دمبل را با دو دست بالای سر نگه دارید.
اجرا: آرنج‌ها را خم کنید تا دمبل پشت سر پایین برود و با باز کردن آرنج بالا بیاورید.
نکته: آرنج‌ها به سمت جلو و نزدیک سر بماند.
عضلات کمکی: ندارد (ایزوله).' AS description
    UNION ALL SELECT 'Hanging Leg Raise' AS name_en, 'بالا آوردن پا آویزان' AS name, 'شکم' AS muscle_group, '/exercise-guides/30-v1/hanging-leg-raise.webp' AS image_url, 'آماده‌سازی: از میله آویزان شوید و بدن را ثابت نگه دارید.
اجرا: پاها را تا سطح لگن یا بالاتر بالا بیاورید و آرام پایین ببرید.
نکته: از تاب‌دادن بدن پرهیز کنید؛ برای آسان‌تر شدن زانوها را خم کنید.
عضلات کمکی: فلکسور لگن و ساعد.' AS description
    UNION ALL SELECT 'Cable Crunch' AS name_en, 'کرانچ سیم‌کش' AS name, 'شکم' AS muscle_group, '/exercise-guides/30-v1/cable-crunch.webp' AS image_url, 'آماده‌سازی: جلوی قرقرهٔ بالا زانو بزنید و طناب را کنار سر بگیرید.
اجرا: تنه را به سمت پایین خم کنید و شکم را منقبض کنید، سپس برگردید.
نکته: حرکت از ستون فقرات باشد نه لگن؛ بار را تدریجی زیاد کنید.
عضلات کمکی: ندارد (ایزوله).' AS description
    UNION ALL SELECT 'Russian Twist' AS name_en, 'پیچ روسی' AS name, 'شکم' AS muscle_group, '/exercise-guides/30-v1/russian-twist.webp' AS image_url, 'آماده‌سازی: بنشینید، زانوها خم و تنه کمی به عقب مایل.
اجرا: تنه را به راست و چپ بچرخانید و در صورت نیاز وزنه در دست بگیرید.
نکته: کمر صاف بماند و حرکت از تنه باشد نه فقط دست‌ها.
عضلات کمکی: عضلات مایل.' AS description
    UNION ALL SELECT 'Running' AS name_en, 'دویدن' AS name, 'کاردیو' AS muscle_group, '/exercise-guides/30-v1/running.webp' AS image_url, 'آماده‌سازی: با کفش مناسب و گرم‌کردن کوتاه شروع کنید.
اجرا: با سرعت راحت و قابل صحبت‌کردن شروع کنید و مدت و سرعت را کم‌کم زیاد کنید.
نکته: قامت صاف، فرود نرم روی میانهٔ پا؛ سرعت را بر اساس هدف (استقامت یا سوخت چربی) تنظیم کنید.
عضلات کمکی: چهارسر ران، همسترینگ، ساق و باسن.' AS description
    UNION ALL SELECT 'Jump Rope' AS name_en, 'طناب زدن' AS name, 'کاردیو' AS muscle_group, '/exercise-guides/30-v1/jump-rope.webp' AS image_url, 'آماده‌سازی: طناب هم‌اندازهٔ قد (وسط طناب زیر پا، دسته‌ها تا زیر بغل).
اجرا: با پرش‌های کوتاه از مچ طناب را بچرخانید.
نکته: ارتفاع پرش کم باشد و فرود روی پنجه و نرم؛ برای شروع در دسته‌های ۳۰ ثانیه‌ای انجام دهید.
عضلات کمکی: ساق، شانه و ساعد.' AS description
    UNION ALL SELECT 'Elliptical Trainer' AS name_en, 'الپتیکال' AS name, 'کاردیو' AS muscle_group, '/exercise-guides/30-v1/elliptical.webp' AS image_url, 'آماده‌سازی: روی پدال‌ها بایستید و دسته‌ها را بگیرید.
اجرا: با حرکت روان پاها و دست‌ها پیش بروید و مقاومت را تنظیم کنید.
نکته: قامت صاف و بدون تکیه بر دسته‌ها؛ تمرین کم‌فشار برای مفاصل است.
عضلات کمکی: چهارسر ران، باسن، همسترینگ و بازوها.' AS description
    UNION ALL SELECT 'Machine Chest Press' AS name_en, 'پرس سینه با دستگاه' AS name, 'سینه' AS muscle_group, '/exercise-guides/30-v1/machine-chest-press.webp' AS image_url, 'آماده‌سازی: صندلی را طوری تنظیم کنید که دسته‌ها هم‌ارتفاع میانهٔ سینه باشند؛ کتف‌ها را عقب و پایین بدهید.
اجرا: دسته‌ها را به جلو برانید تا آرنج‌ها تقریباً صاف شوند، سپس آرام برگردید.
نکته: برای مبتدی‌ها و تمرین تا مرز ناتوانی بدون همیار مناسب است؛ شانه‌ها را بالا نیاورید.
عضلات کمکی: سه‌سر بازو و دلتوئید جلویی.' AS description
    UNION ALL SELECT 'Front Squat' AS name_en, 'اسکات جلو با هالتر' AS name, 'پا' AS muscle_group, '/exercise-guides/30-v1/front-squat.webp' AS image_url, 'آماده‌سازی: هالتر را روی دلتوئید جلویی و ترقوه بگذارید، آرنج‌ها بالا و سینه صاف.
اجرا: تا موازی یا کمی پایین‌تر از موازی بنشینید و با فشار روی پاشنه بایستید.
نکته: فشار بیشتری روی چهارسر ران می‌آورد و کمر را کمتر درگیر می‌کند؛ اگر مچ‌ها انعطاف ندارند از کفش با پاشنهٔ کوتاه کمک بگیرید.
عضلات کمکی: باسن، شکم و کمر.' AS description
    UNION ALL SELECT 'Glute Bridge' AS name_en, 'گلوت بریج' AS name, 'پا' AS muscle_group, '/exercise-guides/30-v1/glute-bridge.webp' AS image_url, 'آماده‌سازی: به پشت بخوابید، زانوها خم و کف پاها روی زمین، دست‌ها کنار بدن.
اجرا: با فشار پاشنه‌ها لگن را بالا ببرید تا شانه تا زانو یک خط شود، باسن را فشار دهید و آرام پایین بیایید.
نکته: کمر را بیش از حد قوس ندهید؛ می‌توانید دیسک وزنه روی لگن بگذارید.
عضلات کمکی: همسترینگ و شکم.' AS description
    UNION ALL SELECT 'Incline Dumbbell Curl' AS name_en, 'جلو بازو دمبل روی نیمکت شیب‌دار' AS name, 'جلو بازو' AS muscle_group, '/exercise-guides/30-v1/incline-dumbbell-curl.webp' AS image_url, 'آماده‌سازی: روی نیمکت شیب‌دار ۶۰ درجه بنشینید و دست‌ها را پشت بدن آویزان کنید.
اجرا: دمبل‌ها را بدون حرکت‌دادن آرنج بالا بیاورید و با کنترل پایین بروید.
نکته: وضعیت کشیده بازو سر بلند دوسر را بیشتر درگیر می‌کند؛ وزنه را سبک نگه دارید.
عضلات کمکی: براکیالیس و ساعد.' AS description
    UNION ALL SELECT 'T-Bar Row' AS name_en, 'پارویی تی‌بار' AS name, 'پشت' AS muscle_group, '/exercise-guides/30-v1/t-bar-row.webp' AS image_url, 'آماده‌سازی: روی پد یا با زانوی خم و کمر صاف روی دستگاه T-Bar بایستید و دسته را بگیرید.
اجرا: آرنج‌ها را به سمت عقب بکشید تا وزنه نزدیک پایین سینه برسد و آرام رها کنید.
نکته: کمر را گرد نکنید و با تکان‌دادن بدن وزنه را بالا نبرید.
عضلات کمکی: دوسر بازو، دلتوئید پشتی و ذوزنقه.' AS description
) guides
WHERE NOT EXISTS (
    SELECT 1 FROM exercises e WHERE e.created_by IS NULL AND e.name_en = guides.name_en
);

INSERT INTO app_settings (setting_key, value)
VALUES ('migration.exercise-guides-next-30', '{"applied":true}')
ON DUPLICATE KEY UPDATE setting_key = VALUES(setting_key);
