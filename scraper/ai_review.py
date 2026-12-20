"""Optional AI second opinion using Google's free Gemini API (needs GEMINI_API_KEY secret)."""
from __future__ import annotations

import json
import os
import re
import time

from .util import FetchError, fetch_json

BASE = "https://generativelanguage.googleapis.com/v1beta"
PREFERRED = ["gemini-2.5-flash-lite", "gemini-2.5-flash", "gemini-flash-lite-latest", "gemini-flash-latest"]


def _pick_model(key: str, log) -> str | None:
    wanted = os.environ.get("GEMINI_MODEL")
    try:
        data = fetch_json(f"{BASE}/models?key={key}&pageSize=200", timeout=20, retries=1)
    except FetchError as e:
        log(f"AI review: could not list Gemini models ({e})")
        return wanted or PREFERRED[0]
    names = [m["name"].split("/", 1)[-1] for m in data.get("models", [])
             if "generateContent" in (m.get("supportedGenerationMethods") or [])]
    if wanted and wanted in names:
        return wanted
    for p in PREFERRED:
        if p in names:
            return p
    flash = [n for n in names if "flash" in n and not re.search(r"image|tts|live|audio|thinking|exp", n)]
    flash.sort(key=lambda n: ("lite" not in n, "preview" in n, n), reverse=False)
    return flash[0] if flash else (names[0] if names else None)


def review(jobs: list[dict], profile: dict, cache: dict, log, limit: int = 30) -> dict:
    """Return {job_key: {fit, verdict, gaps, model, date}} for up to `limit` new top jobs. Uses/extends cache."""
    key = os.environ.get("GEMINI_API_KEY", "").strip()
    if not key:
        log("AI review: skipped (no GEMINI_API_KEY secret set)")
        return {"status": "off"}
    todo = [j for j in jobs if j["key"] not in cache and not j["location_info"]["region_restricted"]]
    todo.sort(key=lambda j: -j["score"])
    todo = todo[:limit]
    if not todo:
        return {"status": "ok", "reviewed": 0}
    model = _pick_model(key, log)
    if not model:
        return {"status": "error", "message": "no Gemini model available"}
    done = 0
    for j in todo:
        prompt = (
            "You are a career coach. Compare this candidate with this job and answer ONLY with JSON: "
            '{"fit": <0-100 integer>, "verdict": "<one or two short sentences on why it fits or not>", '
            '"gaps": "<the main requirements the candidate lacks, or \'none\'>"}\n\n'
            f"CANDIDATE:\n{profile['summary_for_ai']}\n\n"
            f"JOB: {j['title']} at {j['company']} ({j['location']}, {j['location_info']['mode']})\n"
            f"{(j.get('description') or '')[:3500]}"
        )
        body = {"contents": [{"parts": [{"text": prompt}]}],
                "generationConfig": {"temperature": 0.2, "responseMimeType": "application/json", "maxOutputTokens": 300}}
        try:
            res = fetch_json(f"{BASE}/models/{model}:generateContent?key={key}", method="POST", data=body, timeout=60, retries=1)
            text = res["candidates"][0]["content"]["parts"][0]["text"]
            out = json.loads(re.search(r"\{.*\}", text, re.S).group(0))
            cache[j["key"]] = {"fit": int(out.get("fit", 0)), "verdict": str(out.get("verdict", ""))[:300],
                               "gaps": str(out.get("gaps", ""))[:200], "model": model}
            done += 1
        except FetchError as e:
            if e.status == 429:
                log(f"AI review: free limit reached after {done} jobs")
                break
            log(f"AI review: error on one job ({e})")
            if e.status in (400, 401, 403):
                return {"status": "error", "message": f"Gemini refused the key or request ({e})", "reviewed": done}
        except Exception as e:
            log(f"AI review: could not read answer ({type(e).__name__})")
        time.sleep(4.5)  # stay under the free per-minute limit
    log(f"AI review: {done} jobs reviewed with {model}")
    return {"status": "ok", "reviewed": done, "model": model}
