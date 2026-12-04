# Implementation plan for local-first meeting notes

This plan implements the [hackathon brief](HACKATHON_BRIEF.md) as a weekend MVP. Lead with a short Hindi conversation that goes from browser capture to a live Devanagari transcript and Hindi notes that a second browser can open through a read-only link. Keep the English demo path required by the brief. Desktop Chrome will support meeting-tab audio and the microphone. Chrome on Android will support foreground microphone capture, with a five-minute Hindi test on a phone with 6 GB RAM and 128 GB storage.

## Architecture

| Component | Responsibility |
| --- | --- |
| Python and FastAPI | Serve the recorder at `/`, the read-only viewer at `/view`, the health endpoint at `/healthz`, and versioned JavaScript, WebAssembly, and model files over HTTPS. |
| Recorder page | Show capture controls, a permission reminder, recording status, live transcript, generated notes, and a copy-link action. Default to Hindi and let users select English before recording. Localize these controls, status and error messages, and the read-only viewer. Set the page and transcript language attributes to match their content. |
| AudioWorklet and Web Worker | Convert audio to the model's expected sample format, run speech recognition and speaker attribution off the UI thread, and send partial and final segments to the recorder. |
| Notes generator and viewer | Build notes from finalized segments, package the notes into a shareable link, and render the snapshot locally in the recipient's browser. |

The browser holds the recording session in memory. FastAPI serves files and has no meeting upload endpoint or meeting database. Use plain HTML, CSS, and JavaScript for the browser UI. Host all runtime assets on the same origin so recording and notes generation can continue offline once the assets are loaded. [FastAPI static files](https://fastapi.tiangolo.com/tutorial/static-files/)

## Build and test order

Run each task’s test before starting the next one. Keep the same short, scripted Hindi and English recordings throughout so recognition, speaker labels, notes, and sharing can be checked against known results. Include two alternating speakers, a confirmed decision, an unaccepted proposal, and actions with and without named owners and dates. Include names, a phrase such as “शुक्रवार तक”, and common English workplace terms in the Hindi recording.

### 1. Serve the recorder and viewer

Build the FastAPI routes at `/`, `/view`, and `/healthz`. Serve versioned assets from the same origin. Add the recorder controls, a participant-permission reminder, and Hindi and English interface strings. Default to Hindi, let users choose English before recording, and set language attributes on the page and transcript. Make the app reachable over HTTPS for testing on the phone.

**Test.** Open both pages in desktop and Android Chrome, switch the recorder language, and request a versioned asset and the health endpoint.

**Pass when** both pages and the asset load, the health endpoint returns HTTP 200, and the recorder starts in Hindi and switches its labels to English.

**Status.** Desktop Chrome and the HTTPS server passed. Android Chrome passed the page, asset, health, and language checks via USB localhost forwarding. The Android LAN HTTPS check was skipped at the user's request.

### 2. Validate browser speech models with saved audio

Test multilingual Whisper tiny with whisper.cpp WASM for Hindi and a quantized sherpa-onnx Zipformer for English. Run the exact builds in Web Workers with same-origin assets. In Hindi mode, transcribe short overlapping windows, reconcile duplicate text, and flush the final window. Smoke-test the WASM diarization build with the two-speaker recording. Pin the usable builds and record code and weight licenses, asset sizes, and first-load times. [Whisper browser example](https://github.com/ggml-org/whisper.cpp/blob/master/examples/stream.wasm/index-tmpl.html) · [Whisper model variants](https://github.com/ggml-org/whisper.cpp/blob/master/models/README.md) · [Zipformer browser example](https://k2-fsa.github.io/sherpa/onnx/wasm/hf-spaces.html) · [Browser diarization build](https://github.com/k2-fsa/sherpa-onnx/blob/master/.github/workflows/wasm-simd-hf-space-speaker-diarization.yaml)

**Test.** Feed both short recordings to the workers on desktop and the target Android phone. Feed five minutes of saved Hindi audio at real-time pace on the phone and record first-text time, lag, and missed names, dates, or English terms.

**Pass when** both languages return usable text in their expected scripts, the diarization worker returns two distinct labels for the sample, and the phone finishes the paced run without a reload or sustained growth in the decoding backlog.

**Status.** Desktop and Android Chrome passed saved-audio checks using Shruti for Hindi after Whisper tiny and base produced weak transcripts. The five-minute Android benchmark finished without a reload or sustained backlog growth. Scripted fixtures confirmed a name spelling error and a missed commitment in fixed-window decoding. The live speech-boundary implementation retained the commitment.

### 3. Capture and stop microphone audio

Wire Start and Stop to `getUserMedia()` and an `AudioWorklet`. Send small PCM chunks in the format the recognizer expects to a worker. Derive elapsed time from sample counts. Localize permission and recording feedback.

**Test.** Use a worker counter to inspect PCM and elapsed time during a short mic session on desktop and Android. Stop, start again, and try denying permission in each language.

**Pass when** the worker receives audio at the expected sample rate with increasing timestamps, Stop releases the microphone, a new session starts with a clean timeline, and denial shows localized feedback.

**Status.** Passed end to end in desktop Chrome with a synthetic microphone and on a Samsung Galaxy A22 5G using its physical microphone. Both runs checked sample timing, Stop and restart, and permission-denied feedback in Hindi and English.

### 4. Show and finalize a live transcript

Load only the recognizer for the selected language, show its loading progress, and enable Start when it is ready. Render partial text and replace it with timestamped final segments. Bound the audio queue, show processing lag, and end capture gracefully if the queue fills. On Stop, release the tracks, drain queued audio, and flush the recognizer. Preserve finalized text on failure and show localized feedback for empty recordings.

**Test.** Read each short script into the desktop mic and stop during the last phrase. Repeat with silence and with a deliberately slowed worker to exercise the queue limit.

**Pass when** both languages show live text before Stop, partials resolve into final segments without duplicated lines, Stop flushes trailing speech, and the silence and queue-limit cases release the mic with clear feedback and preserve any finalized text.

**Status.** Desktop Chrome passed the Hindi and English live microphone fixture tests, including trailing speech, silence, and bounded-queue recovery. Hindi capture uses speech boundaries so the scripted Friday commitment survives chunking.

### 5. Add desktop meeting-tab capture

Call `getDisplayMedia()` from Start and guide the user to share a Chrome tab with audio. Verify an audio track exists and feed only audio to the worker. Let the recorder add their mic, keep its track identity on the shared timeline, and recommend headphones. Send Chrome’s stop-sharing event through the same finalization path as Stop. [Chrome screen-sharing controls](https://developer.chrome.com/docs/web-platform/screen-sharing-controls)

**Test.** Share a tab playing the sample, first on its own and then with the mic enabled. Also cancel the picker, select a tab without audio, and stop sharing from Chrome while speech is in progress.

**Pass when** the tab transcribes in both capture configurations, the optional mic contributes audio with its own track identity, cancel and missing-audio cases show localized feedback, and Chrome Stop preserves usable text and releases all tracks.

**Status.** Passed in desktop Chrome using native tab capture. The test verified tab-only and tab-plus-microphone sources, missing audio, the application’s picker-cancel response, and browser-ended sharing.

### 6. Attach speaker labels to transcript segments

Use diarization on shared tracks and track identity for the optional dedicated mic. Run diarization on overlapping speech windows less frequently than transcription, match labels across windows, and assign them to transcript segments by timestamp. Localize the unknown-speaker label for ambiguous or pending segments. Flush the last window and release its buffer at Stop.

**Test.** Run two alternating speakers through one mic or tab. Repeat with a tab and dedicated mic, and include a short overlap. On Android, compare transcript lag with diarization on and off.

**Pass when** the clear turns keep stable, distinct labels, the dedicated mic is attributed to the recorder, and uncertain speech shows the unknown-speaker label. If the phone slows down, reduce diarization frequency and record the resulting text and speaker-label delays.

**Status.** Desktop tests verified alternating speaker labels, ambiguous overlap, and dedicated microphone attribution. On Android, the short run measured median speaker-label delay of 4.10 s. The longer loudspeaker-to-microphone test produced additional speaker IDs.

### 7. Generate Hindi and English notes locally

After transcript finalization, use a deterministic extractor to select representative sentences for the summary and identify decisions and commitments. Use cues such as “we decided”, “I'll send”, “हमने तय किया”, “मैं भेज दूँगा”, and “मैं भेज दूँगी”. Check for negation and corrections, and require confirmation for proposals such as “we could” or “कर सकते हैं”. Preserve stated owners and due-date wording. Use localized headings and missing-field labels, including “सारांश”, “मुख्य निर्णय”, “करने वाले काम”, “ज़िम्मेदार व्यक्ति तय नहीं”, and “समय-सीमा नहीं बताई गई”. Link decisions and actions to their source times in the recorder.

**Test.** Feed known timestamped transcripts into the extractor before running it on live captures. Cover a confirmed decision, an unaccepted proposal, a correction or negation, and actions with and without owners and dates in both languages.

**Pass when** the expected items appear under the right headings, unsupported items are excluded, missing fields have localized labels, and each decision and action points to its source segment.

**Status.** Passed fixture assertions and desktop Chrome live Hindi and English capture. The notes retained the Friday deadline and linked to their source segment.

### 8. Share a read-only notes snapshot

Put versioned UTF-8 JSON in `/view#v1.…` with the notes language, summary, decisions, actions, and source timestamps. Validate the version, schema, and size in the viewer, then render the strings as text. Set the viewer language from the snapshot. Start with a 4,000-character total URL budget and offer a compact snapshot or local Markdown export when it is exceeded. Explain before copying that anyone with the full link can read or forward it and that it cannot be revoked. [RFC 3986](https://www.rfc-editor.org/rfc/rfc3986.html#section-3.5)

**Test.** Copy realistic Hindi and English notes links through the intended demo channel and open them in a fresh browser. Try malformed, unsupported-version, and oversized links. Measure the encoded Hindi URL length and check the viewer’s requests.

**Pass when** text, language, and timestamps survive the round trip, the viewer requires neither sign-in nor speech models, and invalid or oversized inputs receive clear feedback. Confirm that the HTTP request omits the fragment.

**Status.** The Hindi capture-to-viewer test passed in a fresh Chrome context with a 792-character link. Unit checks covered UTF-8 round trips and malformed, unsupported, or oversized input.

### 9. Verify the complete flow on desktop and Android

Run the Hindi demo from desktop tab capture through to shared notes. Run a five-minute foreground Hindi mic session on a phone with 6 GB RAM and 128 GB storage. Run the English demo separately. After loading assets, repeat a controlled mic session offline, generate notes, reconnect, and open the link in a fresh browser. Inspect Network during recording and sharing, including one online run.

**Test.** Compare the transcript and notes to the script. Record the phone model and Android and Chrome versions, first-text time, lag over the session, speaker-label delay, stop-to-notes time, and any reloads. Use about 3 seconds to first visible text and 15 seconds from Stop to notes as targets and record actuals.

**Pass when** both demo paths produce viewable notes, the offline session finishes, and request inspection shows that audio, transcripts, and notes stay out of HTTP requests. Document any missed timing or fidelity targets.

**Status.** Desktop Hindi tab-to-viewer, English microphone-to-viewer, and offline Hindi microphone-to-viewer passed. A Galaxy A22 5G physical microphone run produced 48 transcript segments across 5:08 and finished with a shareable snapshot. The handset had 8 GB RAM. The specific 6 GB target hardware was unavailable, and the longer playback run missed the scripted deadline and produced additional speaker IDs.

### 10. Measure traffic and prepare the submission

Run a controlled burst of 25 concurrent viewer requests and a separate burst of model downloads using cold and warm caches. Record in two browsers at the same time. Keep one stateless FastAPI deployment and use versioned asset caching. Finish the README with setup commands, model and license details, tested browsers, limitations, and a table of privacy, device, and traffic results. Record the end-to-end demo with Hindi first and include evidence for the English path.

**Test.** Record concurrency, p95 response times, errors, bytes served, and cache conditions. Follow the README from a clean setup and replay the demo to check that it covers capture, speaker labels and timestamps, notes, and the fresh-browser viewer.

**Pass when** the clean setup reproduces the flow, the two recording sessions operate independently, and the submission contains the source, README, demo, and measured results. Document anything that could not be verified.

**Status.** A clean Python environment served the app. The viewer and Hindi model bursts had zero errors, concurrent Chrome and Edge sessions operated independently, and the source, README, and verified demo are ready for submission.

## Weekend schedule

| Time | Tasks |
| --- | --- |
| Saturday morning | 1–3 · App setup, model validation, and microphone capture. |
| Saturday afternoon | 4–5 · Live transcription and desktop tab capture. |
| Sunday morning | 6–8 · Speaker labels, notes, and sharing. |
| Sunday afternoon | 9–10 · Device and privacy checks, traffic measurements, and submission. |
