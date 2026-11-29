const admin = require("firebase-admin");
const Razorpay = require("razorpay");
const crypto = require("crypto");

if (!admin.apps.length)
  admin.initializeApp({ credential: admin.credential.cert(JSON.parse(process.env.FIREBASE_SERVICE_ACCOUNT)) });
const db = admin.firestore();
const FV = admin.firestore.FieldValue;

const OPEN = 10 * 60, CLOSE = 23 * 60;           // cafe hours in minutes (10:00 to 23:00)
const HOLD = 10 * 60 * 1000;                      // slot held 10 min while paying
const DURS = [30, 60, 90, 120, 150, 180];         // allowed durations (minutes)
const rzp = () => new Razorpay({ key_id: process.env.RAZORPAY_KEY_ID, key_secret: process.env.RAZORPAY_KEY_SECRET });
const sid = (s, d, m) => `${s}_${d}_${m}`;
const range = (start, dur) => { const a = []; for (let m = start; m < start + dur; m += 30) a.push(m); return a; };
class E extends Error { constructor(status, msg) { super(msg); this.status = status; } }

// frees only the slots that belong to this booking
async function release(id, b) {
  const refs = b.slots.map((m) => db.doc(`slots/${sid(b.stationId, b.date, m)}`));
  const snaps = await db.getAll(...refs);
  const w = db.batch();
  snaps.forEach((s) => { if (s.exists && s.data().bookingId === id) w.delete(s.ref); });
  await w.commit();
}

async function confirmBooking(id, paymentId) {
  const ref = db.doc(`bookings/${id}`);
  await db.runTransaction(async (t) => {
    const b = await t.get(ref);
    if (!b.exists || b.data().status === "confirmed") return;
    const d = b.data();
    const refs = d.slots.map((m) => db.doc(`slots/${sid(d.stationId, d.date, m)}`));
    const snaps = await Promise.all(refs.map((r) => t.get(r)));
    const conflict = snaps.some((s) => s.exists && s.data().bookingId !== id &&
      (s.data().status === "confirmed" || s.data().holdUntil > Date.now()));
    if (conflict) return t.update(ref, { status: "conflict", paymentId });
    refs.forEach((r, i) => t.set(r, { stationId: d.stationId, date: d.date, startMin: d.slots[i],
      status: "confirmed", holdUntil: 0, bookingId: id }));
    t.update(ref, { status: "confirmed", paymentId, paidAt: FV.serverTimestamp() });
  });
}

const rate = (g, n) => {
  const r = (Array.isArray(g.rates) && g.rates.length ? g.rates : [{ slots: 1, price: (g.pricePerHour || 0) / 2 }]).slice().sort((a, b) => a.slots - b.slots);
  let p = r[0].price; r.forEach((t) => { if (t.slots <= n) p = t.price; }); return p;
};

async function createOrder(user, data) {
  const { gameId, date } = data;
  const start = Number(data.start), dur = Number(data.duration), players = Number(data.players || 1);
  const name = String(data.name || "").trim().slice(0, 40);
  let phone = String(data.phone || "").replace(/\D/g, ""); if (phone.length === 12 && phone.startsWith("91")) phone = phone.slice(2);
  const n = new Date(Date.now() + 19800000); // India time
  const today = n.toISOString().slice(0, 10), nowMin = n.getUTCHours() * 60 + n.getUTCMinutes();
  if (name.length < 2 || !/^\d{10}$/.test(phone)) throw new E(400, "Enter your name and a 10-digit mobile number.");
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || date < today || !gameId || !Number.isInteger(dur) || dur < 30 || dur > 240 || dur % 30 ||
      !Number.isInteger(start) || start % 30 || start < OPEN || start + dur > CLOSE) throw new E(400, "Invalid booking request.");
  if (date === today && start < nowMin + 30) throw new E(400, "Bookings close 30 minutes before the start time.");

  const gm = await db.doc(`games/${gameId}`).get();
  if (!gm.exists || gm.data().active === false) throw new E(404, "That game is not available.");
  const g = gm.data(), stationId = g.stationId;
  const st = await db.doc(`stations/${stationId}`).get();
  if (!st.exists || st.data().active === false) throw new E(404, "That game is not available.");
  if (!Number.isInteger(players) || players < 1 || players > (g.maxPlayers || 4)) throw new E(400, "Too many players for this game.");

  const slots = range(start, dur);
  const amount = Math.round(rate(g, slots.length) * slots.length * players); // per-person price, multiplied by player count
  const ref = db.collection("bookings").doc();
  const now = Date.now();

  await db.runTransaction(async (t) => {
    const refs = slots.map((m) => db.doc(`slots/${sid(stationId, date, m)}`));
    const snaps = await Promise.all(refs.map((r) => t.get(r)));
    snaps.forEach((s) => { if (s.exists && (s.data().status === "confirmed" || s.data().holdUntil > now))
      throw new E(409, "Sorry, that time was just taken. Pick another slot."); });
    refs.forEach((r, i) => t.set(r, { stationId, date, startMin: slots[i], status: "pending", holdUntil: now + HOLD, bookingId: ref.id }));
    t.set(ref, { uid: user.uid, userEmail: user.email || "", customerName: name, phone, players, stationId, stationName: st.data().name,
      gameId, gameName: g.name, date, start, duration: dur, slots, amount, status: "pending", createdAt: FV.serverTimestamp() });
  });

  try {
    const order = await rzp().orders.create({ amount: amount * 100, currency: "INR", receipt: ref.id });
    await ref.update({ razorpayOrderId: order.id });
    return { bookingId: ref.id, orderId: order.id, amount: order.amount, keyId: process.env.RAZORPAY_KEY_ID };
  } catch (e) {
    console.error(e);
    await release(ref.id, { stationId, date, slots });
    await ref.update({ status: "failed" });
    throw new E(500, "Could not start payment. Try again.");
  }
}

async function verifyPayment(user, d) {
  const snap = await db.doc(`bookings/${d.bookingId}`).get();
  if (!snap.exists || snap.data().uid !== user.uid || snap.data().razorpayOrderId !== d.razorpay_order_id)
    throw new E(403, "Booking mismatch.");
  const expected = crypto.createHmac("sha256", process.env.RAZORPAY_KEY_SECRET)
    .update(`${d.razorpay_order_id}|${d.razorpay_payment_id}`).digest("hex");
  if (expected !== d.razorpay_signature) throw new E(403, "Payment could not be verified.");
  await confirmBooking(d.bookingId, d.razorpay_payment_id);
  return { ok: true };
}

async function adminCancel(user, d) {
  if (!(await db.doc(`admins/${user.uid}`).get()).exists) throw new E(403, "Admins only.");
  const ref = db.doc(`bookings/${d.bookingId}`);
  const snap = await ref.get();
  if (!snap.exists) throw new E(404, "No such booking.");
  const b = snap.data();
  await release(snap.id, b);
  let refunded = false;
  if (b.paymentId) { try { await rzp().payments.refund(b.paymentId, { amount: b.amount * 100 }); refunded = true; } catch (e) { console.error(e); } }
  await ref.update({ status: "cancelled", refunded });
  return { refunded };
}

async function webhook(event) {
  const raw = event.isBase64Encoded ? Buffer.from(event.body, "base64").toString() : event.body;
  const expected = crypto.createHmac("sha256", process.env.RAZORPAY_WEBHOOK_SECRET).update(raw).digest("hex");
  if (event.headers["x-razorpay-signature"] !== expected) throw new E(400, "bad signature");
  const body = JSON.parse(raw);
  if (body.event === "payment.captured" || body.event === "order.paid") {
    const p = body.payload.payment.entity;
    const q = await db.collection("bookings").where("razorpayOrderId", "==", p.order_id).limit(1).get();
    if (!q.empty) await confirmBooking(q.docs[0].id, p.id);
  }
  return { ok: true };
}

const reply = (status, obj) => ({ statusCode: status, headers: { "Content-Type": "application/json" }, body: JSON.stringify(obj) });

exports.handler = async (event) => {
  try {
    const action = event.queryStringParameters.action;
    if (action === "webhook") return reply(200, await webhook(event));
    const token = (event.headers.authorization || "").replace("Bearer ", "");
    if (!token) throw new E(401, "Please log in first.");
    const user = await admin.auth().verifyIdToken(token).catch(() => { throw new E(401, "Session expired. Log in again."); });
    const actions = { createOrder, verifyPayment, adminCancel };
    if (!actions[action]) throw new E(404, "Unknown action.");
    return reply(200, await actions[action](user, JSON.parse(event.body || "{}")));
  } catch (e) {
    if (!e.status) console.error(e);
    return reply(e.status || 500, { error: e.status ? e.message : "Something went wrong. Try again." });
  }
};
