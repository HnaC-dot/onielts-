#!/usr/bin/env python3
"""
Downloads all non-R2 Writing Task 1 chart/diagram images listed in
`/tmp/writing-images-to-migrate.json`, validates real image magic bytes,
uploads them to Cloudflare R2 under `writing/images/<filename>` with immutable
caching, verifies HTTP 200 on R2, and writes `/tmp/writing-r2-map.json`.

Reads R2 credentials from `/Users/paull/engnovate-crawler/r2-config.env` (never prints secrets).
"""
from __future__ import annotations
import datetime
import hashlib
import hmac
import json
import mimetypes
import re
import sys
import time
import urllib.error
import urllib.request
from concurrent.futures import ThreadPoolExecutor, as_completed
from pathlib import Path
from urllib.parse import quote, urlsplit, urlunsplit

CONFIG_PATH = Path("/Users/paull/engnovate-crawler/r2-config.env")
INPUT_LIST = Path("/tmp/writing-images-to-migrate.json")
OUT_MAP = Path("/tmp/writing-r2-map.json")
LOCAL_PUBLIC = Path("/Users/paull/onielts-temp/public")
R2_PREFIX = "writing/images"
CACHE_CONTROL = "public, max-age=31536000, immutable"


def load_env(path: Path) -> dict:
    cfg = {}
    for line in path.read_text(encoding="utf-8").splitlines():
        line = line.strip()
        if not line or line.startswith("#") or "=" not in line:
            continue
        k, v = line.split("=", 1)
        cfg[k.strip()] = v.strip().strip('"').strip("'")
    for req in ("R2_ACCOUNT_ID", "R2_BUCKET", "R2_ACCESS_KEY_ID", "R2_SECRET_ACCESS_KEY", "R2_PUBLIC_URL"):
        if not cfg.get(req):
            raise RuntimeError(f"Missing {req} in R2 config")
    cfg["R2_PUBLIC_URL"] = cfg["R2_PUBLIC_URL"].rstrip("/")
    return cfg


def sign(key: bytes, msg: str) -> bytes:
    return hmac.new(key, msg.encode("utf-8"), hashlib.sha256).digest()


def get_signature_key(secret_key: str, date_stamp: str, region: str = "auto", service: str = "s3") -> bytes:
    k_date = sign(("AWS4" + secret_key).encode("utf-8"), date_stamp)
    k_region = sign(k_date, region)
    k_service = sign(k_region, service)
    return sign(k_service, "aws4_request")


def put_r2_object(cfg: dict, object_key: str, body: bytes, content_type: str) -> int:
    host = f"{cfg['R2_ACCOUNT_ID']}.r2.cloudflarestorage.com"
    canonical_uri = "/" + quote(f"{cfg['R2_BUCKET']}/{object_key}", safe="/-_.~")
    now = datetime.datetime.now(datetime.timezone.utc)
    amz_date = now.strftime("%Y%m%dT%H%M%SZ")
    date_stamp = now.strftime("%Y%m%d")
    payload_hash = hashlib.sha256(body).hexdigest()

    headers = {
        "cache-control": CACHE_CONTROL,
        "content-type": content_type,
        "host": host,
        "x-amz-content-sha256": payload_hash,
        "x-amz-date": amz_date,
    }
    sorted_keys = sorted(headers.keys())
    canonical_headers = "".join(f"{k}:{headers[k]}\n" for k in sorted_keys)
    signed_headers = ";".join(sorted_keys)
    canonical_request = f"PUT\n{canonical_uri}\n\n{canonical_headers}\n{signed_headers}\n{payload_hash}"

    scope = f"{date_stamp}/auto/s3/aws4_request"
    string_to_sign = (
        f"AWS4-HMAC-SHA256\n{amz_date}\n{scope}\n"
        f"{hashlib.sha256(canonical_request.encode('utf-8')).hexdigest()}"
    )
    signing_key = get_signature_key(cfg["R2_SECRET_ACCESS_KEY"], date_stamp)
    signature = hmac.new(signing_key, string_to_sign.encode("utf-8"), hashlib.sha256).hexdigest()
    auth_header = (
        f"AWS4-HMAC-SHA256 Credential={cfg['R2_ACCESS_KEY_ID']}/{scope}, "
        f"SignedHeaders={signed_headers}, Signature={signature}"
    )

    url = f"https://{host}{canonical_uri}"
    req = urllib.request.Request(
        url,
        data=body,
        method="PUT",
        headers={
            "Authorization": auth_header,
            "Cache-Control": CACHE_CONTROL,
            "Content-Type": content_type,
            "x-amz-content-sha256": payload_hash,
            "x-amz-date": amz_date,
        },
    )
    with urllib.request.urlopen(req, timeout=60) as resp:
        return resp.status


def detect_image_type(data: bytes, url: str) -> str | None:
    if data.startswith(b"\x89PNG\r\n\x1a\n"):
        return "image/png"
    if data.startswith(b"\xff\xd8\xff"):
        return "image/jpeg"
    if data.startswith(b"RIFF") and data[8:12] == b"WEBP":
        return "image/webp"
    if data.startswith((b"GIF87a", b"GIF89a")):
        return "image/gif"
    head_txt = data[:300].lstrip().decode("utf-8", errors="ignore").lower()
    if head_txt.startswith("<svg") or (head_txt.startswith("<?xml") and "<svg" in head_txt):
        return "image/svg+xml"
    return None


def fetch_source_bytes(url: str) -> tuple[bytes, str]:
    if url.startswith("/"):
        local_fp = LOCAL_PUBLIC / url.lstrip("/")
        if not local_fp.is_file():
            raise FileNotFoundError(f"Local asset not found: {local_fp}")
        data = local_fp.read_bytes()
        ctype = detect_image_type(data, url)
        if not ctype:
            raise ValueError(f"Invalid local image magic bytes: {url}")
        return data, ctype

    parts = urlsplit(url)
    safe_url = urlunsplit((parts.scheme, parts.netloc, quote(parts.path, safe="/%"), parts.query, parts.fragment))
    last_err = None
    for attempt in range(3):
        try:
            req = urllib.request.Request(
                safe_url,
                headers={"User-Agent": "Mozilla/5.0 (compatible; OnIeltsMediaSync/1.0)"},
            )
            with urllib.request.urlopen(req, timeout=30) as resp:
                if resp.status != 200:
                    raise RuntimeError(f"HTTP {resp.status}")
                data = resp.read()
                ctype = detect_image_type(data, url)
                if not ctype:
                    raise ValueError(f"Response is not a valid image (len={len(data)}, ct={resp.headers.get('Content-Type')})")
                return data, ctype
        except Exception as exc:
            last_err = exc
            if attempt < 2:
                time.sleep(0.8 * (attempt + 1))
    raise RuntimeError(f"Download failed after 3 tries: {last_err}")


def make_r2_filename(url: str, used_names: set[str]) -> str:
    raw_name = Path(urlsplit(url).path).name
    stem = re.sub(r"[^a-zA-Z0-9._-]+", "-", Path(raw_name).stem).strip("-").lower() or "chart"
    ext = Path(raw_name).suffix.lower()
    if ext not in {".png", ".jpg", ".jpeg", ".webp", ".gif", ".svg"}:
        ext = ".png"
    candidate = f"{stem[:90]}{ext}"
    if candidate in used_names:
        short_hash = hashlib.sha256(url.encode("utf-8")).hexdigest()[:8]
        candidate = f"{stem[:80]}-{short_hash}{ext}"
    used_names.add(candidate)
    return candidate


def verify_public_url(url: str, expected_size: int) -> None:
    req = urllib.request.Request(url, method="HEAD", headers={"User-Agent": "onielts-r2-verify/1.0"})
    with urllib.request.urlopen(req, timeout=30) as resp:
        cl = int(resp.headers.get("Content-Length", "0") or 0)
        ct = resp.headers.get("Content-Type", "")
        if resp.status != 200 or cl != expected_size or not ct.startswith("image/"):
            raise RuntimeError(f"Verify mismatch: status={resp.status}, ct={ct}, cl={cl}!=expected {expected_size}")


def main():
    cfg = load_env(CONFIG_PATH)
    entries = json.loads(INPUT_LIST.read_text(encoding="utf-8"))
    unique_urls = sorted({str(e["url"]) for e in entries})
    print(f"[r2-writing] Preparing to migrate {len(unique_urls)} unique Writing chart images to R2 ({R2_PREFIX}/)...")

    used_names: set[str] = set()
    plan = [(u, f"{R2_PREFIX}/{make_r2_filename(u, used_names)}") for u in unique_urls]

    mapping: dict[str, str] = {}
    if OUT_MAP.is_file():
        mapping = json.loads(OUT_MAP.read_text(encoding="utf-8"))
    pending = [(u, k) for u, k in plan if u not in mapping]
    print(f"[r2-writing] Already mapped: {len(mapping)} | Remaining to upload: {len(pending)}")
    failed: list[str] = []

    def process_one(src_url: str, key: str):
        data, ctype = fetch_source_bytes(src_url)
        status = put_r2_object(cfg, key, data, ctype)
        if status not in (200, 201):
            raise RuntimeError(f"R2 PUT returned {status}")
        public_url = f"{cfg['R2_PUBLIC_URL']}/{key}"
        verify_public_url(public_url, len(data))
        return src_url, public_url, len(data), ctype

    done = 0
    with ThreadPoolExecutor(max_workers=10) as ex:
        futs = {ex.submit(process_one, u, k): (u, k) for u, k in pending}
        for fut in as_completed(futs):
            u, k = futs[fut]
            try:
                src_url, public_url, size, ct = fut.result()
                mapping[src_url] = public_url
                done += 1
                if done <= 8 or done % 25 == 0 or done == len(pending):
                    print(f"  [{done}/{len(pending)}] OK ({size/1024:.1f} KB, {ct}) -> {public_url}")
            except Exception as exc:
                failed.append(f"{u} -> {exc}")
                print(f"  [FAIL] {u}: {exc}", file=sys.stderr)

    OUT_MAP.write_text(json.dumps(dict(sorted(mapping.items())), indent=2), encoding="utf-8")
    print(f"\n[r2-writing] Finished: {len(mapping)}/{len(plan)} uploaded & verified HTTP 200 | failed: {len(failed)}")
    if failed:
        for f in failed[:15]:
            print("  FAIL:", f, file=sys.stderr)
        sys.exit(1)


if __name__ == "__main__":
    main()
