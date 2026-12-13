(function () {
  // Pune aici adresa serverului tău de pe Render, urmată de /chat
  // Exemplu: "https://mos-craciun-server.onrender.com/chat"
  const AI_ENDPOINT_URL = "";

  const bgPhoto = document.getElementById("bgPhoto");
  const avatarPhoto = document.getElementById("avatarPhoto");
  const fileInput = document.getElementById("fileInput");
  const ringScreen = document.getElementById("ringScreen");
  const statusMsg = document.getElementById("statusMsg");
  const timerLabel = document.getElementById("timerLabel");
  const btnMic = document.getElementById("btnMic");

  let conversationHistory = [];
  let lastText = "Bună ziua! Mă bucur să te văd. Eu sunt Moș Crăciun. Cum te cheamă?";
  let timerId = null;
  let secs = 0;
  let currentAudio = null;

  try {
    const saved = localStorage.getItem("santa_img_v1");
    if (saved) {
      bgPhoto.src = saved;
      avatarPhoto.src = saved;
    }
  } catch (e) {}

  let fallbackUsed = false;
  function onImgErr() {
    if (!fallbackUsed) {
      fallbackUsed = true;
      bgPhoto.src = "325.jpg";
      avatarPhoto.src = "325.jpg";
    }
  }
  bgPhoto.onerror = onImgErr;
  avatarPhoto.onerror = onImgErr;

  document.getElementById("btnPickPhoto").onclick = function () {
    fileInput.click();
  };

  fileInput.onchange = function (ev) {
    const f = ev.target.files && ev.target.files[0];
    if (!f) return;
    const reader = new FileReader();
    reader.onload = function (e) {
      bgPhoto.src = e.target.result;
      avatarPhoto.src = e.target.result;
      try {
        localStorage.setItem("santa_img_v1", e.target.result);
      } catch (err) {}
    };
    reader.readAsDataURL(f);
  };

  function stopSpeech() {
    try {
      if ("speechSynthesis" in window) window.speechSynthesis.cancel();
    } catch (e) {}
    if (currentAudio) {
      try {
        currentAudio.pause();
        currentAudio.src = "";
      } catch (e) {}
      currentAudio = null;
    }
    bgPhoto.classList.remove("talking");
  }

  function speak(text, audioUrl) {
    if (!text) return;
    lastText = text;
    statusMsg.textContent = text;
    stopSpeech();
    bgPhoto.classList.add("talking");

    const finish = function () {
      bgPhoto.classList.remove("talking");
    };

    const playDeviceVoice = function () {
      if ("speechSynthesis" in window) {
        try {
          const u = new SpeechSynthesisUtterance(text);
          u.lang = "ro-RO";
          u.pitch = 0.72;
          u.rate = 0.86;
          const voices = window.speechSynthesis.getVoices ? window.speechSynthesis.getVoices() : [];
          const ro = voices.find((v) => v.lang && v.lang.toLowerCase().indexOf("ro") === 0);
          if (ro) u.voice = ro;
          u.onend = finish;
          u.onerror = finish;
          window.speechSynthesis.speak(u);
          return;
        } catch (e) {}
      }
      finish();
    };

    if (audioUrl) {
      const audio = new Audio(audioUrl);
      currentAudio = audio;
      audio.onended = finish;
      audio.onerror = playDeviceVoice;
      const p = audio.play();
      if (p && p.catch) p.catch(playDeviceVoice);
    } else {
      playDeviceVoice();
    }
  }

  function ringSound() {
    try {
      const Ctx = window.AudioContext || window.webkitAudioContext;
      if (!Ctx) return;
      const ctx = new Ctx();
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = "sine";
      osc.frequency.value = 587.33;
      gain.gain.setValueAtTime(0.18, ctx.currentTime);
      gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.35);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start();
      osc.stop(ctx.currentTime + 0.35);
    } catch (e) {}
  }

  document.getElementById("btnRingSound").onclick = ringSound;
  document.getElementById("btnTestVoice").onclick = function () {
    ringSound();
    speak("Bună ziua! Mă bucur că ne auzim. Hai să stăm liniștiți de vorbă.");
  };

  document.getElementById("btnAnswer").onclick = function () {
    ringSound();
    ringScreen.classList.add("hidden");
    conversationHistory = [{ role: "assistant", content: lastText }];
    secs = 0;
    clearInterval(timerId);
    timerId = setInterval(function () {
      secs++;
      const m = String(Math.floor(secs / 60)).padStart(2, "0");
      const s = String(secs % 60).padStart(2, "0");
      timerLabel.textContent = m + ":" + s + " • Apel activ";
    }, 1000);

    try {
      if (navigator.mediaDevices && navigator.mediaDevices.getUserMedia) {
        navigator.mediaDevices
          .getUserMedia({ video: { facingMode: "user" }, audio: false })
          .then(function (stream) {
            const v = document.getElementById("camVideo");
            v.srcObject = stream;
            document.getElementById("camLabel").style.display = "none";
          })
          .catch(function () {});
      }
    } catch (e) {}

    speak(lastText);
  };

  async function askSantaAI(childMessage) {
    conversationHistory.push({ role: "user", content: childMessage });
    statusMsg.textContent = "Moș Crăciun se gândește...";

    if (!AI_ENDPOINT_URL) {
      const fallbackReply =
        "Am auzit ce ai spus. Ca să răspund liber la orice întrebare, pune adresa serverului de pe Render în AI_ENDPOINT_URL.";
      conversationHistory.push({ role: "assistant", content: fallbackReply });
      speak(fallbackReply);
      return;
    }

    try {
      const res = await fetch(AI_ENDPOINT_URL, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          message: childMessage,
          history: conversationHistory,
        }),
      });
      const data = await res.json();
      const reply = data && data.reply ? data.reply : "Te ascult cu drag. Mai spune-mi o dată.";
      conversationHistory.push({ role: "assistant", content: reply });
      speak(reply, data && data.audioUrl ? data.audioUrl : "");
    } catch (err) {
      speak("A apărut o mică întrerupere de conexiune. Mai încearcă o dată.");
    }
  }

  document.getElementById("btnRepeat").onclick = function () {
    speak(lastText);
  };

  document.getElementById("btnHangup").onclick = function () {
    stopSpeech();
    clearInterval(timerId);
    ringScreen.classList.remove("hidden");
  };

  const Rec = window.SpeechRecognition || window.webkitSpeechRecognition;
  let rec = null;
  if (Rec) {
    try {
      rec = new Rec();
      rec.lang = "ro-RO";
      rec.interimResults = false;
      rec.onstart = function () {
        btnMic.classList.add("active");
        statusMsg.textContent = "Te ascult... Vorbește liniștit.";
      };
      rec.onend = function () {
        btnMic.classList.remove("active");
      };
      rec.onresult = function (e) {
        const said = (e.results[0] && e.results[0][0] && e.results[0][0].transcript) || "";
        if (said) askSantaAI(said);
      };
      rec.onerror = function () {
        btnMic.classList.remove("active");
        statusMsg.textContent = "Nu s-a auzit clar. Apasă pe microfon și mai încearcă.";
      };
    } catch (e) {}
  }

  btnMic.onclick = function () {
    stopSpeech();
    if (!rec) {
      speak("Microfonul nu este disponibil aici.");
      return;
    }
    try {
      rec.start();
    } catch (e) {
      try {
        rec.stop();
      } catch (_) {}
    }
  };
})();
