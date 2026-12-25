
import { initializeApp } from "https://www.gstatic.com/firebasejs/11.10.0/firebase-app.js";

import {
  getAuth,
  signInWithEmailAndPassword,
  onAuthStateChanged,
  signOut,
  setPersistence,
  browserSessionPersistence
} from "https://www.gstatic.com/firebasejs/11.10.0/firebase-auth.js";

const firebaseConfig = {
  apiKey: "AIzaSyBg5gMODOjb0uTlBXu_sZ-V2X-xLLQfo3s",
  authDomain: "ebs-beauty-essencial-dev.firebaseapp.com",
  projectId: "ebs-beauty-essencial-dev",
  storageBucket: "ebs-beauty-essencial-dev.firebasestorage.app",
  messagingSenderId: "247538792217",
  appId: "1:247538792217:web:83549932a0c517d6087788"
};

const ADMIN_UID = "kUAEniwvuVVLTKcGdb0bmNuP1423";

const app = initializeApp(firebaseConfig, "EBS-ADMIN");
const auth = getAuth(app);

const $ = (id) => document.getElementById(id);

const loginCard = $("loginCard");
const dashboard = $("dashboard");
const loginForm = $("adminLoginForm");
const loginMessage = $("loginMessage");

loginForm.addEventListener("submit", async (event) => {
  event.preventDefault();

  loginMessage.textContent = "A verificar acesso...";

  const email = $("adminEmail").value.trim();
  const password = $("adminPassword").value;

  try {
    await setPersistence(auth, browserSessionPersistence);
    await signInWithEmailAndPassword(auth, email, password);
  } catch (error) {
    console.error(error);
    loginMessage.textContent = "Email ou palavra-passe incorretos.";
  }
});

onAuthStateChanged(auth, async (user) => {
  if (!user) {
    loginCard.classList.remove("hidden");
    dashboard.classList.add("hidden");
    return;
  }

  if (user.uid !== ADMIN_UID) {
    await signOut(auth);
    loginMessage.textContent =
      "Esta conta não tem autorização administrativa.";
    return;
  }

  loginCard.classList.add("hidden");
  dashboard.classList.remove("hidden");

  $("clientMessage").textContent =
    "Acesso autorizado. A ligação aos dados administrativos será configurada na próxima etapa.";
});

$("logoutAdmin").addEventListener("click", async () => {
  await signOut(auth);
});
