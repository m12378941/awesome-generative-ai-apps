#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
veo.py — Standalone CLI for Veo 3.1 video generation via MuAPI.

Logic extracted from the `veo4-video-generator` app (same API contract),
decoupled from Next.js / database / auth so you can generate videos
directly from the command line or import it from your own Python code.

Modes
  text2video       prompt -> video            (models: lite / fast / quality)
  image2video      start image (+ optional end image) -> video
  reference2video  up to 3 reference images   -> video
  status           poll an existing request_id
  upload           upload a local file to MuAPI and get a hosted URL
  models           show models, endpoints and credit costs

Two ways to run:
  REAL mode  — set VEO31_API_KEY (your MuAPI key) in the environment or a
               `.env` file next to this script. Jobs are submitted to
               api.muapi.ai and polled until the MP4 is ready.
  DEMO mode  — no key needed. The full submit -> poll -> download pipeline
               is simulated locally and returns a bundled sample clip, so
               you can test the workflow before spending credits.
               Force it with --mock even when a key is present.

Zero third-party dependencies: Python 3.8+ standard library only.

Repository: awesome-generative-ai-apps (video_generation/veo-cli)
Upstream app: video_generation/veo4-video-generator
"""

import argparse
import json
import mimetypes
import os
import random
import secrets
import shutil
import sys
import time
import uuid
from pathlib import Path
from urllib import error as urlerror
from urllib import parse as urlparse
from urllib import request as urlrequest

# --------------------------------------------------------------------------
# Configuration (mirrors the app's src/lib/config.js)
# --------------------------------------------------------------------------

BASE_URL = "https://api.muapi.ai/api/v1"
POLL_URL = BASE_URL + "/predictions/{request_id}/result"
UPLOAD_URL = BASE_URL + "/upload_file"

ENDPOINTS = {
    "text2video": {
        "lite":    BASE_URL + "/veo3.1-lite-text-to-video",
        "fast":    BASE_URL + "/veo3.1-fast-text-to-video",
        "quality": BASE_URL + "/veo3.1-text-to-video",
    },
    "image2video": {
        "lite":    BASE_URL + "/veo3.1-lite-image-to-video",
        "fast":    BASE_URL + "/veo3.1-fast-image-to-video",
        "quality": BASE_URL + "/veo3.1-image-to-video",
    },
    "reference2video": {
        "any":     BASE_URL + "/veo3.1-reference-to-video",
    },
}

# Credit costs exactly as priced inside the app
CREDIT_COSTS = {
    "lite":    {"720p": 60,  "1080p": 80,  "4k": 300},
    "fast":    {"720p": 120, "1080p": 160, "4k": 360},
    "quality": {"720p": 500, "1080p": 650, "4k": 750},
}

MODELS = ("lite", "fast", "quality")
ASPECTS = ("16:9", "9:16")
RESOLUTIONS = ("720p", "1080p", "4k")
DURATIONS = (4, 6, 8, 10)

SCRIPT_DIR = Path(__file__).resolve().parent
ENV_FILE = SCRIPT_DIR / ".env"
JOBS_FILE = SCRIPT_DIR / ".veo_jobs.json"
ASSETS = SCRIPT_DIR / "assets"

# --------------------------------------------------------------------------
# Tiny helpers
# --------------------------------------------------------------------------

USE_COLOR = sys.stdout.isatty() and os.environ.get("NO_COLOR") is None


def _c(text, code):
    if not USE_COLOR:
        return text
    return "\033[%sm%s\033[0m" % (code, text)


def info(msg):    print(_c(msg, "36"))
def ok(msg):      print(_c(msg, "32"))
def warn(msg):    print(_c("⚠ " + msg, "33"))
def fail(msg):    print(_c("✗ " + msg, "31"), file=sys.stderr)


def load_env_file():
    """Minimal .env loader (KEY=VALUE lines, # comments, optional quotes)."""
    if not ENV_FILE.exists():
        return
    for line in ENV_FILE.read_text(encoding="utf-8").splitlines():
        line = line.strip()
        if not line or line.startswith("#") or "=" not in line:
            continue
        key, _, value = line.partition("=")
        key, value = key.strip(), value.strip().strip('"').strip("'")
        if key and key not in os.environ:
            os.environ[key] = value


def get_api_key():
    return os.environ.get("VEO31_API_KEY", "").strip() or None


def http_json(method, url, payload=None, api_key=None, headers=None):
    """JSON request returning (status_code, parsed_body_or_text)."""
    data = json.dumps(payload).encode("utf-8") if payload is not None else None
    hdrs = {"Content-Type": "application/json", "Accept": "application/json"}
    if api_key:
        hdrs["x-api-key"] = api_key
    if headers:
        hdrs.update(headers)
    req = urlrequest.Request(url, data=data, headers=hdrs, method=method)
    try:
        with urlrequest.urlopen(req, timeout=60) as resp:
            body = resp.read().decode("utf-8", "replace")
            status = resp.getcode()
    except urlerror.HTTPError as e:
        body = e.read().decode("utf-8", "replace")
        status = e.code
    except urlerror.URLError as e:
        raise RuntimeError("Network error reaching %s: %s" % (url, e.reason))
    try:
        parsed = json.loads(body)
    except ValueError:
        parsed = body
    return status, parsed


def download_file(url, dest):
    dest = Path(dest)
    dest.parent.mkdir(parents=True, exist_ok=True)
    req = urlrequest.Request(url, headers={"User-Agent": "veo-cli/1.0"})
    with urlrequest.urlopen(req, timeout=300) as resp, open(dest, "wb") as fh:
        shutil.copyfileobj(resp, fh, length=1 << 16)
    return dest


def multipart_upload(filepath, api_key):
    """Upload a local file to MuAPI (multipart/form-data) and return the hosted URL."""
    path = Path(filepath)
    if not path.is_file():
        raise RuntimeError("File not found: %s" % path)
    mime = mimetypes.guess_type(path.name)[0] or "application/octet-stream"
    boundary = "----veo-cli-" + uuid.uuid4().hex
    body = []
    body.append("--%s\r\n" % boundary)
    body.append('Content-Disposition: form-data; name="file"; filename="%s"\r\n' % path.name)
    body.append("Content-Type: %s\r\n\r\n" % mime)
    payload = ("".join(body)).encode("utf-8") + path.read_bytes() + \
        ("\r\n--%s--\r\n" % boundary).encode("utf-8")

    req = urlrequest.Request(
        UPLOAD_URL, data=payload, method="POST",
        headers={
            "x-api-key": api_key,
            "Content-Type": "multipart/form-data; boundary=%s" % boundary,
        },
    )
    try:
        with urlrequest.urlopen(req, timeout=300) as resp:
            data = json.loads(resp.read().decode("utf-8", "replace"))
    except urlerror.HTTPError as e:
        raise RuntimeError("Upload failed: %s %s" % (e.code, e.read().decode("utf-8", "replace")))
    url = data.get("url") or data.get("file_url") or data.get("secure_url")
    if not url and isinstance(data.get("outputs"), list) and data["outputs"]:
        url = data["outputs"][0]
    if not url:
        raise RuntimeError("Upload returned no URL: %s" % data)
    return url


# --------------------------------------------------------------------------
# Job store (lets `status` find demo jobs; harmless in real mode)
# --------------------------------------------------------------------------

def jobs_load():
    if JOBS_FILE.exists():
        try:
            return json.loads(JOBS_FILE.read_text(encoding="utf-8"))
        except ValueError:
            return {}
    return {}


def jobs_save(jobs):
    JOBS_FILE.write_text(json.dumps(jobs, indent=2), encoding="utf-8")


def jobs_upsert(request_id, record):
    jobs = jobs_load()
    jobs[request_id] = record
    jobs_save(jobs)


# --------------------------------------------------------------------------
# Real MuAPI calls
# --------------------------------------------------------------------------

def build_payload(args, mode):
    payload = {"prompt": args.prompt or "", "duration": int(args.duration)}
    if mode in ("text2video", "image2video"):
        payload["aspect_ratio"] = args.aspect
    if mode != "reference2video":
        payload["resolution"] = args.resolution
    if mode == "image2video":
        if not args.image:
            raise RuntimeError("--image is required for image2video")
        payload["image_url"] = args.image
        if args.last_image:
            payload["last_image"] = args.last_image
    if mode == "reference2video":
        images = args.images or []
        if not images:
            raise RuntimeError("at least one --images path/URL is required (max 3)")
        payload["images_list"] = images[:3]
    return payload


def resolve_image(value, api_key, mock):
    """Local path -> upload to MuAPI; URL -> pass through. In demo, pass through."""
    if not value:
        return value
    if value.startswith("http://") or value.startswith("https://"):
        return value
    if mock:
        p = Path(value)
        if p.is_file():
            info("  [demo] skipping upload of local file: %s" % p.name)
            return "https://cdn.muapi.ai/demo/%s" % p.name
        raise RuntimeError("File not found: %s" % value)
    info("  uploading %s ..." % Path(value).name)
    return multipart_upload(value, api_key)


def real_generate(args, mode, api_key):
    payload = build_payload(args, mode)

    # Resolve local images first (uploads need to happen before submit)
    if mode == "image2video":
        payload["image_url"] = resolve_image(args.image, api_key, mock=False)
        if args.last_image:
            payload["last_image"] = resolve_image(args.last_image, api_key, mock=False)
    elif mode == "reference2video":
        payload["images_list"] = [resolve_image(p, api_key, mock=False)
                                  for p in (args.images or [])][:3]

    endpoint = ENDPOINTS[mode][args.model if mode != "reference2video" else "any"]
    info("POST %s" % endpoint)
    status, body = http_json("POST", endpoint, payload=payload, api_key=api_key)
    if status >= 400 or not isinstance(body, dict) or not body.get("request_id"):
        raise RuntimeError("Submission failed (HTTP %s): %s" % (status, body))
    request_id = body["request_id"]
    ok("submitted -> request_id: %s" % request_id)
    jobs_upsert(request_id, {
        "mode": "real", "command": mode, "created_at": time.time(),
        "status": "processing", "prompt": args.prompt or "",
    })
    return request_id


def real_poll(request_id, api_key):
    status, body = http_json("GET", POLL_URL.format(request_id=request_id), api_key=api_key)
    if status >= 400:
        return {"status": "processing"}
    if not isinstance(body, dict):
        return {"status": "processing"}
    st = body.get("status", "processing")
    outputs = body.get("outputs") or []
    if not outputs and body.get("video_url"):
        outputs = [body["video_url"]]
    if st in ("completed", "success") and outputs:
        return {"status": "completed", "outputs": outputs}
    if st in ("failed", "error") or body.get("error"):
        return {"status": "failed", "error": body.get("error") or st}
    return {"status": "processing"}


# --------------------------------------------------------------------------
# Demo mode (no API key needed)
# --------------------------------------------------------------------------

DEMO_LATENCY = (4.0, 9.0)  # seconds until a demo job "completes"
DEMO_CACHE = SCRIPT_DIR / ".veo_demo_cache"


def find_ffmpeg():
    """Locate an ffmpeg binary: PATH first, then the imageio-ffmpeg wheel."""
    p = shutil.which("ffmpeg")
    if p:
        return p
    try:
        import imageio_ffmpeg
        return imageio_ffmpeg.get_ffmpeg_exe()
    except Exception:
        return None


def _demo_zoompan(motion, frames, w, h, fps=24):
    """One of three Ken Burns motion presets, as a zoompan filter string."""
    if motion == 1:  # pan left -> right
        z = 1.20
        return ("zoompan=z='%.2f':x='(iw-iw/zoom)*on/%d':y='ih/2-(ih/zoom/2)'"
                ":d=%d:s=%dx%d:fps=%d" % (z, frames, frames, w, h, fps))
    if motion == 2:  # pan top -> bottom
        z = 1.20
        return ("zoompan=z='%.2f':x='iw/2-(iw/zoom/2)':y='(ih-ih/zoom)*on/%d'"
                ":d=%d:s=%dx%d:fps=%d" % (z, frames, frames, w, h, fps))
    # slow center zoom-in (default)
    return ("zoompan=z='min(zoom+0.0008,1.30)':x='iw/2-(iw/zoom/2)'"
            ":y='ih/2-(ih/zoom/2)':d=%d:s=%dx%d:fps=%d" % (frames, w, h, fps))


def _run_ffmpeg(ff, args_list):
    import subprocess
    cmd = [ff, "-y", "-hide_banner", "-loglevel", "error"] + args_list
    proc = subprocess.run(cmd, stdout=subprocess.PIPE, stderr=subprocess.PIPE)
    if proc.returncode != 0:
        raise RuntimeError("ffmpeg failed: %s" % proc.stderr.decode("utf-8", "replace")[:400])


def render_demo_video(image_paths, duration, aspect, request_id):
    """
    Animate 1-3 still images into a cinematic mp4 (Ken Burns effect,
    crossfade slideshow for multiple images). Returns the output path,
    or None if ffmpeg is unavailable or rendering fails.
    """
    ff = find_ffmpeg()
    if not ff or not image_paths:
        return None
    w, h = (720, 1280) if aspect == "9:16" else (1280, 720)
    fps = 24
    n = len(image_paths)
    xfade = 0.5 if n > 1 else 0.0
    seg_dur = (duration + xfade * (n - 1)) / n
    frames = max(int(seg_dur * fps), 2)

    DEMO_CACHE.mkdir(parents=True, exist_ok=True)
    try:
        segments = []
        for i, img in enumerate(image_paths[:3]):
            motion = sum(ord(c) for c in (request_id + str(i))) % 3
            seg = DEMO_CACHE / ("%s_seg%d.mp4" % (request_id, i))
            # Fade from black only on the first segment and to black only on
            # the last, so mid-slideshow crossfades don't flash black.
            fades = []
            if i == 0:
                fades.append("fade=t=in:st=0:d=0.4")
            if i == n - 1:
                fades.append("fade=t=out:st=%.2f:d=0.4" % max(seg_dur - 0.5, 0))
            vf = (
                "scale=%d:%d:force_original_aspect_ratio=increase,crop=%d:%d,"
                "scale=%d:%d,%s,format=yuv420p%s"
                % (w, h, w, h, w * 2, h * 2, _demo_zoompan(motion, frames, w, h, fps),
                   ("," + ",".join(fades)) if fades else "")
            )
            _run_ffmpeg(ff, ["-i", str(img), "-filter_complex", "[0:v]" + vf + "[v]",
                             "-map", "[v]", "-r", str(fps), "-t", "%.2f" % seg_dur,
                             "-c:v", "libx264", "-preset", "veryfast", "-crf", "26",
                             str(seg)])
            segments.append(seg)

        out = DEMO_CACHE / ("%s.mp4" % request_id)
        if n == 1:
            shutil.copyfile(segments[0], out)
        else:
            inputs = []
            for s in segments:
                inputs += ["-i", str(s)]
            chain = []
            prev = "[0:v]"
            offset = 0.0
            for k in range(1, n):
                offset += seg_dur - xfade
                label = "[v%d]" % k if k < n - 1 else "[v]"
                chain.append("%s[%d:v]xfade=transition=fade:duration=%.2f:offset=%.2f%s"
                             % (prev, k, xfade, offset, label))
                prev = label
            _run_ffmpeg(ff, inputs + ["-filter_complex", ";".join(chain),
                                      "-map", "[v]", "-r", str(fps),
                                      "-c:v", "libx264", "-preset", "veryfast",
                                      "-crf", "26", "-movflags", "+faststart",
                                      str(out)])
        return out
    except Exception as e:
        warn("demo rendering from your image failed (%s) — using bundled sample" % e)
        return None


def demo_generate(args, mode):
    request_id = "demo-" + secrets.token_hex(6)
    delay = random.uniform(*DEMO_LATENCY)
    aspect = args.aspect if args.aspect in ASPECTS else "16:9"

    # Collect local images so the demo can animate THEM (not a generic sample)
    sources = []
    if mode == "image2video" and args.image and not args.image.startswith("http") \
            and Path(args.image).is_file():
        sources = [str(Path(args.image).resolve())]
    elif mode == "reference2video":
        sources = [str(Path(p).resolve()) for p in (args.images or [])
                   if not p.startswith("http") and Path(p).is_file()][:3]

    jobs_upsert(request_id, {
        "mode": "demo", "command": mode, "created_at": time.time(),
        "ready_after": time.time() + delay, "status": "processing",
        "prompt": args.prompt or "", "aspect": aspect,
        "duration": int(args.duration), "sources": sources,
    })
    ok("submitted (demo) -> request_id: %s" % request_id)
    return request_id


def demo_poll(request_id):
    jobs = jobs_load()
    job = jobs.get(request_id)
    if not job or job.get("mode") != "demo":
        return {"status": "failed", "error": "unknown demo request_id: %s" % request_id}
    if job["status"] == "completed":
        return {"status": "completed", "outputs": job["outputs"]}
    if job["status"] == "failed":
        return {"status": "failed", "error": job.get("error", "demo failure")}
    if time.time() >= job.get("ready_after", 0):
        out = None
        if job.get("sources"):
            info("  [demo] animating your image with ffmpeg (Ken Burns)...")
            out = render_demo_video(job["sources"], job.get("duration", 8),
                                    job.get("aspect", "16:9"), request_id)
        if out is None:
            clip = "sample_9x16.mp4" if job.get("aspect") == "9:16" else "sample_16x9.mp4"
            out = ASSETS / clip
        job.update({"status": "completed", "outputs": [str(out)]})
        jobs[request_id] = job
        jobs_save(jobs)
        return {"status": "completed", "outputs": [str(out)]}
    return {"status": "processing"}


# --------------------------------------------------------------------------
# Shared command flow
# --------------------------------------------------------------------------

def wait_for_result(request_id, poll_fn, timeout, interval, out_path, demo):
    started = time.time()
    spinner = "|/-\\"
    i = 0
    while True:
        result = poll_fn(request_id)
        if result["status"] == "completed":
            print()
            url = result["outputs"][0]
            ok("completed ✓")
            info("video: %s" % url)
            dest = Path(out_path)
            if dest.suffix.lower() != ".mp4":
                dest = dest.with_suffix(".mp4")
            dest.parent.mkdir(parents=True, exist_ok=True)
            if demo or url.startswith("/"):
                shutil.copyfile(url, dest)
            else:
                info("downloading -> %s" % dest)
                download_file(url, dest)
            ok("saved to %s (%.1f KB)" % (dest, dest.stat().st_size / 1024))
            return 0
        if result["status"] == "failed":
            print()
            fail("generation failed: %s" % result.get("error", "unknown error"))
            return 1
        if time.time() - started > timeout:
            print()
            fail("timed out after %ss — job may still finish." % timeout)
            info("check later with: python3 %s status --request-id %s"
                 % (Path(sys.argv[0]).name, request_id))
            return 2
        sys.stdout.write("\r  %s %s (elapsed %ds) "
                         % (spinner[i % len(spinner)],
                            "processing [demo]" if demo else "processing",
                            int(time.time() - started)))
        sys.stdout.flush()
        i += 1
        time.sleep(interval)


def cmd_generate(args, mode):
    load_env_file()
    api_key = args.api_key or get_api_key()
    demo = args.mock or not api_key

    if demo:
        if args.mock and not api_key:
            pass  # explicit demo, no key anyway
        elif args.mock:
            warn("DEMO mode forced with --mock (API key present but ignored)")
        else:
            warn("VEO31_API_KEY not set — running in DEMO mode (simulated result).")
            info("   For real generation, put your MuAPI key in .env or the environment.")
    if not args.prompt and mode == "text2video":
        fail("--prompt is required for text2video")
        return 2

    # Validate like the app does
    if args.duration not in DURATIONS:
        warn("duration %s is unusual (expected %s) — sending anyway" % (args.duration, DURATIONS))
    if args.resolution not in RESOLUTIONS:
        fail("--resolution must be one of %s" % (RESOLUTIONS,))
        return 2
    if mode in ("text2video", "image2video"):
        if args.aspect not in ASPECTS:
            fail("--aspect must be one of %s" % (ASPECTS,))
            return 2
        if args.model not in MODELS:
            fail("--model must be one of %s" % (MODELS,))
            return 2
    if mode == "reference2video" and args.images and len(args.images) > 3:
        fail("reference2video accepts at most 3 images")
        return 2

    cost = CREDIT_COSTS.get(args.model, {}).get(args.resolution, "?") \
        if mode != "reference2video" else {"720p": 120, "1080p": 160, "4k": 360}.get(args.resolution, "?")
    info("mode=%s model=%s aspect=%s resolution=%s duration=%ss  (~%s credits)"
         % (mode, args.model if mode != "reference2video" else "reference",
            args.aspect, args.resolution, args.duration, cost))

    if demo:
        request_id = demo_generate(args, mode)
        poll_fn = demo_poll
    else:
        try:
            request_id = real_generate(args, mode, api_key)
        except RuntimeError as e:
            fail(str(e))
            return 1
        poll_fn = lambda rid: real_poll(rid, api_key)

    if args.no_wait:
        info("poll anytime: python3 %s status --request-id %s"
             % (Path(sys.argv[0]).name, request_id))
        return 0

    poll_fn(request_id)  # warm once so demo jobs show as processing
    time.sleep(1.0)
    return wait_for_result(request_id, poll_fn, args.timeout, args.poll_interval,
                           args.out, demo=demo)


def cmd_status(args):
    load_env_file()
    api_key = args.api_key or get_api_key()
    request_id = args.request_id
    if request_id.startswith("demo-"):
        result = demo_poll(request_id)
        demo = True
    else:
        if not api_key:
            fail("VEO31_API_KEY is required to check real request ids "
                 "(demo ids start with 'demo-').")
            return 1
        result = real_poll(request_id, api_key)
        demo = False

    if args.json:
        print(json.dumps(result, indent=2))
    else:
        info("request_id: %s %s" % (request_id, "[demo]" if demo else ""))
        if result["status"] == "completed":
            ok("status: completed")
            for u in result.get("outputs", []):
                ok("  output: %s" % u)
        elif result["status"] == "failed":
            fail("status: failed (%s)" % result.get("error"))
        else:
            info("status: processing…")
    return 0 if result["status"] != "failed" else 1


def cmd_upload(args):
    load_env_file()
    api_key = args.api_key or get_api_key()
    if args.file.startswith("http"):
        fail("pass a local file path (URLs can be used directly as image_url)")
        return 2
    if args.mock or not api_key:
        p = Path(args.file)
        if not p.is_file():
            fail("file not found: %s" % p)
            return 1
        warn("[demo] upload simulated")
        url = "https://cdn.muapi.ai/demo/%s" % p.name
    else:
        url = multipart_upload(args.file, api_key)
    ok(url)
    return 0


def cmd_models(_args):
    rows = []
    for mode, models in ENDPOINTS.items():
        for model, endpoint in models.items():
            costs = CREDIT_COSTS.get(model, {"720p": 120, "1080p": 160, "4k": 360})
            rows.append((mode, model, endpoint.replace(BASE_URL + "/", ""), costs))
    print(_c("Veo 3.1 models on MuAPI (api.muapi.ai)", "1"))
    print()
    for mode, model, ep, costs in rows:
        label = model if model != "any" else "reference"
        print("  %s · %s" % (_c(mode, "1"), label))
        print("    endpoint: %s" % ep)
        print("    credits : 720p=%s  1080p=%s  4k=%s" % (costs["720p"], costs["1080p"], costs["4k"]))
        print()
    info("Run e.g.:  python3 veo.py text2video --prompt \"...\" --model fast --aspect 16:9")


# --------------------------------------------------------------------------
# CLI
# --------------------------------------------------------------------------

def add_common(p, need_model=True, need_aspect=True):
    p.add_argument("--prompt", default="", help="video description / prompt")
    p.add_argument("--api-key", default=None, help="MuAPI key (defaults to VEO31_API_KEY env or .env)")
    p.add_argument("--mock", action="store_true",
                   help="force DEMO mode (simulated result, no credits used)")
    p.add_argument("--no-wait", action="store_true",
                   help="submit and return immediately (poll with the status command)")
    p.add_argument("--timeout", type=int, default=900, help="max seconds to wait (default 900)")
    p.add_argument("--poll-interval", type=float, default=4.0, help="seconds between polls (default 4)")
    p.add_argument("--out", default="veo_output.mp4", help="output .mp4 path (default ./veo_output.mp4)")
    if need_model:
        p.add_argument("--model", default="lite", choices=MODELS,
                       help="lite (cheap) / fast / quality (default: lite)")
    if need_aspect:
        p.add_argument("--aspect", default="16:9", choices=ASPECTS,
                       help="aspect ratio (default 16:9)")
    p.add_argument("--resolution", default="720p", choices=RESOLUTIONS,
                   help="resolution (default 720p)")
    p.add_argument("--duration", type=int, default=8, help="duration seconds (default 8)")


def build_parser():
    top = argparse.ArgumentParser(
        prog="veo.py",
        description="Veo 3.1 video generation via MuAPI — standalone CLI "
                    "(real mode with VEO31_API_KEY, demo mode without).",
        epilog="examples:\n"
               "  python3 veo.py text2video --prompt \"a neon Tokyo alley in the rain\" --model fast\n"
               "  python3 veo.py image2video --prompt \"slow zoom\" --image start.jpg --last-image end.jpg\n"
               "  python3 veo.py reference2video --prompt \"story\" --images a.jpg b.jpg c.jpg\n"
               "  python3 veo.py text2video --prompt \"test\" --mock   # demo without a key\n",
        formatter_class=argparse.RawDescriptionHelpFormatter,
    )
    sub = top.add_subparsers(dest="command", required=True)

    p = sub.add_parser("text2video", help="prompt -> video")
    add_common(p)
    p.set_defaults(fn=lambda a: cmd_generate(a, "text2video"))

    p = sub.add_parser("image2video", help="start image (+ optional end image) -> video")
    add_common(p)
    p.add_argument("--image", help="start frame: local file (uploaded) or URL")
    p.add_argument("--last-image", dest="last_image", default=None,
                   help="optional end frame for a transition")
    p.set_defaults(fn=lambda a: cmd_generate(a, "image2video"))

    p = sub.add_parser("reference2video", help="up to 3 reference images -> video")
    add_common(p, need_model=False)
    p.add_argument("--images", nargs="+",
                   help="1–3 reference images: local files (uploaded) or URLs")
    p.set_defaults(fn=lambda a: cmd_generate(a, "reference2video"))

    p = sub.add_parser("status", help="check a request_id (add --once via --json)")
    p.add_argument("--request-id", dest="request_id", required=True)
    p.add_argument("--api-key", default=None)
    p.add_argument("--json", action="store_true", help="raw JSON output")
    p.set_defaults(fn=cmd_status)

    p = sub.add_parser("upload", help="upload a local file to MuAPI, print hosted URL")
    p.add_argument("--file", required=True)
    p.add_argument("--api-key", default=None)
    p.add_argument("--mock", action="store_true")
    p.set_defaults(fn=cmd_upload)

    p = sub.add_parser("models", help="list models, endpoints and credit costs")
    p.set_defaults(fn=cmd_models)

    return top


def main(argv=None):
    args = build_parser().parse_args(argv)
    try:
        return args.fn(args) or 0
    except KeyboardInterrupt:
        print()
        warn("interrupted")
        return 130
    except RuntimeError as e:
        fail(str(e))
        return 1


if __name__ == "__main__":
    sys.exit(main())
