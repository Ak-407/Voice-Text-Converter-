'use strict';

const byId = (id) => document.getElementById(id);
const text = byId('transcript');
const record = byId('record');
const language = byId('language');
const voice = byId('voice');
const synth = window.speechSynthesis;
const Recognition = window.SpeechRecognition || window.webkitSpeechRecognition;
const canSpeak = Boolean(synth && window.SpeechSynthesisUtterance);
const storageKey = 'amaan.voice.draft.v1';
let recognition = null;
let playback = null;

function status(message) {
  byId('status').textContent = message;
}
function controls() {
  const empty = !text.value.trim();
  record.disabled = !Recognition;
  record.setAttribute('aria-pressed', String(Boolean(recognition)));
  record.textContent = recognition ? 'Stop recording' : 'Start recording';
  language.disabled = Boolean(recognition);
  byId('speak').disabled = empty || !canSpeak || Boolean(recognition) || Boolean(playback);
  byId('pause-speech').disabled = !playback;
  byId('pause-speech').textContent = playback?.paused ? 'Resume' : 'Pause';
  byId('stop-speech').disabled = !playback;
  byId('copy').disabled = byId('download').disabled = empty;
}
function updateDraft(save = true) {
  const words = text.value.trim().split(/\s+/u).filter(Boolean).length;
  const chars = Array.from(text.value).length;
  byId('counts').textContent =
    words +
    (words === 1 ? ' word' : ' words') +
    ' · ' +
    chars +
    (chars === 1 ? ' character' : ' characters');
  if (save) {
    try {
      localStorage.setItem(storageKey, text.value);
      byId('save-status').textContent = 'Draft saved on this device';
    } catch {
      byId('save-status').textContent = 'Device storage unavailable. Download to keep your text.';
    }
  }
  controls();
}
try {
  text.value = localStorage.getItem(storageKey) || '';
} catch {
  /* Editing works without storage. */
}
text.addEventListener('input', () => updateDraft());
updateDraft(false);
byId('recognition-note').textContent = Recognition
  ? 'Recording starts when you choose. Your browser may use its speech service.'
  : 'Dictation is unavailable in this browser. You can type, listen or export your transcript.';
if (!canSpeak) status('Read-aloud is unavailable in this browser.');

function stopPlayback(message) {
  if (!playback) return;
  playback = null;
  synth.cancel();
  controls();
  if (message) status(message);
}
record.addEventListener('click', () => {
  if (!Recognition) return;
  if (recognition) {
    try {
      recognition.stop();
    } catch {
      /* Already stopping. */
    }
    return;
  }
  stopPlayback();
  let session;
  try {
    session = new Recognition();
  } catch {
    status('This browser could not start dictation. You can still type.');
    return;
  }
  recognition = session;
  session.lang = language.value;
  session.continuous = true;
  session.interimResults = true;
  const committed = new Set();
  let failed = false;
  session.onstart = () => {
    if (recognition === session) status('Listening…');
  };
  session.onresult = (event) => {
    if (recognition !== session) return;
    const pending = [];
    for (let i = 0; i < event.results.length; i++) {
      const result = event.results[i];
      const phrase = result[0].transcript.trim();
      if (result.isFinal && !committed.has(i)) {
        committed.add(i);
        if (phrase) text.value += (text.value && !/\s$/u.test(text.value) ? ' ' : '') + phrase;
        updateDraft();
      } else if (!result.isFinal) pending.push(phrase);
    }
    byId('interim').textContent = pending.join(' ');
  };
  session.onerror = (event) => {
    if (recognition !== session) return;
    failed = true;
    const messages = {
      'not-allowed': 'Microphone permission was denied.',
      'audio-capture': 'No microphone is available.',
      'no-speech': 'No speech was detected.',
      network: 'The speech service could not connect.',
    };
    status(messages[event.error] || 'Dictation stopped. You can try again.');
  };
  session.onend = () => {
    if (recognition !== session) return;
    recognition = null;
    byId('interim').textContent = '';
    if (!failed) status('Recording stopped.');
    controls();
  };
  try {
    session.start();
    status('Requesting the microphone…');
    controls();
  } catch {
    recognition = null;
    status('Could not start dictation. Check microphone access.');
    controls();
  }
});

function listVoices() {
  const selected = voice.value;
  voice.replaceChildren(new Option('Device default', ''));
  for (const v of synth.getVoices()) voice.add(new Option(v.name + ' · ' + v.lang, v.voiceURI));
  if (Array.from(voice.options).some((o) => o.value === selected)) voice.value = selected;
}
if (canSpeak) {
  listVoices();
  if (synth.addEventListener) synth.addEventListener('voiceschanged', listVoices);
  else synth.onvoiceschanged = listVoices;
}
byId('rate').addEventListener('input', (event) => {
  byId('rate-label').textContent = event.target.value + '×';
});
byId('speak').addEventListener('click', () => {
  if (!canSpeak || !text.value.trim() || recognition || playback) return;
  // Short utterances also work on engines with a per-utterance character limit.
  const chunks = text.value.trim().match(/[\s\S]{1,180}(?:\s+|$)|[\s\S]{1,180}/gu) || [];
  const session = { paused: false, index: 0, current: null };
  const chosenVoice = synth.getVoices().find((v) => v.voiceURI === voice.value);
  const rate = Number(byId('rate').value);
  const lang = chosenVoice?.lang || language.value;
  playback = session;
  function next() {
    if (playback !== session || session.paused) return;
    if (session.index === chunks.length) {
      playback = null;
      controls();
      status('Playback finished.');
      return;
    }
    const utterance = new SpeechSynthesisUtterance(chunks[session.index++]);
    session.current = utterance;
    utterance.lang = lang;
    utterance.rate = rate;
    if (chosenVoice) utterance.voice = chosenVoice;
    utterance.onend = () => {
      if (playback === session) {
        session.current = null;
        next();
      }
    };
    utterance.onerror = () => {
      if (playback === session) stopPlayback('Playback could not continue.');
    };
    synth.speak(utterance);
  }
  session.next = next;
  status('Reading aloud…');
  controls();
  next();
});
byId('pause-speech').addEventListener('click', () => {
  if (!playback) return;
  playback.paused = !playback.paused;
  if (playback.paused) {
    synth.pause();
    status('Playback paused.');
  } else {
    synth.resume();
    status('Reading aloud…');
    if (!playback.current) playback.next();
  }
  controls();
});
byId('stop-speech').addEventListener('click', () => stopPlayback('Playback stopped.'));
byId('copy').addEventListener('click', async () => {
  try {
    await navigator.clipboard.writeText(text.value);
    status('Transcript copied.');
  } catch {
    text.focus();
    text.select();
    status('Transcript selected. Use your device’s copy command.');
  }
});
byId('download').addEventListener('click', () => {
  const url = URL.createObjectURL(new Blob([text.value], { type: 'text/plain;charset=utf-8' }));
  const link = document.createElement('a');
  link.href = url;
  link.download = 'transcript.txt';
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
  status('Transcript download started.');
});
window.addEventListener('pagehide', () => {
  try {
    recognition?.abort();
  } catch {}
  stopPlayback();
});
