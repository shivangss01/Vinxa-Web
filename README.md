# Vinxa Web

Start the FastAPI app from the project directory with Python 3.12. The model installer checks the release files before unpacking them.

```powershell
python -m venv .venv
.\.venv\Scripts\python.exe -m pip install -r requirements.txt
.\.venv\Scripts\python.exe scripts/fetch_models.py
.\.venv\Scripts\python.exe -m uvicorn main:app --host 127.0.0.1 --port 8000
```

Open `http://127.0.0.1:8000/` for the recorder, `/view` for the viewer, and `/healthz` for the service status. The recorder opens in Hindi. Select **English** to switch the interface.

## Android Chrome over HTTPS

Use the same Wi-Fi network for the computer and phone. Put a TLS certificate and its private key in the ignored `.tls` folder. The certificate must cover the computer's LAN hostname or IP address and be trusted on the phone. Start Uvicorn with the certificate and key. [Uvicorn HTTPS settings](https://uvicorn.dev/settings/#https)

```powershell
python -m uvicorn main:app --host 0.0.0.0 --port 8443 --ssl-certfile .tls/cert.pem --ssl-keyfile .tls/key.pem
```

Open `https://<computer-LAN-host-or-IP>:8443/` in Android Chrome. Check that the recorder opens in Hindi and switches to English. Then open `/view`, `/assets/v1/styles.css`, and `/healthz` on the same origin. The health response should be `{"status":"ok"}`.

For a local test CA, transfer only its public certificate to the phone and use Android Settings → **Install a certificate** → **CA certificate**. Retry the URL after installing it. Remove that specific test CA from the phone after testing. If Chrome still shows a privacy warning, record the error code from the warning page so you can distinguish a trust error from a name or date error. [Chrome certificate errors](https://support.google.com/chrome/answer/95669)

## Saved-audio model check

Run `python scripts/fetch_models.py` once to download and verify the pinned model assets. Restart Uvicorn if it was started before Task 2 was added. Open `/model-check` on the app origin, choose a model, select a local audio file, and run the check. The browser resamples to 16 kHz mono and sends the PCM to a Web Worker. Assets are fetched from FastAPI. Audio never leaves the browser.

To test live pacing without a microphone, select Hindi, choose a five-minute WAV, and enable **Feed Hindi audio in real time**. Check `segments[0].elapsedMs` for first text and compare the per-window `backlogMs` values at the beginning and end. The worker decodes up to four seconds of Hindi audio per window, compares overlapping words, and processes the final shorter window before returning.

| Check | Browser asset size | Desktop Chrome result |
| --- | ---: | --- |
| Hindi · Shruti Hindi with Cactus Needle WASM | 30.5 MB | Model ready in 0.18–0.27 s over localhost. Produced Devanagari on two FLEURS samples, with some names, English terms, and words at window boundaries misheard. Whisper tiny and base were tested first and made more script and transcription errors on these samples. |
| English · Zipformer 2023-06-21 with sherpa-onnx v1.13.7 | 204.2 MB | Model ready in 2.14 s over localhost. Transcribed the words in the 11-second JFK clip in 1.48 s, with uppercase text and no punctuation. |
| Speaker separation · sherpa-onnx v1.13.7 | 58.0 MB | Model ready in 0.59 s over localhost. Detected two labels in the expected 0, 1, 0, 1 order on an 11.5-second alternating clip in 2.58 s. |

The Hindi samples are `7251883826251297781.wav` and `17173502838497689842.wav` from the Hindi test split. A 35-second paced desktop run produced first text in 4.33 s and a maximum decoding backlog of 0.58 s. A five-minute paced run on a Galaxy A22 5G completed all 93 windows without a reload. It produced first text in 4.74 s. The median backlog went from 0.79 s in the first ten windows to 0.70 s in the last ten, with a 1.08 s maximum. The two-speaker clip uses intervals 0.5–3.2 s, 7.3–9.5 s, 3.3–6.5 s, and 11.5–13.4 s of the upstream speaker fixture, with half a second of silence between clips. [FLEURS dataset](https://huggingface.co/datasets/google/fleurs) · [JFK WAV](https://github.com/ggml-org/whisper.cpp/blob/19788774/samples/jfk.wav) · [Speaker fixture](https://github.com/k2-fsa/sherpa-onnx/releases/tag/speaker-segmentation-models)

Shruti weights, the Needle runtime, sherpa-onnx, and the English Zipformer weights are Apache-2.0. The diarization build bundles the MIT-licensed pyannote segmentation 3.0 and the Apache-2.0 3D-Speaker ERes2Net Base embedding. [Shruti model card](https://huggingface.co/udgamlabs/Shruti) · [Needle browser notices](https://github.com/udgamlabs/shruti/tree/dc06b81e93a368487118324788a3bede23530dfc/examples/browser/needle) · [Sherpa license](https://github.com/k2-fsa/sherpa-onnx/blob/v1.13.7/LICENSE) · [Zipformer model card](https://huggingface.co/csukuangfj/sherpa-onnx-streaming-zipformer-en-2023-06-21) · [pyannote license](https://huggingface.co/pyannote/segmentation-3.0) · [3D-Speaker license](https://github.com/modelscope/3D-Speaker#license)

## Microphone end-to-end check

Open the recorder over localhost or trusted HTTPS, choose a language, and press **Start recording** once the local model is ready. On desktop, choose **Meeting tab** to share a Chrome tab with audio. You can include your microphone as a separate input. Press **Stop** to finalize the transcript and generate notes. Share the read-only snapshot with **Copy notes link** or download the Markdown file. The elapsed timer comes from the number of audio samples received by the Web Worker.

With FastAPI running, repeat the desktop test with Node.js 22 or newer and Chrome installed. The test launches an isolated Chrome profile with a synthetic microphone and does not read from the physical mic.

```powershell
node scripts/check_microphone.mjs http://127.0.0.1:8000/
```

The automated desktop test passed in Hindi and English. The worker received nonzero 16 kHz PCM in contiguous 1,600-sample chunks, flushed the final chunk at Stop, and started a fresh timeline at sample zero on restart. The test verified that all microphone tracks ended, the worker stopped receiving audio, and Chrome permission denial displayed the correct localized message.

The physical microphone test also passed on a Samsung Galaxy A22 5G (SM-A226B) running Android 13 and Chrome 156.0.8078.79. In each language the worker received 16,384 samples in 11 chunks, starting at sample zero. Stop flushed the final chunk and released the microphone. A browser permissions policy blocked microphone access in a test frame to verify both localized denial messages. The recorder, viewer, health endpoint, and versioned stylesheet also loaded through USB localhost forwarding. [Chrome USB port forwarding](https://developer.chrome.com/docs/devtools/remote-debugging/local-server)

The [Hindi and English fixture script](tests/fixtures/meeting-script.json) includes a confirmed decision, a named Friday action, a proposal, and an unassigned action. In live capture both languages retained the Friday deadline. The Hindi model rendered Priya as “प्रिय” in the saved fixture, so names should be checked in the output before sharing.

## Privacy and offline check

The server serves app pages and model assets. The browser processes audio, keeps the transcript in memory, and puts only the generated notes and source times into the link fragment. In desktop Chrome, the Hindi recorder produced notes while offline after loading the model and app assets. Speaker identification was off for the offline check because cache storage did not retain the full diarization bundle in the test profile. After reconnecting, a fresh browser opened the read-only snapshot. The English online check requested only same-origin worker assets during the recording and generated a 508-character link. The offline Hindi link was 792 characters, and a desktop Hindi tab recording also generated a valid share link.

The shared link carries the notes in its fragment. Anyone with the full link can read or forward it. The snapshot has no account or revocation mechanism. When it exceeds 4,000 characters, the app offers a local Markdown download.

## Measured results

| Run | First text | Stop to notes | Evidence and limits |
| --- | ---: | ---: | --- |
| Android Hindi mic, speaker identification on, 5:08 | 2.23 s | 7.05 s | 48 finalized segments, no reload, and a shareable notes snapshot. The laptop loudspeaker playback sometimes triggered the lag indicator. It produced additional speaker IDs and the Friday deadline was missing from the notes. |
| Android Hindi mic, speaker identification off, 00:19 | 2.01 s | 1.03 s | Four segments, Friday retained, and a shareable notes snapshot. |
| Android Hindi mic, speaker identification on, 00:24 | 2.07 s | 5.77 s | Median speaker-label delay was 4.10 s across five labeled segments. The Friday deadline was missing from the notes. |

The Android runs used a Samsung Galaxy A22 5G, Android 13, Chrome 156.0.8078.79, and an 8 GB RAM handset. A 6 GB handset was unavailable. The long run used repeated playback from the laptop speaker to exercise the physical microphone. The short desktop browser fixture was the clearer comparison for the two-speaker case.

| Local HTTP burst | Concurrent requests | Cold p95 | Conditional p95 | Cold bytes | Conditional bytes | Errors |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| Viewer page | 25 | 182.72 ms | 22.70 ms | 21,800 | 0 | 0 |
| Hindi model checkpoint | 8 | 1,242.12 ms | 21.48 ms | 236,372,216 | 0 | 0 |

The traffic test used one local Uvicorn process. Cold requests sent no cache validator. Conditional requests sent the ETag and got HTTP 304 responses with empty bodies. Chrome and Edge also recorded independently with about six seconds of overlap. Run the traffic and unit checks with the app running.

```powershell
python scripts/measure_traffic.py
node --test tests/notes.test.mjs tests/share.test.mjs
```

The desktop runs used Chrome 158.0.8127.91 and Edge 158.0.4370.61. The [one-minute demo](demo/vinxa-demo.mp4) shows Hindi desktop tab capture, timestamps and speaker labels, notes in a fresh browser, Android physical-microphone capture, and the English flow.
