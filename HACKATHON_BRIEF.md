# Local-first meeting notes

**Hackathon hiring challenge · Suggested timebox: one weekend**

A small team finishes a sensitive call and needs to know what was decided, who owns the follow-up, and when it is due. Build a browser app that turns that conversation into notes the team can share without sending meeting content to an API server. Use **Python with FastAPI** for the web service and open-source components for on-device processing.

## What to build

1. **Record from a microphone or a meeting tab.** Let the user select a source, start and stop capture, and see a recording indicator. Remind them to obtain permission from participants. Support microphone capture on desktop Chrome and Chrome on Android. For desktop meeting-tab capture, guide the user to select the tab and enable audio sharing. Offer an optional microphone alongside tab audio so the recorder's own voice can be included. If the user cancels, shares without audio, or stops sharing through Chrome, show what happened and preserve any transcript already captured. Use tab video only as required by the browser capture prompt and process audio alone. [Chrome screen-sharing controls](https://developer.chrome.com/docs/web-platform/screen-sharing-controls)
2. **Show who said what and when.** Display partial text while people speak and finalize it into segments with elapsed timestamps and anonymous speaker labels. Use provisional labels during capture and allow them to settle when recording ends. Show `Unknown speaker` for uncertain segments. Demonstrate at least two speakers in a controlled conversation, including two voices on a single audio source so the demo exercises speaker separation. For live tab-plus-mic capture, use headphones to reduce echo.
3. **Generate notes automatically at stop.** Produce a short summary, key decisions, and action items with owners and due dates where the speakers actually stated them. Include source timestamps for decisions and action items. Show missing owners or dates as `Unassigned` or `Not stated`, and distinguish proposals from confirmed decisions. A local extractive approach that selects and organizes transcript passages is enough for the MVP.
4. **Share a read-only snapshot.** Add a **Copy notes link** button. A recipient should be able to open the summary, decisions, and actions in a fresh browser without signing in or downloading the speech model. The viewer should present a fixed snapshot with no editing controls. Share only the notes and their source timestamps.

### Example output

| Section | What the recipient sees |
| --- | --- |
| Summary | The team agreed to pilot onboarding with five customers before a wider launch. |
| Key decision | Start with five pilot customers (`02:14`). |
| Action item | Priya will send the pilot invitations by Friday (`03:08`). |
| Action item | Draft the support FAQ (`03:42`). Owner: Unassigned. Due: Not stated. |

## Suggested implementation

| Component | Approach |
| --- | --- |
| Browser capture and transcription | Use `getUserMedia` for the mic and `getDisplayMedia` for desktop tab audio. Feed short audio chunks from an `AudioWorklet` to a Web Worker. Start with a small quantized English streaming model, such as sherpa-onnx Zipformer in WebAssembly. Derive elapsed timestamps from audio sample positions. |
| Speaker labels | Group short speech segments by voice using local speaker embeddings. For the demo, limit the supported case to two clear speakers with little overlap. Reuse track identity when the microphone and tab are separate, and distinguish speakers within a shared track using audio. |
| Notes | On stop, flush the last audio chunk and use the finalized local transcript to extract supported decisions and commitments. Keep the transcription and notes pipeline functional after assets are loaded and the browser goes offline. |
| Python and FastAPI | Serve the recorder at `/`, the viewer at `/view`, and a health check at `/healthz`. Host versioned JavaScript, WASM, and model assets on the same origin. Keep FastAPI stateless with no meeting uploads or inference routes. |

[sherpa-onnx browser streaming examples](https://k2-fsa.github.io/sherpa/onnx/wasm/hf-spaces.html) · [sherpa-onnx speaker diarization implementation](https://github.com/k2-fsa/sherpa-onnx/blob/master/sherpa-onnx/c-api/docs/speaker-diarization.dox) · [FastAPI static files](https://fastapi.tiangolo.com/tutorial/static-files/)

**How sharing works.** Encode and optionally compress a compact notes snapshot in the URL fragment, such as `/view#v1.…`. The recipient's browser decodes it locally. The HTTP request fetches `/view`, and the fragment stays out of server requests. Pick a link-size limit and test it in a real sharing channel. If the notes exceed that limit, offer a shorter snapshot or a local Markdown export. Treat the fragment as untrusted input, bound decoded size, and render its strings as text. Anyone with the full link can read and forward it, and issued links cannot be revoked. Make that clear before copying. [RFC 3986, fragment](https://www.rfc-editor.org/rfc/rfc3986.html#section-3.5)

## What to prove

| Goal | Demo evidence |
| --- | --- |
| **Privacy** | With model assets loaded, record and generate notes while offline. Reconnect, open the link in another browser, and inspect Network to show that audio, transcript, and note contents stay out of HTTP requests. Use HTTPS for the hosted app and omit third-party analytics and scripts from the recorder and viewer. Any encryption of the underlying call depends on the meeting provider. |
| **Cost and mobile use** | Use open-source packages and model weights with compatible redistribution terms. Document licenses and the model download size. On an actual Android phone with **6 GB RAM and 128 GB storage**, run a five-minute foreground mic session. Record the device and browser, typical live transcript lag, stop-to-notes time, and any lag growth or reloads. Aim for text within about 3 seconds of speech and notes within 15 seconds of stopping. Treat these as targets and report the actual numbers. |
| **Traffic spikes** | Show that simultaneous recordings run independently in their browsers. The backend primarily serves pages and assets, so cache versioned model files and measure a small burst of cold and warm asset/viewer requests. Report concurrency, errors, and response times. Model downloads are the main expected hosting cost during a cold-start spike. |

## Submission

- Source code and a README with local run instructions, tested browsers, model details, and known limitations.
- A short demo covering desktop meeting-tab capture, the Android microphone path, speaker labels and timestamps, notes generation, and opening the read-only link in a fresh browser. Use a sample conversation with a confirmed decision, a proposal, and actions with and without assigned owners.
- A brief results table with the privacy, phone, and traffic-spike evidence. If a target could not be tested, record what you tested and what remains unverified.

| Evaluation | Weight |
| --- | ---: |
| End-to-end recording, transcription, notes, and sharing | 35% |
| Privacy design and supporting evidence | 25% |
| Speaker attribution, timestamps, and fidelity of notes | 20% |
| Phone performance, hosting cost, and spike evidence | 15% |
| Reproducibility and clear trade-offs | 5% |

Keep the demo focused on English conversation, two speakers, desktop tab capture, and foreground Android microphone capture. Accounts, meeting bots, calendar integrations, cloud sync, and a hosted language model are outside the scope of this challenge.
