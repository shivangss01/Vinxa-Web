"""Measure local FastAPI page and model bursts without buffering model files."""

import argparse
from concurrent.futures import ThreadPoolExecutor
import json
import math
import threading
import time
from urllib.error import HTTPError
from urllib.request import Request, urlopen


def burst(url, count, etag=None):
    start_together = threading.Barrier(count)

    def fetch():
        start_together.wait(timeout=20)
        started = time.perf_counter()
        request = Request(url, headers={"If-None-Match": etag} if etag else {})
        status, total, response_etag = 0, 0, None
        try:
            with urlopen(request, timeout=60) as response:
                status = response.status
                response_etag = response.headers.get("ETag")
                while chunk := response.read(1024 * 1024):
                    total += len(chunk)
        except HTTPError as error:
            status = error.code
            error.close()
        except OSError:
            pass
        return status, total, response_etag, (time.perf_counter() - started) * 1000

    with ThreadPoolExecutor(max_workers=count) as pool:
        results = list(pool.map(lambda _: fetch(), range(count)))
    elapsed = sorted(item[3] for item in results)
    expected = 304 if etag else 200
    return {
        "concurrency": count,
        "p95_ms": round(elapsed[math.ceil(count * 0.95) - 1], 2),
        "bytes": sum(item[1] for item in results),
        "errors": sum(item[0] != expected for item in results),
    }, next((item[2] for item in results if item[2]), None)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--origin", default="http://127.0.0.1:8000")
    args = parser.parse_args()
    output = {}
    for name, path, count in (
        ("viewer", "/view", 25),
        ("hindi_model", "/assets/v1/models/shruti/shruti.cact", 8),
    ):
        url = args.origin.rstrip("/") + path
        cold, etag = burst(url, count)
        if not etag:
            raise SystemExit(f"No ETag for {path}: {cold}")
        warm, _ = burst(url, count, etag)
        output[name] = {"cold_get": cold, "warm_if_none_match": warm}
    print(json.dumps(output, indent=2))
    if any(result["errors"] for group in output.values() for result in group.values()):
        raise SystemExit(1)


if __name__ == "__main__":
    main()
