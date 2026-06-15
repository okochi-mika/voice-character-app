const SpeechRecognition = window.SpeechRecognition || window.webkitSpeechRecognition;
const app = document.getElementById("app");
const listenButton = document.getElementById("listenButton");
const stopButton = document.getElementById("stopButton");
const speakButton = document.getElementById("speakButton");
const micTestButton = document.getElementById("micTestButton");
const languageSelect = document.getElementById("languageSelect");
const moodSelect = document.getElementById("moodSelect");
const statusText = document.getElementById("statusText");
const replyText = document.getElementById("replyText");
const heardText = document.getElementById("heardText");
const historyList = document.getElementById("historyList");
const diagnosticText = document.getElementById("diagnosticText");
const deviceText = document.getElementById("deviceText");
const levelText = document.getElementById("levelText");
const meterFill = document.getElementById("meterFill");

let recognition;
let latestReply = "マイクボタンを押して話しかけてね。";
let isListening = false;
let micStream;
let audioContext;
let meterAnimationId;
let maxMicLevel = 0;

const replies = {
  friendly: [
    "うんうん、ちゃんと聞こえたよ。",
    "いいね。その言葉、しっかり受け取ったよ。",
    "話してくれてありがとう。もう少し聞かせて。"
  ],
  cheerful: [
    "ばっちり聞こえたよ。いい声だね。",
    "ナイス。次の言葉も待ってるよ。",
    "聞き取り成功。今の感じ、すごくいいね。"
  ],
  coach: [
    "聞き取れました。短く区切るとさらに認識しやすくなります。",
    "確認しました。次は少しゆっくり話してみましょう。",
    "良い入力です。続けて別のフレーズも試せます。"
  ]
};

function setMode(mode, status) {
  app.classList.remove("listening", "speaking", "thinking", "unsupported");
  if (mode) app.classList.add(mode);
  statusText.textContent = status;
}

function updateDiagnostics(message) {
  const protocolNote = window.location.protocol === "file:"
    ? " fileで開いています。音声認識は http://127.0.0.1 から開く方が安定します。"
    : "";
  const supportNote = SpeechRecognition ? "音声認識API: OK。" : "音声認識API: 未対応。";
  const micNote = navigator.mediaDevices?.getUserMedia ? "マイク確認: OK。" : "マイク確認: 未対応。";
  diagnosticText.textContent = `診断: ${supportNote} ${micNote}${protocolNote} ${message || ""}`.trim();
}

async function updateInputDeviceLabel() {
  if (!navigator.mediaDevices?.enumerateDevices) {
    deviceText.textContent = "入力: デバイス一覧を確認できません";
    return;
  }

  try {
    const devices = await navigator.mediaDevices.enumerateDevices();
    const inputs = devices.filter((device) => device.kind === "audioinput");
    if (!inputs.length) {
      deviceText.textContent = "入力: マイクが見つかりません";
      return;
    }

    const labels = inputs
      .map((device, index) => device.label || `マイク ${index + 1}`)
      .join(" / ");
    deviceText.textContent = `入力: ${labels}`;
  } catch (error) {
    deviceText.textContent = `入力: 確認できません (${error.name})`;
  }
}

function chooseReply(transcript) {
  const text = transcript.toLowerCase();
  if (text.includes("こんにちは") || text.includes("hello")) {
    return "こんにちは。会えてうれしいよ。";
  }
  if (text.includes("ありがとう") || text.includes("thank")) {
    return "こちらこそありがとう。声をかけてもらえると元気が出るよ。";
  }
  if (text.includes("名前") || text.includes("name")) {
    return "ぼくはVoice Buddy。声を聞くのが得意な相棒だよ。";
  }
  if (text.includes("天気") || text.includes("weather")) {
    return "天気の話だね。今日はどんな空に見える？";
  }

  const group = replies[moodSelect.value] || replies.friendly;
  return group[Math.floor(Math.random() * group.length)];
}

function addHistory(transcript) {
  if (historyList.firstElementChild && historyList.firstElementChild.textContent === "ここに会話が残ります") {
    historyList.innerHTML = "";
  }

  const item = document.createElement("li");
  item.textContent = transcript;
  historyList.prepend(item);

  while (historyList.children.length > 5) {
    historyList.lastElementChild.remove();
  }
}

function speak(text) {
  if (!("speechSynthesis" in window)) return;

  window.speechSynthesis.cancel();
  const utterance = new SpeechSynthesisUtterance(text);
  utterance.lang = languageSelect.value;
  utterance.rate = 1;
  utterance.pitch = moodSelect.value === "cheerful" ? 1.22 : 1.05;
  utterance.onstart = () => setMode("speaking", "返事しています");
  utterance.onend = () => setMode("", "準備できました");
  utterance.onerror = () => setMode("", "準備できました");
  window.speechSynthesis.speak(utterance);
}

function setupRecognition() {
  updateDiagnostics();
  updateInputDeviceLabel();

  if (!SpeechRecognition) {
    app.classList.add("unsupported");
    listenButton.disabled = true;
    statusText.textContent = "音声認識に未対応です";
    replyText.textContent = "ChromeまたはEdgeで、http://127.0.0.1 から開いて試してね。";
    return;
  }

  recognition = new SpeechRecognition();
  recognition.continuous = false;
  recognition.interimResults = true;
  recognition.maxAlternatives = 1;

  recognition.onstart = () => {
    isListening = true;
    heardText.textContent = "";
    setMode("listening", "聞いています");
    listenButton.textContent = "聞き取り中";
  };

  recognition.onresult = (event) => {
    let interim = "";
    let finalText = "";

    for (let i = event.resultIndex; i < event.results.length; i += 1) {
      const transcript = event.results[i][0].transcript.trim();
      if (event.results[i].isFinal) {
        finalText += transcript;
      } else {
        interim += transcript;
      }
    }

    if (interim) {
      heardText.textContent = `聞こえています: ${interim}`;
    }

    if (finalText) {
      setMode("thinking", "考えています");
      heardText.textContent = `あなた: ${finalText}`;
      latestReply = chooseReply(finalText);
      replyText.textContent = latestReply;
      addHistory(finalText);
      window.setTimeout(() => speak(latestReply), 420);
    }
  };

  recognition.onerror = (event) => {
    isListening = false;
    const errorMessages = {
      "not-allowed": "マイクの使用が許可されていません",
      "service-not-allowed": "Chromeの音声認識サービスを使えません",
      "audio-capture": "マイク入力を取得できません",
      "network": "音声認識サービスに接続できません",
      "no-speech": "声が検出されませんでした"
    };
    const replyMessages = {
      "not-allowed": "Chromeのアドレスバー左の設定、またはmacOSのシステム設定でマイク許可をオンにしてね。",
      "service-not-allowed": "fileではなく http://127.0.0.1 から開いて、Chromeで試してね。",
      "audio-capture": "MacBook Airの内蔵マイクがChromeに許可されているか確認してね。",
      "network": "Chromeの音声認識は通信が必要なことがあります。ネット接続を確認してね。",
      "no-speech": "声が小さいか、入力先が違うかもしれません。マイク入力テストを押して確認してね。"
    };
    const message = errorMessages[event.error] || "うまく聞き取れませんでした";
    replyText.textContent = replyMessages[event.error] || "もう一度、短めに話しかけてみてね。";
    updateDiagnostics(`音声認識エラー: ${event.error}`);
    setMode("", message);
    listenButton.innerHTML = micLabel();
  };

  recognition.onend = () => {
    isListening = false;
    listenButton.innerHTML = micLabel();
    if (!window.speechSynthesis.speaking && !app.classList.contains("speaking")) {
      setMode("", "準備できました");
    }
  };
}

async function testMicrophone() {
  if (!navigator.mediaDevices?.getUserMedia) {
    updateDiagnostics("このブラウザではマイク入力テストが使えません。");
    replyText.textContent = "Chromeで開いて、http://127.0.0.1 から試してね。";
    return;
  }

  try {
    window.cancelAnimationFrame(meterAnimationId);
    micStream?.getTracks().forEach((track) => track.stop());
    audioContext?.close();

    micStream = await navigator.mediaDevices.getUserMedia({ audio: true });
    audioContext = new AudioContext();
    await audioContext.resume();
    const source = audioContext.createMediaStreamSource(micStream);
    const analyser = audioContext.createAnalyser();
    analyser.fftSize = 1024;
    analyser.smoothingTimeConstant = 0.55;
    const data = new Uint8Array(analyser.fftSize);
    source.connect(analyser);
    maxMicLevel = 0;

    updateDiagnostics("マイク許可OK。声を出すとメーターが動きます。");
    updateInputDeviceLabel();
    levelText.textContent = "音量: 測定中 0%";
    replyText.textContent = "マイク入力テスト中です。声を出してメーターが動くか見てね。";

    const tick = () => {
      analyser.getByteTimeDomainData(data);
      let total = 0;
      let peak = 0;
      for (const value of data) {
        const centered = value - 128;
        total += centered * centered;
        peak = Math.max(peak, Math.abs(centered));
      }
      const rms = Math.sqrt(total / data.length);
      const volume = Math.min(100, Math.max(rms * 18, peak * 3));
      maxMicLevel = Math.max(maxMicLevel, volume);
      meterFill.style.width = `${volume}%`;
      levelText.textContent = `音量: 現在 ${Math.round(volume)}% / 最大 ${Math.round(maxMicLevel)}%`;
      meterAnimationId = window.requestAnimationFrame(tick);
    };

    tick();

    window.setTimeout(() => {
      window.cancelAnimationFrame(meterAnimationId);
      micStream?.getTracks().forEach((track) => track.stop());
      meterFill.style.width = "0%";
      levelText.textContent = `音量: テスト最大 ${Math.round(maxMicLevel)}%`;
      updateDiagnostics(maxMicLevel >= 3
        ? "マイク入力テスト完了。マイク自体は使えています。"
        : "マイク入力テスト完了。音量がほぼ0です。ChromeかmacOSの入力設定を確認してください。");
    }, 7000);
  } catch (error) {
    const denied = error.name === "NotAllowedError" || error.name === "SecurityError";
    updateDiagnostics(`マイク入力テスト失敗: ${error.name}`);
    levelText.textContent = "音量: 測定できません";
    replyText.textContent = denied
      ? "ChromeまたはmacOSでマイクが許可されていません。Chromeのマイク許可をオンにしてね。"
      : "マイクを取得できませんでした。入力デバイスの設定を確認してね。";
  }
}

function micLabel() {
  return `
    <svg class="icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
      <path d="M12 2a3 3 0 0 0-3 3v7a3 3 0 0 0 6 0V5a3 3 0 0 0-3-3Z"></path>
      <path d="M19 10v2a7 7 0 0 1-14 0v-2"></path>
      <path d="M12 19v3"></path>
    </svg>
    聞き取り開始
  `;
}

listenButton.addEventListener("click", () => {
  if (!recognition || isListening) return;
  window.speechSynthesis.cancel();
  recognition.lang = languageSelect.value;
  recognition.start();
});

stopButton.addEventListener("click", () => {
  if (recognition && isListening) {
    recognition.stop();
  }
  window.speechSynthesis.cancel();
  setMode("", "停止しました");
});

speakButton.addEventListener("click", () => {
  speak(latestReply);
});

micTestButton.addEventListener("click", () => {
  testMicrophone();
});

languageSelect.addEventListener("change", () => {
  if (recognition && isListening) {
    recognition.stop();
  }
  setMode("", "言語を切り替えました");
});

moodSelect.addEventListener("change", () => {
  setMode("speaking", "性格を切り替えました");
  latestReply = moodSelect.value === "cheerful"
    ? "元気モードになったよ。どんどん話しかけて。"
    : moodSelect.value === "coach"
      ? "コーチモードです。落ち着いて練習しましょう。"
      : "やさしいモードだよ。ゆっくり聞くね。";
  replyText.textContent = latestReply;
  window.setTimeout(() => setMode("", "準備できました"), 700);
});

setupRecognition();