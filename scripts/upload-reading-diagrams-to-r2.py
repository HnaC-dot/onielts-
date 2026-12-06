#!/usr/bin/env python3
"""
Uploads all Reading diagram images in `public/images/reading-diagrams/` to Cloudflare R2
under `reading/images/<filename>` with immutable caching, verifies every public URL
returns HTTP 200 + exact byte length, and writes `/tmp/reading-r2-map.json`.

Reads credentials from `/Users/paull/engnovate-crawler/r2-config.env` (never prints secrets).
"""
import datetime
import hashlib
import hmac
import json
import mimetypes
import sys
import urllib.error
import urllib.request
from concurrent.futures import ThreadPoolExecutor, as_completed
from pathlib import Path
from urllib.parse import quote

CONFIG_PATH = Path("/Users/paull/engnovate-crawler/r2-config.env")
SRC_DIR = Path("/Users/paull/onielts-temp/public/images/reading-diagrams")
OUT_MAP = Path("/tmp/reading-r2-map.json")
R2_PREFIX = "reading/images"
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


def verify_public_url(url: str, expected_size: int) -> tuple[int, str, int]:
    req = urllib.request.Request(url, method="HEAD", headers={"User-Agent": "onielts-r2-verify/1.0"})
    with urllib.request.urlopen(req, timeout=30) as resp:
        ct = resp.headers.get("Content-Type", "")
        cl = int(resp.headers.get("Content-Length", "0") or 0)
        return resp.status, ct, cl


def main():
    cfg = load_env(CONFIG_PATH)
    files = sorted(
        p for p in SRC_DIR.iterdir()
        if p.is_file() and p.suffix.lower() in {".jpg", ".jpeg", ".png", ".webp", ".gif", ".svg"}
    )
    if not files:
        print("No Reading diagram files found in", SRC_DIR)
        sys.exit(1)

    print(f"[r2-reading] Found {len(files)} local Reading diagram images. Uploading to R2 ({R2_PREFIX}/)...")
    mapping: dict[str, str] = {}
    failed: list[str] = []

    def process_one(fp: Path):
        data = fp.read_bytes()
        ctype, _ = mimetypes.guess_type(fp.name)
        if not ctype:
            ctype = "image/jpeg" if fp.suffix.lower() in {".jpg", ".jpeg"} else "image/png"
        key = f"{R2_PREFIX}/{fp.name}"
        status = put_r2_object(cfg, key, data, ctype)
        public_url = f"{cfg['R2_PUBLIC_URL']}/{key}"
        v_status, v_ct, v_cl = verify_public_url(public_url, len(data))
        if status not in (200, 201) or v_status != 200 or v_cl != len(data):
            raise RuntimeError(f"Verify mismatch for {fp.name}: put={status}, head={v_status}, cl={v_cl}!=local {len(data)}")
        return f"/images/reading-diagrams/{fp.name}", public_url, len(data), v_ct

    with ThreadPoolExecutor(max_workers=8) as ex:
        futs = {ex.submit(process_one, fp): fp for fp in files}
        for fut in as_completed(futs):
            fp = futs[fut]
            try:
                local_path, public_url, size, ct = fut.result()
                mapping[local_path] = public_url
                print(f"  [OK] {fp.name} ({size/1024:.1f} KB, {ct}) -> {public_url}")
            except Exception as exc:
                failed.append(f"{fp.name}: {exc}")
                print(f"  [FAIL] {fp.name}: {exc}", file=sys.stderr)

    if failed:
        print(f"\n[r2-reading] FAILED {len(failed)} uploads!", file=sys.stderr)
        sys.exit(1)

    OUT_MAP.write_text(json.dumps(dict(sorted(mapping.items())), indent=2), encoding="utf-8")
    print(f"\n[r2-reading] DONE! Uploaded & verified {len(mapping)}/{len(files)} Reading images on R2. Map saved to {OUT_MAP}")


if __name__ == "__main__":
    main()
