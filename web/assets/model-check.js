const form = document.querySelector("#model-form");
const status = document.querySelector("#check-status");
const output = document.querySelector("#model-result");
const button = form.querySelector("button");

async function monoPcm(buffer) {
  const context = new OfflineAudioContext(1, 1, 16000);
  const decoded = await context.decodeAudioData(buffer);
  const samples = new Float32Array(decoded.length);
  for (let channel = 0; channel < decoded.numberOfChannels; channel++) {
    const audio = decoded.getChannelData(channel);
    for (let i = 0; i < samples.length; i++) {
      samples[i] += audio[i] / decoded.numberOfChannels;
    }
  }
  return samples;
}

async function runModelCheck(model, buffer, paced = false) {
  button.disabled = true;
  output.textContent = "";
  status.textContent = "Preparing 16 kHz audio…";
  let worker;
  try {
    const samples = await monoPcm(buffer);
    status.textContent = "Loading model…";
    worker = new Worker("/assets/v1/model-worker.js");
    const outcome = await new Promise((resolve, reject) => {
      worker.onmessage = ({ data }) => {
        if (data.error) reject(new Error(data.error));
        else if (data.result) resolve(data.result);
        else if (data.status) status.textContent = data.status;
      };
      worker.onerror = (event) => reject(new Error(event.message));
      worker.postMessage({ model, samples, paced }, [samples.buffer]);
    });
    output.textContent = JSON.stringify(outcome, null, 2);
    status.textContent = "Finished";
    return outcome;
  } catch (error) {
    status.textContent = error.message;
    throw error;
  } finally {
    worker?.terminate();
    button.disabled = false;
  }
}

form.addEventListener("submit", async (event) => {
  event.preventDefault();
  try {
    const [file] = document.querySelector("#audio").files;
    await runModelCheck(
      document.querySelector("#model").value,
      await file.arrayBuffer(),
      document.querySelector("#paced").checked,
    );
  } catch (error) {
    status.textContent = error.message;
  }
});

export { runModelCheck };
