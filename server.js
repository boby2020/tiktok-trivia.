const express = require('express');
const http = require('http');
const { Server } = require('socket.io');
const { GoogleGenerativeAI } = require('@google/generative-ai');
const { EdgeTTS } = require('node-edge-tts');
const fs = require('fs');
const path = require('path');

const app = express();
const server = http.createServer(app);
const io = new Server(server);

app.use(express.static(path.join(__dirname, 'public')));

const genAI = new GoogleGenerativeAI(process.env.GEMINI_API_KEY);
const model = genAI.getGenerativeModel({
    model: "gemini-2.5-flash",
    systemInstruction: "Ești LuzAI, o prezentatoare virtuală carismatică și prietenoasă pe un live de TikTok în limba română. Răspunde scurt (maxim 1-2 propoziții), natural și cu energie bună, folosind și numele persoanei care îți scrie."
});

const tts = new EdgeTTS({
    voice: 'ro-RO-AlinaNeural',
    lang: 'ro-RO',
    outputFormat: 'audio-24khz-48kbitrate-mono-mp3'
});

let isSpeaking = false;
const messageQueue = [];

async function processQueue() {
    if (isSpeaking || messageQueue.length === 0) return;
    isSpeaking = true;

    const item = messageQueue.shift();

    try {
        const result = await model.generateContent(item.prompt);
        const replyText = result.response.text().trim();

        const audioPath = path.join(__dirname, 'public', 'reply.mp3');
        await tts.ttsPromise(replyText, audioPath);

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
    console.log('Telefonul s-a conectat la server.');

    // Primeste comentariul si genereaza raspunsul vocal automat
    socket.on('tiktok-comment', (data) => {
        if (!data.text) return;
        messageQueue.push({
            user: data.user || 'Spectator',
            originalText: data.text,
            prompt: `Utilizatorul "${data.user || 'Spectator'}" a scris în chat: "${data.text}". Răspunde-i direct!`
        });
        processQueue();
    });

    socket.on('finished-speaking', () => {
        isSpeaking = false;
        processQueue();
    });
});

const PORT = process.env.PORT || 3000;
server.listen(PORT, () => {
    console.log(`Serverul rulează pe portul ${PORT}`);
});
