const express = require("express");
const http = require("http");
const { Server } = require("socket.io");

const app = express();
const server = http.createServer(app);
const io = new Server(server);
const PORT = process.env.PORT || 3000;

app.use(express.static("public"));

const questions = [
  { q: "Which planet is known as the Red Planet?", a: ["Venus", "Mars", "Jupiter", "Mercury"], correct: 1 },
  { q: "How many sides does a hexagon have?", a: ["Five", "Six", "Seven", "Eight"], correct: 1 },
  { q: "What is the largest ocean on Earth?", a: ["Atlantic", "Indian", "Arctic", "Pacific"], correct: 3 },
  { q: "Which language runs in a web browser?", a: ["Java", "C", "JavaScript", "Python"], correct: 2 },
  { q: "What is 9 × 7?", a: ["56", "63", "72", "67"], correct: 1 },
  { q: "Which animal is a mammal?", a: ["Shark", "Dolphin", "Trout", "Octopus"], correct: 1 },
  { q: "What is the chemical symbol for water?", a: ["CO2", "O2", "H2O", "NaCl"], correct: 2 },
  { q: "How many minutes are in one hour?", a: [" venido", "30", "60", "100"], correct: 2 },
  { q: "Which continent is Egypt in?", a: ["Asia", "Africa", "Europe", "South America"], correct: 1 },
  { q: "What is the opposite of 'ancient'?", a: ["Old", "Historic", "Modern", "Past"], correct: 2 }
];

const rooms = new Map();
const alphabet = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
const makeCode = () => Array.from({length: 5}, () => alphabet[Math.floor(Math.random()*alphabet.length)]).join("");

function publicRoom(room) {
  return {
    code: room.code,
    players: [...room.players.values()].map(p => ({ id: p.id, name: p.name, score: p.score, isHost: p.isHost })),
    status: room.status,
    questionIndex: room.questionIndex
  };
}
function broadcast(room) { io.to(room.code).emit("room:update", publicRoom(room)); }

io.on("connection", socket => {
  socket.on("room:create", ({name}) => {
    let code; do { code = makeCode(); } while (rooms.has(code));
    const player = { id: socket.id, name: safeName(name), score: 0, isHost: true };
    const room = { code, host: socket.id, players: new Map([[socket.id, player]]), status: "waiting", questionIndex: -1, answers: new Map(), timer: null };
    rooms.set(code, room); socket.join(code); socket.data.room = code;
    socket.emit("room:joined", publicRoom(room)); broadcast(room);
  });

  socket.on("room:join", ({code, name}) => {
    const room = rooms.get(String(code || "").toUpperCase());
    if (!room) return socket.emit("error:message", "Room not found. Check the code.");
    if (room.status !== "waiting") return socket.emit("error:message", "This game has already started.");
    if (room.players.size >= 8) return socket.emit("error:message", "Room is full (maximum 8 players).");
    const player = { id: socket.id, name: safeName(name), score: 0, isHost: false };
    room.players.set(socket.id, player); socket.join(room.code); socket.data.room = room.code;
    socket.emit("room:joined", publicRoom(room)); broadcast(room);
  });

  socket.on("game:start", () => {
    const room = rooms.get(socket.data.room);
    if (!room || room.host !== socket.id || room.status !== "waiting" || room.players.size < 2) return;
    room.status = "playing"; room.questionIndex = 0; room.answers.clear();
    sendQuestion(room);
  });

  socket.on("answer:submit", ({choice}) => {
    const room = rooms.get(socket.data.room);
    if (!room || room.status !== "playing" || room.answers.has(socket.id)) return;
    const q = questions[room.questionIndex];
    if (!q || !Number.isInteger(choice) || choice < 0 || choice > 3) return;
    const correct = choice === q.correct;
    const elapsed = Date.now() - room.questionStartedAt;
    const timeBonus = Math.max(0, Math.floor((15000 - elapsed) / 1000));
    const player = room.players.get(socket.id);
    if (correct && player) player.score += 100 + timeBonus;
    room.answers.set(socket.id, { choice, correct });
    io.to(room.code).emit("answer:progress", { answered: room.answers.size, total: room.players.size });
    if (room.answers.size === room.players.size) finishQuestion(room);
  });

  socket.on("disconnect", () => {
    const code = socket.data.room, room = rooms.get(code);
    if (!room) return;
    room.players.delete(socket.id); room.answers.delete(socket.id);
    if (!room.players.size) { clearTimeout(room.timer); rooms.delete(code); return; }
    if (room.host === socket.id) {
      room.host = room.players.keys().next().value;
      room.players.get(room.host).isHost = true;
    }
    if (room.status === "playing" && room.answers.size >= room.players.size) finishQuestion(room);
    broadcast(room);
  });
});

function sendQuestion(room) {
  const q = questions[room.questionIndex];
  room.answers.clear(); room.questionStartedAt = Date.now();
  io.to(room.code).emit("game:question", { index: room.questionIndex, total: questions.length, question: q.q, options: q.a, seconds: 15 });
  clearTimeout(room.timer);
  room.timer = setTimeout(() => finishQuestion(room), 15000);
}
function finishQuestion(room) {
  if (room.status !== "playing") return;
  clearTimeout(room.timer);
  const q = questions[room.questionIndex];
  io.to(room.code).emit("game:reveal", { correct: q.correct, leaderboard: publicRoom(room).players.sort((a,b) => b.score-a.score) });
  setTimeout(() => {
    if (!rooms.has(room.code)) return;
    room.questionIndex++;
    if (room.questionIndex >= questions.length) {
      room.status = "finished";
      io.to(room.code).emit("game:finished", { leaderboard: publicRoom(room).players.sort((a,b) => b.score-a.score) });
      broadcast(room);
    } else sendQuestion(room);
  }, 2500);
}
function safeName(value) {
  return String(value || "Player").replace(/[<>]/g, "").trim().slice(0, 20) || "Player";
}
server.listen(PORT, () => console.log(`Quiz Battle running on port ${PORT}`));
