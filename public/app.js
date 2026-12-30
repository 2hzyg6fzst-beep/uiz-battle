const tg = window.Telegram?.WebApp;
tg?.ready(); tg?.expand();
const socket = io();
const $ = id => document.getElementById(id);
let room = null, isHost = false, answered = false, timerInterval = null;

function show(id) { ["home","lobby","game","results"].forEach(x => $(x).classList.toggle("hidden", x !== id)); }
function name() { return $("playerName").value.trim() || tg?.initDataUnsafe?.user?.first_name || "Player"; }
function toast(msg) { $("toast").textContent = msg; $("toast").classList.add("show"); setTimeout(()=>$("toast").classList.remove("show"),2200); }
$("createBtn").onclick = () => socket.emit("room:create", {name:name()});
$("joinBtn").onclick = () => socket.emit("room:join", {name:name(), code:$("roomCode").value.trim().toUpperCase()});
$("copyCode").onclick = async () => { try { await navigator.clipboard.writeText(room.code); toast("Room code copied!"); } catch { toast("Room code: "+room.code); } };
$("startBtn").onclick = () => socket.emit("game:start");
$("playAgain").onclick = () => { location.reload(); };

socket.on("room:joined", data => { room=data; show("lobby"); $("codeText").textContent=data.code; });
socket.on("room:update", data => {
  room=data; isHost=data.players.find(p=>p.id===socket.id)?.isHost || false;
  $("codeText").textContent=data.code; $("playerCount").textContent=`${data.players.length}/8`;
  $("players").innerHTML=data.players.map(p=>`<div class="player"><span>${escapeHtml(p.name)} ${p.isHost?"👑":""}</span><small>${p.score} pts</small></div>`).join("");
  $("startBtn").disabled=!isHost || data.players.length<2 || data.status!=="waiting";
  $("startBtn").textContent=data.players.length<2?"Waiting for players…":"Start battle →";
  renderMini(data.players);
});
socket.on("game:question", data => {
  show("game"); answered=false; $("answerStatus").textContent="Choose your answer"; $("questionCount").textContent=`QUESTION ${data.index+1}/${data.total}`;
  $("progressBar").style.width=`${(data.index+1)/data.total*100}%`; $("questionText").textContent=data.question;
  $("options").innerHTML=data.options.map((o,i)=>`<button class="option" data-index="${i}">${["A","B","C","D"][i]}　${escapeHtml(o)}</button>`).join("");
  document.querySelectorAll(".option").forEach(btn=>btn.onclick=()=>submit(Number(btn.dataset.index)));
  let left=data.seconds; $("timer").textContent=left; clearInterval(timerInterval);
  timerInterval=setInterval(()=>{left=Math.max(0,left-1);$("timer").textContent=left;if(!left)clearInterval(timerInterval);},1000);
});
function submit(choice) {
  if(answered)return; answered=true;
  document.querySelectorAll(".option").forEach(b=>b.disabled=true);
  document.querySelector(`[data-index="${choice}"]`)?.classList.add("selected");
  $("answerStatus").textContent="Answer locked in. Waiting for others…";
  socket.emit("answer:submit",{choice});
}
socket.on("answer:progress",d=>$("answerStatus").textContent=`${d.answered}/${d.total} players answered`);
socket.on("game:reveal",d=>{
  clearInterval(timerInterval);
  document.querySelectorAll(".option").forEach((b,i)=>{b.disabled=true;if(i===d.correct)b.classList.add("correct");else if(b.classList.contains("selected"))b.classList.add("wrong");});
  $("answerStatus").textContent="Answer revealed · Next question loading…"; renderMini(d.leaderboard);
});
socket.on("game:finished",d=>{show("results");$("finalBoard").innerHTML=d.leaderboard.map((p,i)=>`<div class="rank"><span class="rank-num">#${i+1}</span><span class="rank-name">${escapeHtml(p.name)} ${i===0?"🏆":""}</span><span class="rank-score">${p.score} pts</span></div>`).join("");});
socket.on("error:message",toast);
function renderMini(players){$("miniScores").innerHTML=(players||[]).sort((a,b)=>b.score-a.score).map(p=>`<span class="score-chip">${escapeHtml(p.name)} · ${p.score}</span>`).join("");}
function escapeHtml(s){return String(s).replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));}
