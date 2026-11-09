// Firebase settings for the team status + notes feature.
//
// Fill these in from Firebase console > Project settings > General > Your
// apps > (web app) > SDK setup and configuration > Config. These values are
// NOT secrets - they're meant to be public in the page. Access is controlled
// by firestore.rules and App Check, not by hiding this config.
//
// While firebaseConfig is null the site still works, just read-only (no
// status column, no notes) - exactly like before this feature existed.
export const firebaseConfig = {
  apiKey: "AIzaSyByq6e0HiMm2qRR6SpZKYMzTmA4DCjytf8",
  authDomain: "rfp-webscraper.firebaseapp.com",
  projectId: "rfp-webscraper",
  storageBucket: "rfp-webscraper.firebasestorage.app",
  messagingSenderId: "781092732112",
  appId: "1:781092732112:web:66cd298d5724e950f072d5"
};

// reCAPTCHA v3 *site* key registered for App Check (Firebase console > App
// Check > Apps). Leave "" to run without App Check - fine for testing, but
// turn it on (and enforce it for Firestore) before sharing the site widely.
export const appCheckSiteKey = "";
