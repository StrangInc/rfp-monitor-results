// Team status + notes for the RFP Monitor, stored in Firestore.
//
// The scraped bids themselves still come from data/bids.json (rebuilt by
// publish_results_site.py every week). Only what people enter lives here,
// keyed by each bid's "Id", so the weekly publish can never overwrite it.
// See firestore.rules for the data layout and what writes are accepted.
//
// index.html loads this lazily and only when firebase-config.js has a
// config - if Firebase is unreachable the page still works read-only.

const SDK = "https://www.gstatic.com/firebasejs/10.14.1/";

export const STATUSES = [
  { id: "reviewed", label: "Reviewed" },
  { id: "bidding", label: "Bidding" },
  { id: "submitted", label: "Submitted" },
  { id: "won", label: "Won" },
  { id: "lost", label: "Lost" },
  { id: "passed", label: "Passed" },
];

export async function connect(config, appCheckSiteKey) {
  const [appMod, authMod, fs] = await Promise.all([
    import(SDK + "firebase-app.js"),
    import(SDK + "firebase-auth.js"),
    import(SDK + "firebase-firestore.js"),
  ]);
  const app = appMod.initializeApp(config);

  if (appCheckSiteKey) {
    const ac = await import(SDK + "firebase-app-check.js");
    ac.initializeAppCheck(app, {
      provider: new ac.ReCaptchaV3Provider(appCheckSiteKey),
      isTokenAutoRefreshEnabled: true,
    });
  }

  const db = fs.getFirestore(app);
  const auth = authMod.getAuth(app);

  // invisible "sign-in": gives this browser a stable anonymous ID that the
  // rules require for writes and record on every change. Reads don't wait.
  let authPromise = null;
  function ensureUser() {
    if (auth.currentUser) return Promise.resolve(auth.currentUser);
    if (!authPromise) {
      authPromise = authMod.signInAnonymously(auth)
        .then((cred) => cred.user)
        .catch((err) => { authPromise = null; throw err; });
    }
    return authPromise;
  }
  ensureUser().catch(() => {}); // warm up; real errors surface on the first write

  const stateRef = (bidId) => fs.doc(db, "bidState", bidId);
  // serverTimestamp() fields are null in the local copy until the server
  // confirms the write - use the client's estimate so lists sort and show a date
  const data = (snap) => snap.data({ serverTimestamps: "estimate" });

  return {
    // calls onChange({ [bidId]: state }) now and on every change by anyone
    watchStates(onChange, onError) {
      return fs.onSnapshot(fs.collection(db, "bidState"), (qs) => {
        const out = {};
        qs.forEach((d) => { out[d.id] = data(d); });
        onChange(out);
      }, onError);
    },

    // live notes (oldest first) and status history (newest first) for one bid
    watchBid(bidId, onNotes, onHistory, onError) {
      const ref = stateRef(bidId);
      const unsubNotes = fs.onSnapshot(
        fs.query(fs.collection(ref, "notes"), fs.orderBy("at")),
        (qs) => onNotes(qs.docs.map((d) => ({ id: d.id, ...data(d) }))),
        onError,
      );
      const unsubHistory = fs.onSnapshot(
        fs.query(fs.collection(ref, "history"), fs.orderBy("at", "desc")),
        (qs) => onHistory(qs.docs.map((d) => ({ id: d.id, ...data(d) }))),
        onError,
      );
      return () => { unsubNotes(); unsubHistory(); };
    },

    // status "" clears it. The status and its history entry go in one batch -
    // the rules reject a status change that doesn't come with its history entry.
    async setStatus(bidId, status, previous, name) {
      const user = await ensureUser();
      const ref = stateRef(bidId);
      const hist = fs.doc(fs.collection(ref, "history"));
      const batch = fs.writeBatch(db);
      batch.set(ref, {
        status,
        statusBy: name,
        statusAt: fs.serverTimestamp(),
        statusUid: user.uid,
        lastHistoryId: hist.id,
      }, { merge: true });
      batch.set(hist, {
        status,
        from: previous || "",
        by: name,
        at: fs.serverTimestamp(),
        uid: user.uid,
      });
      await batch.commit();
    },

    async addNote(bidId, text, name) {
      const user = await ensureUser();
      const ref = stateRef(bidId);
      const note = fs.doc(fs.collection(ref, "notes"));
      const batch = fs.writeBatch(db);
      batch.set(ref, {
        noteCount: fs.increment(1),
        lastNoteAt: fs.serverTimestamp(),
        lastNoteId: note.id,
      }, { merge: true });
      batch.set(note, {
        text,
        by: name,
        at: fs.serverTimestamp(),
        uid: user.uid,
      });
      await batch.commit();
    },

    // every note on every bid, for the CSV export: { [bidId]: [note, ...] }
    async fetchAllNotes() {
      const qs = await fs.getDocs(fs.collectionGroup(db, "notes"));
      const out = {};
      qs.forEach((d) => {
        const bidId = d.ref.parent.parent.id;
        (out[bidId] = out[bidId] || []).push(data(d));
      });
      for (const id in out) out[id].sort((a, b) => toMillis(a.at) - toMillis(b.at));
      return out;
    },
  };
}

export function toMillis(ts) {
  return ts && typeof ts.toMillis === "function" ? ts.toMillis() : 0;
}
