import { initializeApp } from "https://www.gstatic.com/firebasejs/10.12.2/firebase-app.js";
import { getAuth, GoogleAuthProvider, signInWithPopup, signOut, onAuthStateChanged }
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
export const login = () => signInWithPopup(auth, new GoogleAuthProvider());
export { signOut, onAuthStateChanged, fs };
export const OPEN = 10, CLOSE = 23;
export const fmt = (h) => `${h % 12 || 12}${h < 12 ? "am" : "pm"}`;
export const css = `
@import url('https://fonts.googleapis.com/css2?family=Chakra+Petch:wght@500;700&family=DM+Sans:wght@400;500;700&display=swap');
:root{--bg:#101a33;--panel:#182548;--line:#2a3a68;--text:#eaf0ff;--mute:#93a3cf;--free:#2de2e6;--pick:#ff5c7a;--taken:#34426e}
*{box-sizing:border-box}body{margin:0;background:var(--bg);color:var(--text);font:16px/1.5 'DM Sans',system-ui,sans-serif}
h1,h2,h3{font-family:'Chakra Petch',sans-serif;margin:0 0 .5rem}h1{font-size:1.6rem}h2{font-size:1.2rem}
header{display:flex;justify-content:space-between;align-items:center;padding:14px 18px;border-bottom:1px solid var(--line)}
main{max-width:820px;margin:0 auto;padding:18px}
button,input,select{font:inherit;color:inherit}
button{background:var(--pick);border:0;border-radius:8px;padding:10px 16px;font-weight:700;cursor:pointer;color:#fff}
button.ghost{background:transparent;border:1px solid var(--line)}button:disabled{opacity:.45;cursor:not-allowed}
input,select{background:var(--panel);border:1px solid var(--line);border-radius:8px;padding:9px 12px}
button:focus-visible,input:focus-visible,select:focus-visible{outline:2px solid var(--free);outline-offset:2px}
.panel{background:var(--panel);border:1px solid var(--line);border-radius:12px;padding:16px;margin-bottom:16px}
.row{display:flex;gap:10px;flex-wrap:wrap;align-items:center}.mute{color:var(--mute)}
.slots{display:grid;grid-template-columns:repeat(auto-fill,minmax(78px,1fr));gap:8px;margin-top:10px}
.slot{border:1px solid var(--free);color:var(--free);background:transparent;border-radius:8px;padding:10px 0;font-weight:500}
.slot.on{background:var(--pick);border-color:var(--pick);color:#fff}
.slot:disabled{border-color:var(--taken);color:var(--taken);text-decoration:line-through}
.tag{padding:2px 8px;border-radius:99px;font-size:.8rem;border:1px solid var(--line)}
.confirmed{color:var(--free);border-color:var(--free)}.cancelled,.failed,.conflict{color:var(--pick);border-color:var(--pick)}
table{width:100%;border-collapse:collapse}td,th{padding:8px 6px;text-align:left;border-bottom:1px solid var(--line);font-size:.92rem}
.wrap{overflow-x:auto}.msg{color:var(--pick);min-height:1.4em}
`;
