from pathlib import Path

from fastapi import FastAPI, Request
from fastapi.responses import FileResponse, Response
from fastapi.staticfiles import StaticFiles

WEB = Path(__file__).resolve().parent / "web"


class VinxaAssets(StaticFiles):
    async def get_response(self, path, scope):
        response = await super().get_response(path, scope)
        if path.replace("\\", "/").startswith(("models/shruti/", "models/zipformer/", "models/diarization/")):
            response.headers["Cache-Control"] = "public, max-age=31536000, immutable"
        else:
            response.headers["Cache-Control"] = "no-cache"
        return response


app = FastAPI(docs_url=None, redoc_url=None, openapi_url=None)
app.mount("/assets/v1", VinxaAssets(directory=WEB / "assets"), name="assets-v1")


@app.get("/", response_class=FileResponse)
def recorder():
    return FileResponse(WEB / "recorder.html", media_type="text/html")


@app.get("/view", response_class=FileResponse)
def viewer(request: Request):
    page = WEB / "viewer.html"
    cache = {"Cache-Control": "no-cache"}
    response = FileResponse(page, media_type="text/html", stat_result=page.stat(), headers=cache)
    tags = [candidate.strip().removeprefix("W/") for candidate in request.headers.get("If-None-Match", "").split(",")]
    etag = response.headers["ETag"]
    if etag in tags or "*" in tags:
        return Response(status_code=304, headers={**cache, "ETag": etag})
    return response


@app.get("/model-check", response_class=FileResponse)
def model_check():
    return FileResponse(WEB / "model-check.html", media_type="text/html")


@app.get("/sw.js", response_class=FileResponse)
def offline_worker():
    return FileResponse(WEB / "sw.js", media_type="text/javascript", headers={"Cache-Control": "no-cache"})


@app.get("/healthz")
def health():
    return {"status": "ok"}
