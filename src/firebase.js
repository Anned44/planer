import { initializeApp } from "firebase/app";
import { getAuth, signInAnonymously, onAuthStateChanged } from "firebase/auth";
import { getFirestore } from "firebase/firestore";

const firebaseConfig = {
  apiKey: "AIzaSyCnBE-xIrRfgpLQ_W5Dx_hnomT3MHceT5w",
  authDomain: "planner-ann.firebaseapp.com",
  projectId: "planner-ann",
  storageBucket: "planner-ann.firebasestorage.app",
  messagingSenderId: "361057193154",
  appId: "1:361057193154:web:5994fe283efffca431bf5b",
};

const app = initializeApp(firebaseConfig);
export const auth = getAuth(app);
export const db = getFirestore(app);

export function initAuth() {
  return new Promise((resolve) => {
    onAuthStateChanged(auth, (user) => {
      if (user) resolve(user);
      else signInAnonymously(auth).then((cred) => resolve(cred.user));
    });
  });
}
