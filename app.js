import { initializeApp } from "https://www.gstatic.com/firebasejs/10.14.1/firebase-app.js";
import { getAuth, signInAnonymously } from "https://www.gstatic.com/firebasejs/10.14.1/firebase-auth.js";
import { getFirestore, collection, doc, getDoc, setDoc, deleteDoc, addDoc, onSnapshot, query, where, serverTimestamp, Timestamp }
  from "https://www.gstatic.com/firebasejs/10.14.1/firebase-firestore.js";
import { firebaseConfig, iceServers } from "./firebase-config.js";

const MAX = 4, DAY = 864e5, COLORS = ["a1", "a2", "a3", "a4"];
const $ = s => document.querySelector(s);
const show = id => ["#landing", "#pre", "#wait", "#room"].forEach(s => $(s).classList.toggle("hide", s !== id));
const toast = t => { const e = $("#toast"); e.textContent = t; e.classList.add("on"); setTimeout(() => e.classList.remove("on"), 2200); };
const exp = ms => Timestamp.fromMillis(Date.now() + ms);
const sha = async s => [...new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(s)))].map(b => b.toString(16).padStart(2, "0")).join("");
const newId = () => {
  const c = "abcdefghjkmnpqrstuvwxyz23456789"; let s = "";
  crypto.getRandomValues(new Uint8Array(10)).forEach(n => s += c[n % c.length]);
  return `${s.slice(0, 3)}-${s.slice(3, 7)}-${s.slice(7)}`;
};
const ID_RE = /[a-z0-9]{3}-[a-z0-9]{4}-[a-z0-9]{3}/;
const roomId = location.hash.slice(1);
const explain = e =>
  e.name === "NotAllowedError" ? "マイクが許可されていません。ブラウザの設定で許可してください。" :
  e.name === "NotFoundError" ? "マイクが見つかりません。" :
  e.message === "full" ? "このルームは満員です（最大4人）。" :
  e.message === "denied" ? "ホストに参加を断られました。" :
  e.code === "permission-denied" ? "パスワードが違うか、入室が許可されていません。" : "接続できませんでした：" + (e.message || e);
const fail = (e, s) => { show("#pre"); $("#preMsg").textContent = explain(e) + (s ? ` [${s}で拒否: ${e.code || e.message}]` : ""); };

let db, auth, me, room, local, name, ph = "", stage = "";
const sub = (c, id) => doc(db, "rooms", roomId, c, id);

// ---- 音声デバイスの設定（マイク・スピーカー）----
const audios = new Set(); let sendMic = null, preview = null, lvStop = null;
const canSink = "setSinkId" in HTMLMediaElement.prototype;
const getMic = id => navigator.mediaDevices.getUserMedia({ audio: { deviceId: id ? { exact: id } : undefined, echoCancellation: true, noiseSuppression: true, autoGainControl: true } })
  .catch(e => { if (id && e.name === "OverconstrainedError") { localStorage.removeItem("micId"); return getMic(""); } throw e; });
const applySink = () => { const id = localStorage.getItem("spkId") || ""; if (canSink) audios.forEach(a => a.setSinkId(id).catch(() => { })); };
async function changeMic(id) {
  const s = await getMic(id), t = s.getAudioTracks()[0];
  t.onended = () => local && changeMic("").catch(() => { });
  if (local) {
    t.enabled = local.getAudioTracks()[0].enabled;
    local.getTracks().forEach(x => { x.onended = null; x.stop(); });
    local = s; sendMic?.(t);
  } else { preview?.getTracks().forEach(x => x.stop()); preview = s; }
  startLevel(s);
}
async function fillDevices() {
  const list = await navigator.mediaDevices.enumerateDevices(), s = local || preview;
  const fillSel = (sel, kind, selected, label) => sel.replaceChildren(...list.filter(d => d.kind === kind)
    .map((d, i) => new Option(d.label || `${label} ${i + 1}`, d.deviceId, false, d.deviceId === selected)));
  fillSel($("#micSel"), "audioinput", s?.getAudioTracks()[0]?.getSettings().deviceId, "マイク");
  fillSel($("#spkSel"), "audiooutput", localStorage.getItem("spkId") || "default", "スピーカー");
}
function startLevel(stream) {
  lvStop?.();
  const ctx = new AudioContext(), an = ctx.createAnalyser(); an.fftSize = 256;
  ctx.createMediaStreamSource(stream).connect(an);
  const buf = new Uint8Array(an.fftSize); let on = true;
  (function tick() {
    if (!on) return;
    an.getByteTimeDomainData(buf); let m = 0; for (const v of buf) m = Math.max(m, Math.abs(v - 128));
    $("#lvl").style.width = Math.min(100, m * 2.2) + "%"; requestAnimationFrame(tick);
  })();
  lvStop = () => { on = false; ctx.close(); lvStop = null; };
}
async function openDev() {
  $("#devMsg").textContent = "";
  $("#spkRow").classList.toggle("hide", !canSink); $("#spkNote").classList.toggle("hide", canSink);
  try { if (!local && !preview) preview = await getMic(localStorage.getItem("micId") || ""); }
  catch (e) { $("#devMsg").textContent = explain(e); }
  await fillDevices();
  const s = local || preview; if (s) startLevel(s);
  $("#dev").showModal();
}
$("#devBtn").onclick = $("#devBtn2").onclick = openDev;
$("#micSel").onchange = async e => {
  localStorage.setItem("micId", e.target.value);
  try { await changeMic(e.target.value); } catch (err) { $("#devMsg").textContent = explain(err); }
};
$("#spkSel").onchange = e => { localStorage.setItem("spkId", e.target.value); applySink(); };
$("#spkTest").onclick = async () => {
  const ctx = new AudioContext(), o = ctx.createOscillator(), g = ctx.createGain(), d = ctx.createMediaStreamDestination();
  o.frequency.value = 660; g.gain.value = 0.2; o.connect(g); g.connect(d);
  const a = new Audio(); a.srcObject = d.stream;
  try { await a.setSinkId(localStorage.getItem("spkId") || ""); } catch { }
  await a.play(); o.start(); setTimeout(() => { o.stop(); ctx.close(); a.pause(); }, 700);
};
$("#dev").onclose = () => { lvStop?.(); preview?.getTracks().forEach(x => x.stop()); preview = null; };
navigator.mediaDevices?.addEventListener?.("devicechange", () => $("#dev").open && fillDevices());

addEventListener("hashchange", () => location.reload());
$("#start").onclick = () => { const id = newId(); sessionStorage.setItem("new", id); location.hash = id; };
$("#joinForm").onsubmit = e => {
  e.preventDefault();
  const m = $("#code").value.trim().toLowerCase().match(ID_RE);
  if (m) location.hash = m[0]; else toast("ルームコードが正しくありません");
};
if (!roomId) show("#landing");
else if (!ID_RE.test(roomId)) location.hash = "";
else prepare();


async function prepare() {
  show("#pre"); $("#name").value = localStorage.getItem("name") || "";
  try {
    const app = initializeApp(firebaseConfig); auth = getAuth(app); db = getFirestore(app);
    await signInAnonymously(auth); me = auth.currentUser.uid;
    room = (await getDoc(doc(db, "rooms", roomId))).data() || null;
  } catch (e) {
    console.error("Firebase接続エラー:", e);
    $("#enter").disabled = true;
    const hint = {
      "auth/operation-not-allowed": "（Authenticationで「匿名」が有効になっていません）",
      "auth/unauthorized-domain": "（承認済みドメインにこのサイトのドメインがありません）",
      "auth/api-key-not-valid.-please-pass-a-valid-api-key.": "（firebase-config.js のapiKeyが正しくありません）",
      "auth/invalid-api-key": "（firebase-config.js のapiKeyが正しくありません）",
      "permission-denied": "（Firestoreのルールが公開されていません）",
      "unavailable": "（Firestoreが作成されていないか、ネットワークに接続できません）",
      "failed-precondition": "（Firestoreが作成されていないか、設定が不完全です）"
    }[e.code] || "";
    return $("#preMsg").textContent = `サーバーに接続できません ${hint} [${e.code || e.message}]`;
  }
  const isNew = !room && sessionStorage.getItem("new") === roomId;
  if (!room && !isNew) { $("#enter").disabled = true; return $("#preMsg").textContent = "このルームは存在しないか、すでに終了しています。"; }
  $("#newOpts").classList.toggle("hide", !isNew);
  $("#pwRow").classList.toggle("hide", !room?.pw);
  $("#enter").onclick = async () => {
    $("#preMsg").textContent = "";
    try {
      name = $("#name").value.trim().slice(0, 20) || "ゲスト"; localStorage.setItem("name", name);
      local = await getMic(localStorage.getItem("micId") || "");
      const pass = isNew ? $("#newPw").value : $("#pw").value;
      ph = pass ? await sha(roomId + ":" + pass) : "";
      if (isNew) {
        room = { owner: me, pw: !!pass, approval: $("#newApr").checked, exp: exp(DAY) };
        stage = "ルーム作成"; await setDoc(doc(db, "rooms", roomId), room);
        stage = "パスワード保存"; if (pass) await setDoc(sub("private", "pw"), { ph, exp: exp(DAY) });
        sessionStorage.removeItem("new");
      }
      stage = "承認待ち"; if (room.approval && room.owner !== me) await waitApproval();
      await start();
    } catch (e) { console.error("入室エラー:", stage, e); local?.getTracks().forEach(t => t.stop()); fail(e, stage); }
  };
}

function waitApproval() {
  show("#wait");
  setDoc(sub("requests", me), { name, exp: exp(DAY) });
  $("#cancel").onclick = () => { deleteDoc(sub("requests", me)); location.hash = ""; };
  return new Promise((res, rej) => {
    let ok = false;
    const u1 = onSnapshot(sub("approved", me), s => { if (s.exists()) { ok = true; u1(); u2(); res(); } });
    const u2 = onSnapshot(sub("requests", me), s => {
      if (!s.exists()) setTimeout(() => { if (!ok) { u1(); u2(); rej(new Error("denied")); } }, 1500);
    });
  });
}

async function start() {
  const peersCol = collection(db, "rooms", roomId, "peers"), sigCol = collection(db, "rooms", roomId, "signals");
  const myDoc = doc(peersCol, me), mine = () => ({ name, ph, t: serverTimestamp(), exp: exp(6e5) });
  stage = "参加者登録"; await setDoc(myDoc, mine());                       // パスワード・承認はルールで検証される
  show("#room");
  const peers = new Map(), names = new Map(); let docs = [], screen = null;
  const ac = new (window.AudioContext || window.webkitAudioContext)();
  const bcast = o => peers.forEach(p => p.dc.readyState === "open" && p.dc.send(JSON.stringify(o)));
  const send = (to, type, data) => addDoc(sigCol, { from: me, to, type, data: JSON.stringify(data), exp: exp(6e5) });
  const colorOf = id => COLORS[[...id].reduce((a, c) => a + c.charCodeAt(0), 0) % 4];
  const count = () => $("#count").textContent = `${peers.size + 1}/${MAX}人`;

  function tile(id, nm) {
    let el = document.getElementById("t-" + id);
    if (!el) {
      el = document.createElement("div"); el.className = "tile"; el.id = "t-" + id;
      el.innerHTML = `<i class="av ${colorOf(id)}"></i><div class="nm"></div><div class="stt">接続中…</div>`;
      $("#grid").appendChild(el);
    }
    el.querySelector(".nm").textContent = nm;
    el.querySelector(".av").textContent = [...nm][0] || "?";
    return el;
  }
  function meter(id, stream) {
    const an = ac.createAnalyser(); an.fftSize = 256; ac.createMediaStreamSource(stream).connect(an);
    const buf = new Uint8Array(an.fftSize), el = document.getElementById("t-" + id), tok = {};
    if (el) el._m = tok;
    (function tick() {
      if (!document.body.contains(el) || el._m !== tok) return;
      an.getByteTimeDomainData(buf);
      let m = 0; for (const v of buf) m = Math.max(m, Math.abs(v - 128));
      el.classList.toggle("speak", m > 14); requestAnimationFrame(tick);
    })();
  }

  // ---- 接続（Perfect Negotiation：双方が同時に始めても衝突しない）----
  function connect(id) {
    if (peers.has(id)) return peers.get(id);
    const pc = new RTCPeerConnection({ iceServers });
    const p = { pc, pend: [], ss: [], making: false, polite: me > id, audio: new Audio(), dc: pc.createDataChannel("k", { negotiated: true, id: 0 }) };
    p.audio.autoplay = true; document.body.appendChild(p.audio); audios.add(p.audio); applySink();
    peers.set(id, p); count();
    const el = tile(id, names.get(id) || "参加者");
    p.dc.onopen = () => { wbHist.forEach(s => p.dc.send(JSON.stringify(s))); if (screen) p.dc.send(JSON.stringify({ k: "ss", on: 1 })); };
    p.dc.onmessage = e => onMsg(id, e.data);
    local.getTracks().forEach(t => pc.addTrack(t, local));
    if (screen) p.ss = screen.getTracks().map(t => pc.addTrack(t, screen));
    pc.onnegotiationneeded = async () => {
      try { p.making = true; await pc.setLocalDescription(); send(id, "desc", pc.localDescription.toJSON()); }
      catch { } finally { p.making = false; }
    };
    pc.onicecandidate = e => e.candidate && send(id, "ice", e.candidate.toJSON());
    pc.ontrack = e => {
      if (e.track.kind === "audio") { p.audio.srcObject = e.streams[0]; meter(id, e.streams[0]); }
      else { $("#shareV").srcObject = e.streams[0]; $("#shareLbl").textContent = `${names.get(id) || "参加者"}さんが画面を共有中`; $("#shareWrap").classList.remove("hide"); }
    };
    pc.onconnectionstatechange = () => {
      const s = pc.connectionState;
      el.querySelector(".stt").textContent = { connected: "通話中", connecting: "接続中…", disconnected: "切断中…", failed: "接続できません" }[s] || "";
      clearTimeout(p.timer);
      if (s === "failed") drop(id);                                          // 相手のタブ終了などで切れたら自動で切断
      if (s === "disconnected") p.timer = setTimeout(() => peers.get(id)?.pc.connectionState !== "connected" && drop(id), 8000);
    };
    return p;
  }
  function drop(id) {
    const p = peers.get(id); if (!p) return;
    clearTimeout(p.timer); p.pc.close(); p.audio.remove(); audios.delete(p.audio); peers.delete(id);
    document.getElementById("t-" + id)?.remove(); count();
  }
  const flush = async p => { for (const c of p.pend.splice(0)) await p.pc.addIceCandidate(c).catch(() => { }); };

  onSnapshot(query(sigCol, where("to", "==", me)), snap => snap.docChanges().forEach(async ch => {
    if (ch.type !== "added") return;
    const s = ch.doc.data(), d = JSON.parse(s.data); deleteDoc(ch.doc.ref);
    const p = connect(s.from);
    if (s.type === "desc") {
      const clash = d.type === "offer" && (p.making || p.pc.signalingState !== "stable");
      if (!p.polite && clash) return;
      await p.pc.setRemoteDescription(d); await flush(p);
      if (d.type === "offer") { await p.pc.setLocalDescription(); send(s.from, "desc", p.pc.localDescription.toJSON()); }
    } else if (p.pc.remoteDescription) p.pc.addIceCandidate(d).catch(() => { });
    else p.pend.push(d);
  }));

  // ---- 参加者一覧・入室人数の制限・生存確認 ----
  let first = true;
  onSnapshot(peersCol, snap => {
    docs = snap.docs;
    if (first) {
      first = false;
      if (docs.filter(d => d.id !== me).length >= MAX - 1) { deleteDoc(myDoc); cleanup(); return fail(new Error("full")); }
    }
    snap.docChanges().forEach(ch => {
      const id = ch.doc.id; if (id === me) return;
      if (ch.type === "removed") return drop(id);
      names.set(id, ch.doc.data().name);
      connect(id); tile(id, names.get(id));
    });
  });
  const beat = setInterval(() => {
    setDoc(myDoc, mine()).catch(() => { });
    docs.forEach(d => { const t = d.data().t?.toMillis?.(); if (d.id !== me && t && t < Date.now() - 12e4) deleteDoc(d.ref).catch(() => { }); });
  }, 30000);

  // ---- 退出・タブ終了時の削除 ----
  const leave = () => {
    deleteDoc(myDoc); deleteDoc(sub("approved", me)); deleteDoc(sub("requests", me));
    if (room.owner === me && docs.every(d => d.id === me)) { deleteDoc(doc(db, "rooms", roomId)); deleteDoc(sub("private", "pw")); }
  };
  function cleanup() { clearInterval(beat); local.getTracks().forEach(t => t.stop()); screen?.getTracks().forEach(t => t.stop()); [...peers.keys()].forEach(drop); ac.close(); }
  addEventListener("pagehide", leave);
  $("#leave").onclick = () => { leave(); cleanup(); location.hash = ""; };

  // ---- ホストの承認 ----
  if (room.owner === me) onSnapshot(collection(db, "rooms", roomId, "requests"), snap => {
    $("#approve").replaceChildren(...snap.docs.map(d => {
      const box = document.createElement("div"), t = document.createElement("div"), row = document.createElement("div");
      t.textContent = `${d.data().name}さんが参加を希望しています`; row.className = "row";
      const ok = document.createElement("button"), ng = document.createElement("button");
      ok.className = "btn primary"; ok.textContent = "許可"; ng.className = "btn"; ng.textContent = "断る";
      ok.onclick = async () => { await setDoc(sub("approved", d.id), { exp: exp(DAY) }); deleteDoc(d.ref); };
      ng.onclick = () => deleteDoc(d.ref);
      row.append(ok, ng); box.append(t, row); return box;
    }));
  });

  // ---- 基本操作 ----
  tile(me, name + "（あなた）"); count(); meter(me, local);
  local.getAudioTracks()[0].onended = () => changeMic("").catch(() => { });
  sendMic = t => { peers.forEach(p => p.pc.getSenders().find(s => s.track && s.track.kind === "audio")?.replaceTrack(t)); meter(me, local); };
  $("#copy").onclick = () => navigator.clipboard.writeText(location.href).then(() => toast("招待URLをコピーしました"));
  $("#mute").onclick = () => { const t = local.getAudioTracks()[0]; t.enabled = !t.enabled; $("#mute").textContent = t.enabled ? "ミュートにする" : "ミュートを解除"; };
  $("#chatBtn").onclick = () => $("#chat").classList.toggle("hide");
  $("#wbBtn").onclick = () => $("#wb").classList.toggle("hide");

  // ---- 画面共有 ----
  async function stopShare() {
    if (!screen) return;
    peers.forEach(p => { p.ss.forEach(s => p.pc.removeTrack(s)); p.ss = []; });
    screen.getTracks().forEach(t => t.stop()); screen = null;
    bcast({ k: "ss", on: 0 }); $("#shareWrap").classList.add("hide"); $("#share").textContent = "画面共有";
  }
  $("#share").onclick = async () => {
    if (screen) return stopShare();
    try { screen = await navigator.mediaDevices.getDisplayMedia({ video: true }); } catch { return; }
    screen.getVideoTracks()[0].onended = stopShare;
    peers.forEach(p => p.ss = screen.getTracks().map(t => p.pc.addTrack(t, screen)));
    bcast({ k: "ss", on: 1 }); $("#share").textContent = "共有を停止";
    $("#shareV").srcObject = screen; $("#shareLbl").textContent = "あなたの画面を共有中"; $("#shareWrap").classList.remove("hide");
  };

  // ---- チャット（サーバーに保存されません）----
  function addChat(who, text, mineMsg) {
    const m = document.createElement("div"), s = document.createElement("small");
    m.className = "msg" + (mineMsg ? " me" : ""); s.textContent = who; m.append(s, document.createTextNode(text));
    $("#log").appendChild(m); $("#log").scrollTop = 1e9;
    if (!mineMsg && $("#chat").classList.contains("hide")) toast(`${who}：${text.slice(0, 30)}`);
  }
  $("#cf").onsubmit = e => {
    e.preventDefault(); const m = $("#cm").value.trim(); if (!m) return;
    bcast({ k: "chat", m }); addChat("あなた", m, true); $("#cm").value = "";
  };

  // ---- ホワイトボード ----
  const cv = $("#cv"), cx = cv.getContext("2d"), wbHist = [], seen = new Set();
  const pen = { c: "#1d1d1b", w: 4, e: 0 }; let last = null;
  const num = v => Math.max(0, Math.min(1200, Number(v) || 0));
  function drawSeg(s) {
    cx.globalCompositeOperation = s.e ? "destination-out" : "source-over";
    cx.strokeStyle = /^#[0-9a-f]{6}$/i.test(s.c) ? s.c : "#000"; cx.lineWidth = (Number(s.w) || 4) * (s.e ? 4 : 1);
    cx.lineCap = "round"; cx.beginPath(); cx.moveTo(num(s.x0), num(s.y0)); cx.lineTo(num(s.x1), num(s.y1)); cx.stroke();
  }
  function addSeg(s) { if (typeof s.i !== "string" || seen.has(s.i)) return; seen.add(s.i); wbHist.push(s); drawSeg(s); }
  const pos = e => { const r = cv.getBoundingClientRect(); return [(e.clientX - r.left) * 1200 / r.width, (e.clientY - r.top) * 700 / r.height]; };
  const emit = (a, b) => { const s = { k: "s", i: crypto.randomUUID(), c: pen.c, w: pen.w, e: pen.e, x0: a[0], y0: a[1], x1: b[0], y1: b[1] }; addSeg(s); bcast(s); };
  cv.onpointerdown = e => { cv.setPointerCapture(e.pointerId); last = pos(e); emit(last, last); };
  cv.onpointermove = e => { if (!last) return; const p = pos(e); emit(last, p); last = p; };
  cv.onpointerup = cv.onpointercancel = () => { last = null; };
  const tools = $("#tools");
  const pick = (btn, fn) => { btn.onclick = () => { fn(); tools.querySelectorAll("button").forEach(b => b.classList.remove("on")); btn.classList.add("on"); }; };
  ["#1d1d1b", "#e03131", "#f08c00", "#2f9e44", "#1c7ed6", "#9c36b5"].forEach((c, i) => {
    const b = document.createElement("button"); b.style.background = c; b.title = "ペンの色"; b.setAttribute("aria-label", "ペン " + c);
    pick(b, () => { pen.c = c; pen.e = 0; }); tools.appendChild(b); if (!i) b.classList.add("on");
  });
  const eb = document.createElement("button"); eb.className = "btn"; eb.textContent = "消しゴム"; pick(eb, () => { pen.e = 1; }); tools.appendChild(eb);
  const sz = document.createElement("select"); sz.setAttribute("aria-label", "太さ");
  [["細", 2], ["中", 4], ["太", 10]].forEach(([l, v]) => sz.add(new Option(l, v, false, v === 4)));
  sz.onchange = () => pen.w = Number(sz.value); tools.appendChild(sz);
  const cl = document.createElement("button"); cl.className = "btn"; cl.textContent = "全消去";
  cl.onclick = () => { clearWb(); bcast({ k: "clr" }); }; tools.appendChild(cl);
  function clearWb() { cx.clearRect(0, 0, 1200, 700); wbHist.length = 0; seen.clear(); }

  // ---- 受信メッセージ ----
  function onMsg(id, raw) {
    let m; try { m = JSON.parse(raw); } catch { return; }
    if (m.k === "chat" && typeof m.m === "string") addChat(names.get(id) || "参加者", m.m.slice(0, 500));
    else if (m.k === "s") { addSeg(m); if ($("#wb").classList.contains("hide")) $("#wb").classList.remove("hide"); }
    else if (m.k === "clr") clearWb();
    else if (m.k === "ss" && !m.on) $("#shareWrap").classList.add("hide");
  }
}
