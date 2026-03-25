const FIREBASE_CONFIG = {
  apiKey: "",
  authDomain: "",
  projectId: "",
  storageBucket: "",
  messagingSenderId: "",
  appId: "",
};

let db = null;
let firebaseInitialized = false;

function initFirebase() {
  if (firebaseInitialized) return;

  try {
    firebase.initializeApp(FIREBASE_CONFIG);
    db = firebase.firestore();
    firebaseInitialized = true;
  } catch (e) {
    if (e.code === "app/duplicate-app") {
      db = firebase.firestore();
      firebaseInitialized = true;
    } else {
      throw e;
    }
  }
}

function getDb() {
  initFirebase();
  return db;
}

async function writeReport(uid, report) {
  const firestore = getDb();
  await firestore
    .collection("users")
    .doc(uid)
    .collection("reports")
    .doc(report.id)
    .set(report);
}

async function writePracticeQuestion(uid, question) {
  const firestore = getDb();
  await firestore
    .collection("users")
    .doc(uid)
    .collection("practiceQuestions")
    .doc(question.id)
    .set(question);
}
