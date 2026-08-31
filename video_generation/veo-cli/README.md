# 🎬 veo-cli — اسکریپت مستقل تولید ویدیو با Veo 3.1

منطق تولید ویدیو از پروژه‌ی [`veo4-video-generator`](../veo4-video-generator) جدا شده تا بدون Next.js و دیتابیس و لاگین، مستقیم از خط فرمان (یا از داخل کد پایتون خودت) ویدیو بسازی.

> **بدون هیچ وابستگی‌ای!** فقط پایتون ۳.۸ به بالا لازم داری — نه pip، نه نصب پکیج.

---

## 🚀 شروع سریع (بدون کلید — حالت دمو)

```bash
python3 veo.py text2video --prompt "کافه‌ای دنج در باران" --mock
```

بدون کلید API، اسکریپت **به‌صورت خودکار وارد حالت دمو میشود**: کل مسیر «ثبت درخواست → polling → دانلود» شبیه‌سازی میشه و یک ویدیوی نمونه دانلود میشه تا جریان کار رو ببینی.

```bash
python3 veo.py text2video --prompt "test"          # خودکار دمو میشود
python3 veo.py text2video --prompt "test" --mock   # اجبار به دمو حتی با کلید
```

## 🎭 حالت دمو چه‌کار میکند؟

- **بدون عکس** (`text2video`): یک کلیپ نمونه‌ی آماده برمی‌گرداند.
- **با عکس** (`image2video` / `reference2video`): عکس(های) خودت را با ffmpeg به یک **ویدیوی سینمایی واقعی** تبدیل میکند — حرکت Ken Burns (زوم/پن)، و برای ۲–۳ عکس یک اسلایدشو با crossfade. خروجی در `output/` ذخیره میشود.

> اگر ffmpeg روی سیستم نصب نباشد، دمو به کلیپ نمونه برمی‌گردد (هیچ‌وقت خطا نمی‌دهد).

## 🔑 حالت واقعی (با کلید MuAPI)

کلید MuAPI خودت (همون `VEO31_API_KEY` که اپ اصلی استفاده میکنه) رو در محیط یا فایل `.env` بذار:

```bash
cp .env.example .env
# و بعد VEO31_API_KEY را در .env قرار بده
```

```bash
python3 veo.py text2video --prompt "A cinematic drone shot of Amsterdam canals at sunset" \
    --model fast --aspect 16:9 --resolution 1080p --duration 8 --out my_video.mp4
```

---

## 📖 دستورات

| دستور | کار |
|---|---|
| `text2video` | متن → ویدیو |
| `image2video` | تصویر شروع (+ تصویر پایان اختیاری) → ویدیو |
| `reference2video` | حداکثر ۳ تصویر مرجع → ویدیو |
| `status` | استعلام وضعیت یک `request_id` |
| `upload` | آپلود فایل محلی به MuAPI و گرفتن URL |
| `models` | نمایش مدل‌ها، endpoint ها و هزینه‌ی credit |

### مثال‌ها

```bash
# متن به ویدیو (مدل quality، عمودی 9:16)
python3 veo.py text2video -p "neon Tokyo alley in the rain, cinematic" \
    --model quality --aspect 9:16 --resolution 4k

# تصویر به ویدیو — فایل محلی خودکار آپلود میشود
python3 veo.py image2video -p "slow zoom, birds flying" \
    --image start.jpg --last-image end.jpg

# تصویر مرجع (حداکثر ۳ عکس)
python3 veo.py reference2video -p "transition between seasons" \
    --images autumn.jpg winter.jpg spring.jpg

# ثبت و خروج فوری (بعداً با status چک کن)
python3 veo.py text2video -p "test" --no-wait
python3 veo.py status --request-id <REQUEST_ID> --json

# فقط آپلود
python3 veo.py upload --file photo.jpg
```

### پارامترهای مهم

| پارامتر | مقادیر | پیش‌فرض |
|---|---|---|
| `--model` | `lite` (ارزان) / `fast` / `quality` | `lite` |
| `--aspect` | `16:9` / `9:16` | `16:9` |
| `--resolution` | `720p` / `1080p` / `4k` | `720p` |
| `--duration` | ۴ / ۶ / ۸ / ۱۰ ثانیه | ۸ |
| `--timeout` | حداکثر انتظار به ثانیه | ۹۰۰ |
| `--out` | مسیر خروجی mp4 | `veo_output.mp4` |
| `--mock` | اجبار به حالت دمو | — |

### 💰 هزینه (credit) — دقیقاً مثل اپ اصلی

| مدل | 720p | 1080p | 4K |
|---|---|---|---|
| lite | 60 | 80 | 300 |
| fast | 120 | 160 | 360 |
| quality | 500 | 650 | 750 |
| reference | 120 | 160 | 360 |

---

## 🐍 استفاده از داخل کد پایتون

```python
from veo import real_generate, real_poll, wait_for_result, download_file  # یا نسخه‌ی demo

# مثال کامل درHELP هر تابع؛ جریان کلی:
#   request_id = real_generate(args, "text2video", api_key)
#   result     = real_poll(request_id, api_key)   # {"status": ..., "outputs": [...]}
```

## 📡 قرارداد API (همان که اپ اصلی استفاده میکند)

- **ثبت:** `POST https://api.muapi.ai/api/v1/veo3.1-{variant}-{mode}` با هدر `x-api-key`
  → `{"request_id": "...", "status": "processing"}`
- **polling:** `GET https://api.muapi.ai/api/v1/predictions/{request_id}/result`
  → `{"status": "completed", "outputs": ["https://cdn.muapi.ai/.../out.mp4"]}`
- **آپلود:** `POST https://api.muapi.ai/api/v1/upload_file` (multipart فیلد `file`)

مدل‌ها: `veo3.1-lite-*` / `veo3.1-fast-*` / `veo3.1-*` برای text و image؛ و `veo3.1-reference-to-video`.

## 📁 فایل‌ها

```
veo-cli/
├── veo.py            # اسکریپت اصلی (فقط stdlib)
├── .env.example      # نمونه تنظیمات
├── requirements.txt  # — هیچی! (فقط پایتون 3.8+)
└── assets/           # ویدیوهای نمونه‌ی حالت دمو
    ├── sample_16x9.mp4
    └── sample_9x16.mp4
```

فایل `.veo_jobs.json` (وضعیت job های دمو) و خروجی‌های mp4 به‌صورت خودکار ignore میشوند.
