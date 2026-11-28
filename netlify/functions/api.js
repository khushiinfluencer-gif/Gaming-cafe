const admin = require("firebase-admin");
const Razorpay = require("razorpay");
const crypto = require("crypto");

if (!admin.apps.length)
  admin.initializeApp({ credential: admin.credential.cert(JSON.parse(process.env.FIREBASE_SERVICE_ACCOUNT)) });
const db = admin.firestore();
const FieldValue = admin.firestore.FieldValue;

const OPEN = 10, CLOSE = 23, HOLD_MS = 10 * 60 * 1000;
const rzp = () => new Razorpay({ key_id: process.env.RAZORPAY_KEY_ID, key_secret: process.env.RAZORPAY_KEY_SECRET });
const slotId = (s, d, h) => `${s}_${d}_${h}`;
class E extends Error { constructor(status, msg) { super(msg); this.status = status; } }

async function releaseSlots(stationId, date, hours) {
  const b = db.batch();
  hours.forEach((h) => b.delete(db.doc(`slots/${slotId(stationId, date, h)}`)));
  await b.commit();
}

async function confirmBooking(bookingId, paymentId) {
  const ref = db.doc(`bookings/${bookingId}`);
  await db.runTransaction(async (t) => {
    const b = await t.get(ref);
    if (!b.exists || b.data().status === "confirmed") return;
    const d = b.data();
    const refs = d.hours.map((h) => db.doc(`slots/${slotId(d.stationId, d.date, h)}`));
    const snaps = await Promise.all(refs.map((r) => t.get(r)));
    const conflict = snaps.some((s) => s.exists && s.data().bookingId !== bookingId &&
      (s.data().status === "confirmed" || s.data().holdUntil > Date.now()));
    if (conflict) return t.update(ref, { status: "conflict", paymentId });
    refs.forEach((r, i) => t.set(r, { stationId: d.stationId, date: d.date, hour: d.hours[i],
      status: "confirmed", holdUntil: 0, bookingId }));
    t.update(ref, { status: "confirmed", paymentId, paidAt: FieldValue.serverTimestamp() });
  });
}

async function createOrder(user, data) {
  const { stationId, date } = data;
  const hours = [...new Set((data.hours || []).map(Number))];
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || !stationId || !hours.length || hours.length > 6 ||
      hours.some((h) => !Number.isInteger(h) || h < OPEN || h >= CLOSE)) throw new E(400, "Invalid booking request.");
  const st = await db.doc(`stations/${stationId}`).get();
  if (!st.exists || st.data().active === false) throw new E(404, "Station not available.");
  const station = st.data();
  const amount = station.pricePerHour * hours.length;
  const ref = db.collection("bookings").doc();
  const now = Date.now();
  await db.runTransaction(async (t) => {
    const refs = hours.map((h) => db.doc(`slots/${slotId(stationId, date, h)}`));
    const snaps = await Promise.all(refs.map((r) => t.get(r)));
    snaps.forEach((s) => { if (s.exists && (s.data().status === "confirmed" || s.data().holdUntil > now))
      throw new E(409, "Someone just took one of these slots. Pick another."); });
    refs.forEach((r, i) => t.set(r, { stationId, date, hour: hours[i], status: "pending", holdUntil: now + HOLD_MS, bookingId: ref.id }));
    t.set(ref, { uid: user.uid, userName: user.name || "", userEmail: user.email || "", stationId,
      stationName: station.name, date, hours, amount, status: "pending", createdAt: FieldValue.serverTimestamp() });
  });
  try {
    const order = await rzp().orders.create({ amount: amount * 100, currency: "INR", receipt: ref.id });
    await ref.update({ razorpayOrderId: order.id });
    return { bookingId: ref.id, orderId: order.id, amount: order.amount, keyId: process.env.RAZORPAY_KEY_ID };
  } catch (e) {
    await releaseSlots(stationId, date, hours);
    await ref.update({ status: "failed" });
    throw new E(500, "Razorpay: " + ((e.error && e.error.description) || e.message));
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
  await releaseSlots(b.stationId, b.date, b.hours);
  let refunded = false;
  if (b.paymentId) { try { await rzp().payments.refund(b.paymentId, { amount: b.amount * 100 }); refunded = true; } catch (e) {} }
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
    const data = JSON.parse(event.body || "{}");
    const actions = { createOrder, verifyPayment, adminCancel };
    if (!actions[action]) throw new E(404, "Unknown action.");
    return reply(200, await actions[action](user, data));
  } catch (e) {
    return reply(e.status || 500, { error: e.status ? e.message : "Server error: " + e.message });
  }
};

