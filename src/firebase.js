import { initializeApp } from "firebase/app";
import { getAuth, GoogleAuthProvider } from "firebase/auth";
import { getFirestore } from "firebase/firestore";

const firebaseConfig = {
  apiKey: "AIzaSyC2NhNI3sTSguxf9Pfn7mv_u8u7jDUJM9Y",
  authDomain: "qr-tags-e1243.firebaseapp.com",
  projectId: "qr-tags-e1243",
  storageBucket: "qr-tags-e1243.firebasestorage.app",
  messagingSenderId: "977860623175",
  appId: "1:977860623175:web:db2544a523560f1b052a62",
  measurementId: "G-M5W5TF9HXT",
};

const app = initializeApp(firebaseConfig);
export const auth = getAuth(app);
export const db = getFirestore(app);
export const provider = new GoogleAuthProvider();
