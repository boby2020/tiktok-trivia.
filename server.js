const express = require('express');
const http = require('http');
const { Server } = require('socket.io');
const { WebcastPushConnection } = require('tiktok-live-connector');
const { GoogleGenerativeAI } = require('@google/generative-ai');
const { EdgeTTS } = require('node-edge-tts');
const fs = require('fs');
const path = require('path');

const app = express();
const server = http.createServer(app);
const io = new Server(server);

// Servim interfata web din folderul 'public'
app.use(express.static(path.join(__dirname, 'public')));

// Configurare Gemini AI (cheia se pune in setarile serverului - Environment Variables)
const genAI = new GoogleGenerativeAI(process.env.GEMINI_API_KEY);
const model = genAI.getGenerativeModel({
    model: "gemini-2.5-flash",
    systemInstruction: "Ești LuzAI, o prezentatoare virtuală carismatică, glumeață și prietenoasă pe un live de TikTok în limba română. Răspunde scurt (maxim 2 propoziții), natural, cu energie bună și folosește numele persoanei care îți scrie. Nu folosi emoji-uri sau simboluri ciudate în text, pentru că textul va fi citit cu voce tare."
});

// Configurare voce in limba romana (Gratuit)
const tts = new EdgeTTS({
    voice: 'ro-RO-AlinaNeural', // Voce feminina naturala in romana (poti schimba in 'ro-RO-EmilNeural' pentru voce masculina)
    lang: 'ro-RO',
    outputFormat: 'audio-24khz-48kbitrate-mono-mp3'
});

let tiktokConnection = null;
let isSpeaking = false;
const messageQueue = [];

// Functie care proceseaza coada de mesaje pe rand (ca sa nu vorbeasca peste ea insasi)
async function processQueue() {
    if (isSpeaking || messageQueue.length === 0) return;
    isSpeaking = true;

    const item = messageQueue.shift();

    try {
        // 1. Generam raspunsul cu Gemini
        const result = await model.generateContent(item.prompt);
        const replyText = result.response.text().trim();

        // 2. Generam fisierul audio in limba romana
        const audioPath = path.join(__dirname, 'public', 'reply.mp3');
        await tts.ttsPromise(replyText, audioPath);

        // Citim fisierul audio si il trimitem catre telefon
        const audioBuffer = fs.readFileSync(audioPath);
        const audioBase64 = audioBuffer.toString('base64');

        io.emit('avatar-speak', {
            user: item.user,
            comment: item.originalText,
            reply: replyText,
            audio: `data:audio/mp3;base64,${audioBase64}`
        });

    } catch (error) {
        console.error('Eroare la generare raspuns:', error);
        isSpeaking = false;
        processQueue();
    }
}

io.on('connection', (socket) => {
    console.log('Telefon conectat la server!');

    // Cand apesi pe butonul "Conecteaza la Live" de pe telefon
    socket.on('connect-tiktok', (username) => {
        if (tiktokConnection) {
            tiktokConnection.disconnect();
        }

        const cleanUsername = username.replace('@', '').trim();
        tiktokConnection = new WebcastPushConnection(cleanUsername);

        tiktokConnection.connect()
            .then(state => {
                socket.emit('status', `Conectat la live-ul lui @${cleanUsername}!`);
            })
            .catch(err => {
                socket.emit('status', `Eroare: Nu am găsit un live activ pentru @${cleanUsername}.`);
            });

        // Cand cineva scrie in chat
        tiktokConnection.on('chat', data => {
            // Pastram maxim 5 mesaje in coada ca sa fie raspunsurile rapide
            if (messageQueue.length < 5) {
                messageQueue.push({
                    user: data.nickname,
                    originalText: data.comment,
                    prompt: `Utilizatorul "${data.nickname}" a scris în chat: "${data.comment}". Răspunde-i!`
                });
                processQueue();
            }
        });

        // Cand cineva trimite un cadou
        tiktokConnection.on('gift', data => {
            if (data.giftType === 1 && !data.repeatEnd) return; // Asteptam finalul combo-ului
            messageQueue.unshift({ // Cadourile au prioritate!
                user: data.nickname,
                originalText: `A trimis cadoul: ${data.giftName} x${data.repeatCount}`,
                prompt: `Utilizatorul "${data.nickname}" tocmai ți-a trimis ${data.repeatCount}x "${data.giftName}" pe TikTok Live! Mulțumește-i cu entuziasm!`
            });
            processQueue();
        });
    });

    // Telefonul anunta serverul ca a terminat de redat sunetul
    socket.on('finished-speaking', () => {
        isSpeaking = false;
        processQueue();
    });

    // Buton de test (ca sa testezi fara sa fii inca live)
    socket.on('test-message', (text) => {
        messageQueue.push({
            user: 'Test',
            originalText: text,
            prompt: `Un spectator a scris: "${text}". Răspunde-i!`
        });
        processQueue();
    });
});

const PORT = process.env.PORT || 3000;
server.listen(PORT, () => {
    console.log(`Serverul rulează pe portul ${PORT}`);
});
