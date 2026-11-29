import { initializeApp } from "https://www.gstatic.com/firebasejs/10.12.2/firebase-app.js";
import { getAuth, GoogleAuthProvider, signInWithPopup, signInAnonymously, linkWithPopup, signOut, onAuthStateChanged }
  from "https://www.gstatic.com/firebasejs/10.12.2/firebase-auth.js";
import * as fs from "https://www.gstatic.com/firebasejs/10.12.2/firebase-firestore.js";

const app = initializeApp({
  apiKey: "AIzaSyAyt8ubJ4dFvER6mU2loBSQIO_4Ix8trCQ",
  authDomain: "gamecafe-68297.firebaseapp.com",
  databaseURL: "https://gamecafe-68297-default-rtdb.firebaseio.com",
  projectId: "gamecafe-68297",
  storageBucket: "gamecafe-68297.firebasestorage.app",
  messagingSenderId: "257123113533",
  appId: "1:257123113533:web:ed3857d4f7d90e06afa854",
  measurementId: "G-MTJZWQBD32"
});
export const auth = getAuth(app);
export const db = fs.getFirestore(app);
export const fn = (name) => async (data) => {
  const token = await auth.currentUser.getIdToken();
  const r = await fetch(`/.netlify/functions/api?action=${name}`, { method: "POST",
    headers: { "Content-Type": "application/json", Authorization: "Bearer " + token }, body: JSON.stringify(data) });
  const j = await r.json();
  if (!r.ok) throw new Error(j.error || "Request failed");
  return { data: j };
};
export const login = async () => {
  const p = new GoogleAuthProvider(), u = auth.currentUser;
  if (u && u.isAnonymous) { try { return await linkWithPopup(u, p); } catch (e) { if (e.code !== "auth/credential-already-in-use") throw e; } }
  return signInWithPopup(auth, p);
};
export const guest = () => signInAnonymously(auth);
export { signOut, onAuthStateChanged, fs };

export const OPEN = 600, CLOSE = 1380; // 10:00 to 23:00, in minutes
export const fmtT = (m) => { const h = Math.floor(m / 60), mm = m % 60; return `${h % 12 || 12}:${String(mm).padStart(2, "0")} ${h < 12 ? "AM" : "PM"}`; };
export const fmtD = (m) => (m % 60 ? `${Math.floor(m / 60) ? Math.floor(m / 60) + " hr " : ""}${m % 60} min` : `${m / 60} hr`);
export const ist = () => { const n = new Date(Date.now() + 19800000); return { date: n.toISOString().slice(0, 10), min: n.getUTCHours() * 60 + n.getUTCMinutes() }; };
export const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
export const rate = (g, n) => {
  const r = (Array.isArray(g.rates) && g.rates.length ? g.rates : [{ slots: 1, price: (g.pricePerHour || 0) / 2 }]).slice().sort((a, b) => a.slots - b.slots);
  let p = r[0].price; r.forEach((t) => { if (t.slots <= n) p = t.price; }); return p;
};
// screen history: phone back button goes back one screen at a time
export function router(show) {
  history.replaceState({ scr: "home", d: 0 }, "");
  addEventListener("popstate", (e) => show(e.state || { scr: "home", d: 0 }));
  return {
    go: (scr, ex = {}, rep = false) => { const d = history.state?.d || 0, st = { ...ex, scr, d: rep ? d : d + 1 };
      rep ? history.replaceState(st, "") : history.pushState(st, ""); show(st); },
    back: () => { if ((history.state?.d || 0) > 0) history.back(); else { history.replaceState({ scr: "home", d: 0 }, ""); show({ scr: "home", d: 0 }); } },
  };
}
export const css = `
@import url('https://fonts.googleapis.com/css2?family=Outfit:wght@400;500;600;700&display=swap');
:root{--bg:#050f0f;--card:#0d1c1c;--line:#1f3b3a;--text:#f4f1ea;--mute:#8fa9a5;--or:#f39a4a;--ok:#38d996;--bad:#ff6b6b}
*{box-sizing:border-box}
body{margin:0;min-height:100vh;color:var(--text);font:16px/1.45 Outfit,system-ui,sans-serif;background:radial-gradient(90% 45% at 0 0,#0c5a58 0,transparent 60%),radial-gradient(80% 40% at 100% 100%,#8f4a12 0,transparent 55%),var(--bg);background-attachment:fixed}
main{max-width:480px;margin:0 auto;padding:16px 18px 120px}main.wide{max-width:920px}
h1{font-size:2.2rem;line-height:1.1;margin:.6rem 0 .3rem}h1 span,.or{color:var(--or)}h2{font-size:1.15rem;margin:1.4rem 0 .6rem}h3{font-size:.95rem;color:var(--mute);font-weight:500;margin:1.2rem 0 .5rem}
.mute,small{color:var(--mute)}small{display:block;font-size:.78rem}
button,input,select{font:inherit;color:inherit}
.top{display:flex;justify-content:space-between;align-items:center;padding:6px 0}.brand{font-weight:700;font-size:1.2rem}.brand span{color:var(--or)}
.btn{width:100%;border:0;border-radius:999px;padding:14px 20px;font-weight:600;cursor:pointer;color:#2a1604;background:linear-gradient(180deg,#f9dfba,#e8a05a)}
.btn.sm{width:auto;padding:9px 16px}.btn:disabled{opacity:.4;cursor:not-allowed}
.ghost{background:transparent;color:var(--text);border:1px solid var(--or);border-radius:999px;padding:9px 16px;cursor:pointer}
.ghost.bad{border-color:var(--bad);color:var(--bad)}
.card{background:linear-gradient(160deg,#10292a,#0a1717);border:1px solid var(--line);border-radius:18px;padding:14px;margin-bottom:12px}
.grid{display:grid;grid-template-columns:1fr 1fr;gap:12px}.grid .card{margin:0;text-align:left;cursor:pointer}
.st b{display:block;margin-top:8px}.ic{font-size:2.4rem;display:block}.st img{width:100%;height:84px;object-fit:cover;border-radius:12px}
.game{display:block;width:100%;text-align:left;background:#0b1a1a;border:1px solid var(--line);border-radius:14px;padding:12px 14px;margin-bottom:8px;cursor:pointer}
.game.on,.slot.on,.chip.on{border-color:var(--or);background:linear-gradient(180deg,#f9dfba,#e8a05a);color:#2a1604}.game.on small,.slot.on small{color:#5b3510}
.slots{display:grid;grid-template-columns:1fr 1fr;gap:10px}
.slot{background:#0b1a1a;border:1px solid var(--line);border-radius:16px;padding:10px 6px;text-align:center;cursor:pointer;font-weight:500}
.slot:disabled{opacity:.3;text-decoration:line-through;cursor:not-allowed}
input,select{width:100%;background:#0b1a1a;border:1px solid var(--line);border-radius:12px;padding:11px 14px}
button:focus-visible,input:focus-visible,select:focus-visible{outline:2px solid var(--or);outline-offset:2px}
.bar{position:fixed;left:0;right:0;bottom:0;padding:12px 18px;background:rgba(5,15,15,.92);backdrop-filter:blur(8px);border-top:1px solid var(--line)}
.bar>div{max-width:480px;margin:0 auto;display:flex;gap:14px;align-items:center;justify-content:space-between}.bar .btn{width:auto;flex:1}
.nav{display:flex;justify-content:space-around}.nav button{background:none;border:0;color:var(--mute);font-size:.75rem;cursor:pointer}.nav button.on{color:var(--or)}.nav i{display:block;font-style:normal;font-size:1.3rem}
.chips{display:flex;gap:8px;flex-wrap:wrap;margin-bottom:10px}.chip{background:#0b1a1a;border:1px solid var(--line);border-radius:999px;padding:7px 16px;cursor:pointer}
.tag{padding:2px 10px;border-radius:99px;font-size:.78rem;border:1px solid var(--line);white-space:nowrap}
.confirmed{color:var(--ok);border-color:var(--ok)}.cancelled,.failed,.conflict{color:var(--bad);border-color:var(--bad)}.pending{color:var(--or);border-color:var(--or)}
.row{display:flex;gap:10px;align-items:center;justify-content:space-between}.rows{display:flex;gap:10px;flex-wrap:wrap}.rows>*{flex:1;min-width:120px}
.msg{color:var(--bad);margin:10px 0}.check{font-size:3.4rem;width:96px;height:96px;border-radius:50%;margin:30px auto 10px;display:grid;place-items:center;background:linear-gradient(180deg,#f9dfba,#e8a05a);color:#2a1604}
.stat{font-size:1.7rem;font-weight:700}.center{text-align:center}

.sq{display:grid;place-items:center;width:100%;aspect-ratio:1/1;object-fit:cover;border-radius:14px;background:#0b1a1a;font-size:2.6rem;margin-bottom:8px}
.row .sq{margin:0}.gm{padding:10px}.gm b{display:block}.gm .or{font-weight:600}
.hs{flex-wrap:nowrap;overflow-x:auto;scrollbar-width:none}.hs .chip{white-space:nowrap}
.slots{grid-template-columns:repeat(3,1fr)}.top{gap:10px}.top b{font-size:1.05rem}.ok{color:var(--ok)}
.pl{display:flex;align-items:center;gap:14px}.pl b{font-size:1.3rem;min-width:24px;text-align:center}
.thumb{width:56px;flex:none}.tier input{min-width:0}
main{padding-bottom:200px}.bar{padding-bottom:72px}
`;
