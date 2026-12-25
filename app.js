/* =========================================================
   EBS BEAUTY ESSENCIAL
   MODO DE DEMONSTRAÇÃO — VERSÃO DE DESENVOLVIMENTO

   Os dados são guardados localmente no navegador.
   Não são enviados para o Firebase nesta versão.
========================================================= */

/* =========================================
   0. LIGAÇÃO AO FIREBASE
========================================= */

import { initializeApp } from "https://www.gstatic.com/firebasejs/11.10.0/firebase-app.js";

import {
  getAuth,
  signInWithEmailAndPassword,
  onAuthStateChanged,
  signOut,
  setPersistence,
  browserSessionPersistence
} from "https://www.gstatic.com/firebasejs/11.10.0/firebase-auth.js";

import {
  getFirestore,
  doc,
  getDoc,
  updateDoc,
  setDoc,
  collection,
  getDocs,
  serverTimestamp,
  writeBatch,
  runTransaction,
  deleteField
} from "https://www.gstatic.com/firebasejs/11.10.0/firebase-firestore.js";

const firebaseConfig = {
  apiKey: "AIzaSyBg5gMODOjb0uTlBXu_sZ-V2X-xLLQfo3s",
  authDomain: "ebs-beauty-essencial-dev.firebaseapp.com",
  projectId: "ebs-beauty-essencial-dev",
  storageBucket: "ebs-beauty-essencial-dev.firebasestorage.app",
  messagingSenderId: "247538792217",
  appId: "1:247538792217:web:83549932a0c517d6087788"
};


const firebaseApp = initializeApp(firebaseConfig);

const auth = getAuth(firebaseApp);

const db = getFirestore(firebaseApp);

/* =========================================
   1. CONFIGURAÇÃO
========================================= */

const DEMO_STORAGE_KEY = "ebs_beauty_essencial_demo_v1";


const SESSION_DURATION = 2 * 60 * 1000;
const SESSION_HEARTBEAT = 30 * 1000;

// Mantém o mesmo identificador ao atualizar a página.
const SESSION_STORAGE_KEY = "ebs_beauty_essencial_session_v1";

let sessionId = sessionStorage.getItem(SESSION_STORAGE_KEY);

if (!sessionId) {
  sessionId = crypto.randomUUID();
  sessionStorage.setItem(SESSION_STORAGE_KEY, sessionId);
}


let sessionHeartbeat = null;
let sessionActive = false;
let sessionRenewing = false;


const state = {
  user: null,
  salonId: null,
  salon: {
    name: "EBS Beauty Essencial"
  },
  appointments: [],
  clients: [],
  services: [],
  professionals: [],
  currentDate: new Date(),
  currentView: "day",
  activePage: "agenda",
  bufferMinutes: 0
};

const $ = (id) => document.getElementById(id);

const loadingScreen = $("loadingScreen");
const loginScreen = $("loginScreen");
const appScreen = $("app");
const loginForm = $("loginForm");

/* =========================================
   2. ECRÃS
========================================= */

function hideLoading() {
  loadingScreen?.setAttribute("hidden", "");
  loadingScreen?.classList.add("hidden");
}

function showApp() {
  loginScreen?.setAttribute("hidden", "");
  loginScreen?.classList.add("hidden");

  appScreen?.removeAttribute("hidden");
  appScreen?.classList.remove("hidden");

  hideLoading();
}

/* =========================================
   3. NOTIFICAÇÕES
========================================= */

function notify(message, type = "success") {
  document.querySelectorAll(".toast").forEach((item) => item.remove());

  const toast = document.createElement("div");
  toast.className = `toast ${type}`;
  toast.textContent = message;

  const openDialog = document.querySelector("dialog[open]");

if (openDialog) {
  openDialog.appendChild(toast);
} else {
  document.body.appendChild(toast);
}

  setTimeout(() => {
    toast.remove();
  }, 3500);
}

function showError(error, fallback = "Ocorreu um erro.") {
  console.error(error);
  notify(error?.message || fallback, "error");
}

/* =========================================
   4. DATAS E HORAS
========================================= */

function dateKey(date) {
  const d = new Date(date);

  const year = d.getFullYear();
  const month = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");

  return `${year}-${month}-${day}`;
}

function parseDate(value) {
  const [year, month, day] = value.split("-").map(Number);
  return new Date(year, month - 1, day);
}

function formatDate(date) {
  return new Intl.DateTimeFormat("pt-PT", {
    weekday: "long",
    day: "2-digit",
    month: "long",
    year: "numeric"
  }).format(date);
}

function formatShortDate(date) {
  return new Intl.DateTimeFormat("pt-PT", {
    day: "2-digit",
    month: "2-digit"
  }).format(date);
}
function formatTopbarDate(date) {
  return new Intl.DateTimeFormat("pt-PT", {
    day: "2-digit",
    month: "short",
    year: "numeric"
  }).format(date).replace(".", "");
}
function timeToMinutes(time) {
  const [hours, minutes] = (time || "00:00").split(":").map(Number);
  return hours * 60 + minutes;
}

function minutesToTime(minutes) {
  const hours = Math.floor(minutes / 60);
  const mins = minutes % 60;

  return `${String(hours).padStart(2, "0")}:${String(mins).padStart(2, "0")}`;
}

function addDays(date, amount) {
  const result = new Date(date);
  result.setDate(result.getDate() + amount);
  return result;
}

function escapeHTML(value = "") {
  return String(value).replace(/[&<>"']/g, (char) => ({
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    '"': "&quot;",
    "'": "&#039;"
  })[char]);
}

function createId() {
  return `${Date.now()}_${Math.random().toString(36).slice(2, 9)}`;
}

async function registrarHistoricoAcesso(eventType) {
  if (!state.user || !state.salonId || !sessionId) return;

  const storageKey = `ebs_historico_${sessionId}_${eventType}`;

  // Evita duplicar o mesmo evento ao atualizar a página.
  if (sessionStorage.getItem(storageKey)) return;

  try {
    const eventoRef = doc(
      collection(db, "saloes", state.salonId, "historico_acessos")
    );

    await setDoc(eventoRef, {
      ownerUid: state.user.uid,
      sessionId: sessionId,
      eventType: eventType,
      occurredAt: serverTimestamp()
    });

    sessionStorage.setItem(storageKey, "1");

    console.log("Histórico registado:", eventType);

  } catch (error) {
    console.error("Erro ao registar histórico:", error);
  }
}

async function acquireSession() {
  const sessionRef = doc(
    db,
    "saloes",
    state.salonId,
    "sessoes",
    "ativa"
  );

  const now = Date.now();

  await runTransaction(db, async (transaction) => {
    const snapshot = await transaction.get(sessionRef);

    if (snapshot.exists()) {
      const current = snapshot.data();

      const expiration = current.expiresAt?.toMillis?.() || 0;

      if (
        expiration > now &&
        current.sessionId !== sessionId
      ) {
        throw new Error(
          "Este administrador já está conectado em outro dispositivo."
        );
      }
    }

    transaction.set(sessionRef, {
      ownerUid: state.user.uid,
      sessionId,
      startedAt: serverTimestamp(),
      lastSeenAt: serverTimestamp(),
      expiresAt: new Date(now + SESSION_DURATION)
    });
  });

  sessionActive = true;
}



async function renewSession() {
  if (!sessionActive || sessionRenewing) return;

  sessionRenewing = true;

  try {
    const sessionRef = doc(
      db,
      "saloes",
      state.salonId,
      "sessoes",
      "ativa"
    );

    await runTransaction(db, async (transaction) => {
      const snapshot = await transaction.get(sessionRef);

      if (
        !snapshot.exists() ||
        snapshot.data().sessionId !== sessionId
      ) {
        throw new Error("SESSION_LOST");
      }

      const now = Date.now();

      transaction.update(sessionRef, {
        lastSeenAt: new Date(),
        expiresAt: new Date(now + SESSION_DURATION)
      });
    });
 } catch (error) {
    console.error("Erro ao renovar sessão:", error);

    if (error.message === "SESSION_LOST") {
      sessionActive = false;

      clearInterval(sessionHeartbeat);
      sessionHeartbeat = null;

      alert(
        "A sua sessão foi encerrada porque o acesso foi iniciado noutro dispositivo."
      );

      await signOut(auth);
    }
}
  finally {
    sessionRenewing = false;
  }
}

async function releaseSession() {
  clearInterval(sessionHeartbeat);
  sessionHeartbeat = null;

  if (!sessionActive || !state.salonId) return;

  const sessionRef = doc(
    db,
    "saloes",
    state.salonId,
    "sessoes",
    "ativa"
  );

  try {
    await runTransaction(db, async (transaction) => {
      const snapshot = await transaction.get(sessionRef);

      if (
        snapshot.exists() &&
        snapshot.data().sessionId === sessionId
      ) {
        transaction.delete(sessionRef);
      }
    });
  } finally {
    sessionActive = false;
  }
}




/* =========================================
   5. ARMAZENAMENTO LOCAL
========================================= */


async function saveData() {
  if (!state.user || !state.salonId) {
    showError(null, "É necessário iniciar sessão para guardar os dados.");
    return false;
  }

  if (!sessionActive) {
    showError(null, "A sua sessão não está ativa. Inicie sessão novamente.");
    return false;
  }

  try {
    const sessionRef = doc(
      db,
      "saloes",
      state.salonId,
      "sessoes",
      "ativa"
    );

    const sessionSnap = await getDoc(sessionRef);

    if (
      !sessionSnap.exists() ||
      sessionSnap.data().sessionId !== sessionId ||
      sessionSnap.data().expiresAt?.toMillis?.() <= Date.now()
    ) {
      sessionActive = false;
      clearInterval(sessionHeartbeat);
      sessionHeartbeat = null;

      await signOut(auth);

      showError(
        null,
        "A sua sessão foi encerrada porque o acesso foi iniciado noutro dispositivo."
      );

      return false;
    }
    const salonRef = doc(db, "saloes", state.salonId);

    await setDoc(salonRef, {
      ...state.salon,
      ownerUid: state.user.uid,
      bufferMinutes: Number(state.bufferMinutes || 0)
    }, { merge: true });

    const collections = [
      { name: "clientes", items: state.clients },
      { name: "serviços", items: state.services },
      { name: "profissionais", items: state.professionals },
      { name: "agendamentos", items: state.appointments }
    ];

    for (const group of collections) {
      const collectionRef = collection(
        db,
        "saloes",
        state.salonId,
        group.name
      );

      const snapshot = await getDocs(collectionRef);
      const batch = writeBatch(db);

      const currentIds = new Set(
        group.items.map(item => String(item.id))
      );

      // Apaga do Firebase os registos que já não existem no estado.
      snapshot.forEach((document) => {
        if (!currentIds.has(document.id)) {
          batch.delete(document.ref);
        }
      });

      // Guarda os registos atuais.
      group.items.forEach((item) => {
        if (!item.id) return;

        const itemRef = doc(
          db,
          "saloes",
          state.salonId,
          group.name,
          String(item.id)
        );

        const { id, ...data } = item;

        batch.set(itemRef, {
          ...data,
          ownerUid: state.user.uid
        }, { merge: true });
      });

      await batch.commit();
    }

    console.log("EBS: dados guardados no Firestore.");
    return true;

  } catch (error) {
    console.error("Erro ao guardar no Firebase:", error);
    showError(error, "Não foi possível guardar os dados no Firebase.");
    return false;
  }
}


async function loadData() {
  if (!state.user) {
    throw new Error("É necessário iniciar sessão.");
  }

  // Cada salão utiliza o UID do seu proprietário.
  state.salonId = state.user.uid;

  const salonRef = doc(db, "saloes", state.salonId);
  let salonSnap = await getDoc(salonRef);

  if (!salonSnap.exists()) {
    await setDoc(salonRef, {
      name: "EBS Beauty Essencial",
      ownerUid: state.user.uid,
      bufferMinutes: 0
    });

    salonSnap = await getDoc(salonRef);
  }

  if (!salonSnap.exists()) {
    throw new Error("Não foi possível localizar o salão.");
  }

  const salonData = salonSnap.data();

  if (salonData.ownerUid !== state.user.uid) {
    throw new Error("Este utilizador não tem acesso a este salão.");
  }

  // Verificar licença
  const licenseRef = doc(
    db, "saloes", state.salonId, "licencas", "estado"
  );

  let licenseSnap = await getDoc(licenseRef);

  if (!licenseSnap.exists()) {
    await setDoc(licenseRef, {
      ownerUid: state.user.uid,
      status: "trial",
      paymentStatus: "pending",
      trialStartedAt: null
    });

    licenseSnap = await getDoc(licenseRef);
  }

  if (!licenseSnap.exists()) {
    throw new Error("Não foi possível localizar a licença.");
  }

  let license = licenseSnap.data();

  if (license.ownerUid !== state.user.uid) {
    throw new Error("A licença não pertence a este salão.");
  }

  // Iniciar os sete dias apenas no primeiro acesso.
  if (
    license.status === "trial" &&
    license.paymentStatus === "pending" &&
    license.trialStartedAt == null
  ) {
    await updateDoc(licenseRef, {
      trialStartedAt: serverTimestamp()
    });

    licenseSnap = await getDoc(licenseRef);
    license = licenseSnap.data();
  }

  const paidLicense =
    license.status === "active" &&
    license.paymentStatus === "paid";

  const trialStart = license.trialStartedAt?.toDate?.();

  const validTrial =
    license.status === "trial" &&
    license.paymentStatus === "pending" &&
    trialStart instanceof Date &&
    Date.now() < trialStart.getTime() +
      (7 * 24 * 60 * 60 * 1000);

  if (!paidLicense && !validTrial) {
    throw new Error(
      "O período experimental de 7 dias terminou. " +
      "Contacte a administração para ativar a licença após o pagamento."
    );
  }

   // Iniciar controlo de sessão única
  await acquireSession();
  await registrarHistoricoAcesso("login");
   
  sessionHeartbeat = setInterval(
    renewSession,
    SESSION_HEARTBEAT
  );
   
  // Carregar dados do salão
  state.salon = {
    ...state.salon,
    ...salonData,
    name: salonData.name || salonData.nome || "EBS Beauty Essencial"
  };

  state.bufferMinutes = Number(salonData.bufferMinutes || 0);

  const readCollection = async (name) => {
    const snapshot = await getDocs(
      collection(db, "saloes", state.salonId, name)
    );

    return snapshot.docs.map((item) => ({
      id: item.id,
      ...item.data()
    }));
  };

  const [clients, services, professionals, appointments] =
    await Promise.all([
      readCollection("clientes"),
      readCollection("serviços"),
      readCollection("profissionais"),
      readCollection("agendamentos")
    ]);

  state.clients = clients.map((item) => ({
    ...item,
    name: item.name || item.nome || item["Nome do cliente"] || "",
    phone: item.phone || item.telefone || "",
    email: item.email || ""
  }));

  state.services = services.map((item) => ({
    ...item,
    name: item.name || item.nome || item["Nome do serviço"] || "",
    duration: Number(item.duration || item.duração || 30),
    price: Number(item.price ?? item.valor ?? 0)
  }));

  state.professionals = professionals.map((item) => ({
    ...item,
    name: item.name || item.nome || "",
    start: item.start || item.inicio || "08:00",
    end: item.end || item.fim || "17:00",
    active: item.active !== false
  }));

  state.appointments = appointments.map((item) => {
    const clientName =
      item.clientName || item["Nome do cliente"] || item.nomeCliente || "";

    const professionalName =
      item.professionalName || item.ProfissionalNome ||
      item.profissionalNome || "";

    const serviceName =
      item.serviceName || item.serviçoNome || item.servicoNome || "";

    const client = state.clients.find(
      (entry) => entry.name === clientName
    );

    const professional = state.professionals.find(
      (entry) => entry.name === professionalName
    );

    const service = state.services.find(
      (entry) => entry.name === serviceName
    );

    return {
      ...item,
      clientId: item.clientId || client?.id || "",
      professionalId: item.professionalId || professional?.id || "",
      serviceId: item.serviceId || service?.id || "",
      date: item.date || item.dados || "",
      time: item.time || item.hora || "",
      duration: Number(item.duration || item.duração || 30),
      status: item.status || item.estado || "Agendado",
      value: Number(item.value ?? item.valor ?? 0),
      notes: item.notes || item["observação"] || item.observacao || ""
    };
  });

  console.log("EBS: dados carregados.", {
    salonId: state.salonId,
    licenseStatus: license.status,
    paymentStatus: license.paymentStatus
  });
}




function createDemoData() {
  const client1 = createId();
  const client2 = createId();

  const service1 = createId();
  const service2 = createId();

  const professional1 = createId();
  const professional2 = createId();

  state.clients = [
    {
      id: client1,
      name: "Maria Silva",
      phone: "",
      email: ""
    },
    {
      id: client2,
      name: "Joana Costa",
      phone: "",
      email: ""
    }
  ];

  state.services = [
    {
      id: service1,
      name: "Manicure",
      duration: 45,
      price: 20
    },
    {
      id: service2,
      name: "Pedicure",
      duration: 60,
      price: 25
    }
  ];

  state.professionals = [
    {
      id: professional1,
      name: "Ana",
      start: "08:00",
      end: "17:00",
      active: true
    },
    {
      id: professional2,
      name: "Sofia",
      start: "09:00",
      end: "18:00",
      active: true
    }
  ];

  state.appointments = [];
}

/* =========================================
   6. AUTENTICAÇÃO FIREBASE
========================================= */

if (loginForm) {
  loginForm.addEventListener("submit", async (event) => {
    event.preventDefault();

    const username = $("loginUsername")?.value.trim().toLowerCase();
    const password = $("loginPassword")?.value;
    const errorMessage = $("loginError");

    errorMessage.textContent = "";

    if (!/^[a-z0-9._-]+$/.test(username)) {
      errorMessage.textContent = "Nome de utilizador inválido.";
      return;
    }

    const internalEmail = `${username}@ebsbeauty.app`;

    try {
      await setPersistence(auth, browserSessionPersistence);

      await signInWithEmailAndPassword(
        auth,
        internalEmail,
        password
      );

      notify("Autenticação realizada com sucesso.");

    } catch (error) {
      console.error("Erro no login:", error);
      errorMessage.textContent =
        "Nome de utilizador ou palavra-passe incorretos.";
    }
  });
}

document.addEventListener("click", async (event) => {
  const logoutButton = event.target.closest("#logoutBtn");

  if (!logoutButton) return;

try {
 try {
  await registrarHistoricoAcesso("logout");
  await releaseSession();
} finally {
  sessionId = crypto.randomUUID();
  sessionStorage.setItem(SESSION_STORAGE_KEY, sessionId);
  await signOut(auth);
}
   
  notify("Sessão terminada com sucesso.");
  } catch (error) {
    console.error("Erro ao terminar sessão:", error);
    showError(error, "Não foi possível terminar a sessão.");
  }
});



onAuthStateChanged(auth, async (user) => {
  if (user) {
    state.user = user;

    console.log("LOGIN FIREBASE CONFIRMADO:", user.uid);

    try {
      await loadData();

      showApp();
      applySalonSettings();
      setupNavigation();
      setupAgenda();
      setupForms();
      setupMobileMenu();
      setupDialogButtons();

      renderAll();

      notify("Sessão iniciada com sucesso.");

    } catch (error) {
      console.error("Erro ao carregar dados do Firestore:", error);
      console.error("DETALHES DO ERRO:", error.code, error.message);

      const errorMessage = $("loginError");

     if (errorMessage) {
  errorMessage.textContent =
    error?.message?.includes("período experimental") ||
    error?.message?.includes("outro dispositivo")
      ? error.message
      : "Não foi possível carregar os dados do salão. Verifique a ligação e as permissões do Firebase.";
}

      state.user = null;

      try {
        await signOut(auth);
      } catch (signOutError) {
        console.error("Erro ao terminar sessão:", signOutError);
      }

      hideLoading();
    }

  } else {
    state.user = null;

    appScreen?.setAttribute("hidden", "");
    appScreen?.classList.add("hidden");

    loginScreen?.removeAttribute("hidden");
    loginScreen?.classList.remove("hidden");

    window.scrollTo(0, 0);

    hideLoading();
  }
});



/* =========================================
   7. CONFIGURAÇÕES DO SALÃO
========================================= */

function applySalonSettings() {
  const name = state.salon.name || "EBS Beauty Essencial";

  if ($("salonName")) {
    $("salonName").textContent = name;
  }

  if ($("settingSalonName")) {
    $("settingSalonName").value = name;
  }

  if ($("bufferMinutes")) {
    $("bufferMinutes").value = state.bufferMinutes;
  }
}

$("saveSettingsBtn")?.addEventListener("click", async () => {
  const name = $("settingSalonName")?.value.trim();
  const buffer = Number($("bufferMinutes")?.value || 0);

  if (!name) {
    notify("Indique o nome do salão.", "error");
    return;
  }

  if (buffer < 0 || buffer > 120) {
    notify("O intervalo deve estar entre 0 e 120 minutos.", "error");
    return;
  }

  const previousName = state.salon.name;
  const previousBuffer = state.bufferMinutes;

  state.salon.name = name;
  state.bufferMinutes = buffer;

  const saved = await saveData();

  if (!saved) {
    state.salon.name = previousName;
    state.bufferMinutes = previousBuffer;
    applySalonSettings();
    return;
  }

  applySalonSettings();
  notify("Configurações guardadas com sucesso.");
});

/* =========================================
   8. NAVEGAÇÃO
========================================= */

function setupNavigation() {
  document.querySelectorAll("[data-page]").forEach((button) => {
    button.addEventListener("click", () => {
      openPage(button.dataset.page);
    });
  });
}


function openPage(page) {
  state.activePage = page;

  document.querySelectorAll(".page").forEach((element) => {
    element.classList.remove("active");
  });

  $(`page-${page}`)?.classList.add("active");

  document.querySelectorAll("[data-page]").forEach((button) => {
    button.classList.toggle("active", button.dataset.page === page);
  });

  const titles = {
    agenda: "Agenda",
    clients: "Clientes",
    services: "Serviços",
    team: "Equipa",
    settings: "Configurações",
    history: "Histórico de marcações"
  };

  if ($("pageTitle")) {
    $("pageTitle").textContent = titles[page] || "EBS Essencial";
  }

  if (page === "history") {
    renderCancelledAppointments();
  }

  const sidebar = $("sidebar");
  const menuButton = $("mobileMenuBtn");

  sidebar?.classList.remove("open");

  if (sidebar) {
    sidebar.style.left = "";
  }

  menuButton?.setAttribute("aria-expanded", "false");
}

/* =========================================
   9. MENU MOBILE — CORREÇÃO
========================================= */

function setupMobileMenu() {
  const button = $("mobileMenuBtn");
  const sidebar = $("sidebar");

  if (!button || !sidebar) {
    console.error("Botão ou menu lateral não encontrado.");
    return;
  }

  button.onclick = (event) => {
    event.preventDefault();
    event.stopPropagation();

    const opened = !sidebar.classList.contains("open");

    sidebar.classList.toggle("open", opened);
    button.setAttribute("aria-expanded", String(opened));

    sidebar.style.left = opened ? "0px" : "";
  };

  document.addEventListener("click", (event) => {
    if (!sidebar.classList.contains("open")) return;

    if (
      !sidebar.contains(event.target) &&
      !button.contains(event.target)
    ) {
      sidebar.classList.remove("open");
      sidebar.style.left = "";
      button.setAttribute("aria-expanded", "false");
    }
  });
}

/* =========================================
   10. ATUALIZAÇÃO GERAL
========================================= */

function renderAll() {
  applySalonSettings();
  renderCalendar();
  renderClients();
  renderServices();
  renderProfessionals();
  refreshAppointmentOptions();
}


/* =========================================
   11. AGENDA
========================================= */

function setupAgenda() {
  const prevButton = $("prevDateBtn");
  const nextButton = $("nextDateBtn");
  const todayButton = $("todayBtn");
  const dateInput = $("agendaDate");
  const professionalFilter = $("professionalFilter");
  const newAppointmentButton = $("newAppointmentBtn");

  if (prevButton) {
    prevButton.onclick = () => moveCalendar(-1);
  }

  if (nextButton) {
    nextButton.onclick = () => moveCalendar(1);
  }

  if (todayButton) {
    todayButton.onclick = () => {
      state.currentDate = new Date();
      renderCalendar();
    };
  }

  document.querySelectorAll("[data-view]").forEach((button) => {
    button.onclick = () => {
      state.currentView = button.dataset.view;

      document.querySelectorAll("[data-view]").forEach((item) => {
        item.classList.toggle("active", item === button);
      });

      renderCalendar();
    };
  });

  if (dateInput) {
    dateInput.onchange = (event) => {
      if (event.target.value) {
        state.currentDate = parseDate(event.target.value);
        renderCalendar();
      }
    };
  }

  if (professionalFilter) {
    professionalFilter.onchange = renderCalendar;
  }

  if (newAppointmentButton) {
    newAppointmentButton.onclick = () => {
      openAppointmentDialog();
    };
  }

  renderCalendar();
}

function moveCalendar(direction) {
  const date = new Date(state.currentDate);

  if (state.currentView === "day") {
    date.setDate(date.getDate() + direction);
  } else if (state.currentView === "week") {
    date.setDate(date.getDate() + direction * 7);
  } else {
    date.setMonth(date.getMonth() + direction);
  }

  state.currentDate = date;
  renderCalendar();
}


function renderCalendar() {
  const canvas = $("calendarCanvas");
  if (!canvas) return;

  const label = $("currentDateLabel");
  const dateInput = $("agendaDate");

  if (label) {
    if (state.currentView === "month") {
      label.textContent = new Intl.DateTimeFormat("pt-PT", {
        month: "long",
        year: "numeric"
      }).format(state.currentDate);
    } else {
      label.textContent = formatDate(state.currentDate);
    }
  }

  if (dateInput) {
    dateInput.value = dateKey(state.currentDate);
  }

  if ($("todayLabel")) {
    $("todayLabel").textContent = formatTopbarDate(new Date());
  }

  if (state.currentView === "day") {
    renderDayView(canvas);
  } else if (state.currentView === "week") {
    renderWeekView(canvas);
  } else {
    renderMonthView(canvas);
  }
}


function getVisibleProfessionals() {
  const selected = $("professionalFilter")?.value || "all";

  if (selected === "all") {
    return state.professionals.filter((person) => person.active !== false);
  }

  return state.professionals.filter((person) => person.id === selected);
}

function getAppointmentsForDate(date) {
  const key = dateKey(date);

  return state.appointments.filter((appointment) => {
    return appointment.date === key &&
      appointment.status !== "Cancelado";
  });
}

function getProfessionalName(id) {
  return state.professionals.find((person) => person.id === id)?.name || "Profissional";
}

function getClientName(id) {
  return state.clients.find((client) => client.id === id)?.name || "Cliente";
}

function getServiceName(id) {
  return state.services.find((service) => service.id === id)?.name || "Serviço";
}

function appointmentStatusClass(status) {
  const classes = {
    "Agendado": "agendado",
    "Confirmado": "confirmado",
    "Em atendimento": "em-atendimento",
    "Concluído": "concluido",
    "Cancelado": "cancelado",
    "Não compareceu": "nao-compareceu"
  };

  return classes[status] || "agendado";
}



function appointmentButton(appointment, spanDuration = false, offsetMinutes = 0) {
  const whatsappLabels = {
    not_sent: "WhatsApp: por enviar",
    pending: "WhatsApp: aguardando confirmação",
    confirmed: "WhatsApp: cliente confirmado"
  };

  const whatsappStatus = appointment.whatsappStatus || "not_sent";
  const duration = Number(appointment.duration || 30);
  const startTime = appointment.time || "00:00";
  const endTime = minutesToTime(timeToMinutes(startTime) + duration);

  const height = Math.max(30, duration * (65 / 60) - 6);
  const top = 3 + offsetMinutes * (65 / 60);
  const isShort = duration <= 30;

  const spanStyle = spanDuration
    ? `style="top:${top}px;height:${height}px"`
    : "";

  const spanClass = spanDuration
    ? (isShort ? " spans-duration short-appointment" : " spans-duration")
    : "";

  return `
    <button type="button"
      class="appointment-block${spanClass}"
      ${spanStyle}
      data-edit-appointment="${escapeHTML(appointment.id)}">

      <strong>
        ${escapeHTML(startTime)} – ${escapeHTML(endTime)}
        · ${escapeHTML(getClientName(appointment.clientId))}
      </strong>

      ${isShort ? "" : `
        <small>${escapeHTML(getServiceName(appointment.serviceId))}</small>
        <small>${escapeHTML(appointment.status || "Agendado")}</small>
        <small>${whatsappLabels[whatsappStatus] || whatsappLabels.not_sent}</small>
      `}
    </button>
  `;
}

function attachAppointmentClicks(container) {
  container.querySelectorAll("[data-edit-appointment]").forEach((button) => {
    button.addEventListener("click", (event) => {
      event.stopPropagation();

      const appointment = state.appointments.find(
        (item) => item.id === button.dataset.editAppointment
      );

      if (appointment) openAppointmentDialog(appointment);
    });
  });
}

/* =========================================
   12. VISTA DIÁRIA
========================================= */

function renderDayView(canvas) {
  const professionals = getVisibleProfessionals();
  const appointments = getAppointmentsForDate(state.currentDate);

  if (!professionals.length) {
    canvas.innerHTML = `
      <div class="empty-state">
        <strong>Sem profissionais</strong>
        Adicione profissionais na secção Equipa para começar a utilizar a agenda.
      </div>
    `;
    return;
  }

  const startHour = 8;
  const endHour = 20;

  canvas.innerHTML = `
    <div class="day-grid">
      <div class="day-grid-header"
        style="--professional-count:${professionals.length}">
        <div>Hora</div>
        ${professionals.map((person) => `
          <div>${escapeHTML(person.name)}</div>
        `).join("")}
      </div>

      <div class="day-grid-inner"
        style="--professional-count:${professionals.length}">

        ${Array.from({ length: endHour - startHour }, (_, index) => {
          const hour = startHour + index;

          return `
            <div class="time-cell">
              ${String(hour).padStart(2, "0")}:00
            </div>

            ${professionals.map((person) => {
             const matching = appointments.filter((appointment) => {
  return appointment.professionalId === person.id &&
    Math.floor(timeToMinutes(appointment.time) / 60) === hour;
});

              return `
                <div class="slot-cell"
                  data-slot-date="${dateKey(state.currentDate)}"
                  data-slot-time="${String(hour).padStart(2, "0")}:00"
                  data-slot-professional="${escapeHTML(person.id)}">

             ${matching.map((appointment) =>
  appointmentButton(
    appointment,
    true,
    timeToMinutes(appointment.time) % 60
  )
).join("")}
                </div>
              `;
            }).join("")}
          `;
        }).join("")}
      </div>
    </div>
  `;

  attachAppointmentClicks(canvas);

  canvas.querySelectorAll("[data-slot-date]").forEach((slot) => {
    slot.addEventListener("dblclick", () => {
      openAppointmentDialog(null, {
        date: slot.dataset.slotDate,
        time: slot.dataset.slotTime,
        professionalId: slot.dataset.slotProfessional
      });
    });
  });
}

/* =========================================
   13. VISTA SEMANAL
========================================= */

function getStartOfWeek(date) {
  const result = new Date(date);
  const day = result.getDay();

  result.setDate(result.getDate() - (day === 0 ? 6 : day - 1));
  result.setHours(0, 0, 0, 0);

  return result;
}

function renderWeekView(canvas) {
  const start = getStartOfWeek(state.currentDate);
  const professionals = getVisibleProfessionals();

  canvas.innerHTML = `
    <div class="week-grid">

      ${Array.from({ length: 7 }, (_, index) => {
        const day = addDays(start, index);
        const appointments = getAppointmentsForDate(day);

        return `
          <div class="week-day">
            <div class="week-day-header">
              ${new Intl.DateTimeFormat("pt-PT", {
                weekday: "short"
              }).format(day)}
              <small>${formatShortDate(day)}</small>
            </div>

            ${appointments
              .filter((appointment) => {
                return professionals.some(
                  (person) => person.id === appointment.professionalId
                );
              })
              .sort((a, b) => {
                return timeToMinutes(a.time) - timeToMinutes(b.time);
              })
              .map((appointment) => `
                <div class="week-event">
                  ${appointmentButton(appointment)}
                  <small>
                    ${escapeHTML(getProfessionalName(appointment.professionalId))}
                  </small>
                </div>
              `).join("")}
          </div>
        `;
      }).join("")}

    </div>
  `;

  attachAppointmentClicks(canvas);
}

/* =========================================
   14. VISTA MENSAL
========================================= */

function renderMonthView(canvas) {
  const year = state.currentDate.getFullYear();
  const month = state.currentDate.getMonth();

  const firstDay = new Date(year, month, 1);
  const startOffset = (firstDay.getDay() + 6) % 7;
  const gridStart = addDays(firstDay, -startOffset);

  const professionals = getVisibleProfessionals();

  const weekdays = ["Seg", "Ter", "Qua", "Qui", "Sex", "Sáb", "Dom"];

  canvas.innerHTML = `
    <div class="month-grid">

      ${weekdays.map((day) => `
        <div class="month-weekday">${day}</div>
      `).join("")}

      ${Array.from({ length: 42 }, (_, index) => {
        const day = addDays(gridStart, index);

        const appointments = getAppointmentsForDate(day).filter((appointment) => {
          return professionals.some(
            (person) => person.id === appointment.professionalId
          );
        });

        const isToday = dateKey(day) === dateKey(new Date());
        const outsideMonth = day.getMonth() !== month;

        return `
          <div class="month-day
            ${isToday ? "today" : ""}
            ${outsideMonth ? "outside-month" : ""}">

            <div class="month-day-number">${day.getDate()}</div>

            ${appointments.slice(0, 3).map((appointment) => `
              <button type="button"
                class="month-event"
                data-edit-appointment="${escapeHTML(appointment.id)}">
                ${escapeHTML(appointment.time)}
                ${escapeHTML(getClientName(appointment.clientId))}
              </button>
            `).join("")}

            ${appointments.length > 3
              ? `<small>+${appointments.length - 3} mais</small>`
              : ""}
          </div>
        `;
      }).join("")}

    </div>
  `;

  attachAppointmentClicks(canvas);

  canvas.querySelectorAll(".month-day").forEach((element, index) => {
    element.addEventListener("dblclick", () => {
      const day = addDays(gridStart, index);

      state.currentDate = day;
      state.currentView = "day";

      document.querySelectorAll("[data-view]").forEach((button) => {
        button.classList.toggle("active", button.dataset.view === "day");
      });

      renderCalendar();
    });
  });
}

/* =========================================
   15. OPÇÕES DOS FORMULÁRIOS
========================================= */

function refreshAppointmentOptions() {
  const clientSelect = $("appointmentClient");
  const professionalSelect = $("appointmentProfessional");
  const serviceSelect = $("appointmentService");
  const filter = $("professionalFilter");

  if (clientSelect) {
    const selected = clientSelect.value;

    clientSelect.innerHTML =
      `<option value="">Selecionar cliente</option>` +
      state.clients.map((client) => `
        <option value="${escapeHTML(client.id)}">
          ${escapeHTML(client.name)}
        </option>
      `).join("");

    clientSelect.value = selected;
  }

  if (professionalSelect) {
    const selected = professionalSelect.value;

    professionalSelect.innerHTML =
      `<option value="">Selecionar profissional</option>` +
      state.professionals
        .filter((person) => person.active !== false)
        .map((person) => `
          <option value="${escapeHTML(person.id)}">
            ${escapeHTML(person.name)}
          </option>
        `).join("");

    professionalSelect.value = selected;
  }

  if (serviceSelect) {
    const selected = serviceSelect.value;

    serviceSelect.innerHTML =
      `<option value="">Selecionar serviço</option>` +
      state.services.map((service) => `
        <option value="${escapeHTML(service.id)}">
          ${escapeHTML(service.name)}
        </option>
      `).join("");

    serviceSelect.value = selected;
  }

  if (filter) {
    const selected = filter.value || "all";

    filter.innerHTML =
      `<option value="all">Todos os profissionais</option>` +
      state.professionals
        .filter((person) => person.active !== false)
        .map((person) => `
          <option value="${escapeHTML(person.id)}">
            ${escapeHTML(person.name)}
          </option>
        `).join("");

    filter.value = selected;
  }
}

/* =========================================
   16. JANELA DE MARCAÇÃO
========================================= */

function openAppointmentDialog(appointment = null, preset = {}) {
  const dialog = $("appointmentDialog");
  const form = $("appointmentForm");

  if (!dialog || !form) {
    notify("A janela de marcação não foi encontrada.", "error");
    return;
  }

  refreshAppointmentOptions();
  form.reset();

  $("appointmentId").value = appointment?.id || "";
  $("appointmentDate").value =
    appointment?.date || preset.date || dateKey(state.currentDate);

  $("appointmentTime").value =
    appointment?.time || preset.time || "09:00";

  $("appointmentClient").value = appointment?.clientId || "";
  $("appointmentProfessional").value =
    appointment?.professionalId || preset.professionalId || "";

  $("appointmentService").value = appointment?.serviceId || "";
  $("appointmentDuration").value = appointment?.duration || 30;
  $("appointmentStatus").value = appointment?.status || "Agendado";
  $("appointmentValue").value = appointment?.value ?? "";
  $("appointmentNotes").value = appointment?.notes || "";

  const title = $("appointmentDialogTitle");

  if (title) {
    title.textContent = appointment ? "Editar marcação" : "Nova marcação";
  }

  $("deleteAppointmentBtn")?.classList.toggle("hidden", !appointment);

  updateWhatsAppPanel(appointment);

  if (typeof dialog.showModal === "function") {
    if (!dialog.open) dialog.showModal();
  } else {
    dialog.setAttribute("open", "");
  }
}


function updateWhatsAppPanel(appointment = null) {
  const status = $("whatsappStatus");
  const sendButton = $("whatsappAppointmentBtn");
  const registerButton = $("markWhatsAppSentBtn");
  const confirmButton = $("confirmClientBtn");
  const history = $("whatsappHistory");

  const saved = Boolean(appointment?.id);
  const whatsappStatus = appointment?.whatsappStatus || "not_sent";

  if (status) {
    if (!saved) {
      status.textContent = "Guarde a marcação antes de utilizar o WhatsApp.";
    } else if (whatsappStatus === "confirmed") {
      status.textContent = "Cliente confirmado pelo WhatsApp.";
    } else if (whatsappStatus === "pending") {
      const date = appointment.whatsappSentAt
        ? new Date(appointment.whatsappSentAt).toLocaleString("pt-PT")
        : "";

      status.textContent = `Mensagem registada como enviada. ${date}`;
    } else {
      status.textContent = "Ainda não foi enviada nenhuma mensagem.";
    }
  }

  if (sendButton) {
    sendButton.disabled = !saved;
  }

  if (registerButton) {
    registerButton.disabled = !saved;
  }

  if (confirmButton) {
    confirmButton.disabled = !saved || whatsappStatus === "confirmed";
  }

  if (history) {
    const events = Array.isArray(appointment?.whatsappHistory)
      ? appointment.whatsappHistory
      : [];

    history.innerHTML = events.length
      ? events.map(event => {
          const date = event.at && !isNaN(new Date(event.at).getTime())
            ? new Date(event.at).toLocaleString("pt-PT")
            : "Data não disponível";

          return `
            <div class="whatsapp-history-item">
              <strong>${escapeHTML(event.description || "Registo WhatsApp")}</strong>
              <small>${escapeHTML(date)}</small>
            </div>
          `;
        }).join("")
      : "<p>Ainda não existem registos de WhatsApp.</p>";
  }
}

function closeAppointmentDialog() {
  const dialog = $("appointmentDialog");

  if (!dialog) return;

  if (typeof dialog.close === "function") {
    dialog.close();
  } else {
    dialog.removeAttribute("open");
  }
}

function setupDialogButtons() {
  $("closeAppointmentDialog")?.addEventListener("click", closeAppointmentDialog);
  $("cancelAppointment")?.addEventListener("click", closeAppointmentDialog);

  $("appointmentDialog")?.addEventListener("click", (event) => {
    if (event.target === $("appointmentDialog")) {
      closeAppointmentDialog();
    }
  });
}

/* =========================================
   17. FORMULÁRIOS
========================================= */


function setupForms() {
  setupAppointmentForm();
  setupClientForm();
  setupServiceForm();
  setupProfessionalForm();
  setupDeleteAppointment();
  setupWhatsAppButton();
  setupEditItemDialog();
}

function openEditItemDialog(type, item) {
  const dialog = $("editItemDialog");
  const fields = $("editItemFields");
  const title = $("editItemTitle");

  if (!dialog || !fields || !title) return;

  const configurations = {
    client: {
      title: "Editar cliente",
      fields: [
        { key: "name", label: "Nome do cliente", type: "text", required: true },
        { key: "phone", label: "Telefone / WhatsApp", type: "tel" },
        { key: "email", label: "E-mail", type: "email" }
      ]
    },
    service: {
      title: "Editar serviço",
      fields: [
        { key: "name", label: "Nome do serviço", type: "text", required: true },
        { key: "duration", label: "Duração (minutos)", type: "number", min: 5, max: 600, required: true },
        { key: "price", label: "Preço (€)", type: "number", min: 0, step: "0.01" }
      ]
    },
    professional: {
      title: "Editar profissional",
      fields: [
        { key: "name", label: "Nome do profissional", type: "text", required: true },
        { key: "start", label: "Início do horário", type: "time", required: true },
        { key: "end", label: "Fim do horário", type: "time", required: true },
        {
          key: "active",
          label: "Estado",
          type: "select",
          options: [
            { value: "true", label: "Ativo" },
            { value: "false", label: "Inativo" }
          ]
        }
      ]
    }
  };

  const config = configurations[type];
  if (!config) return;

  title.textContent = config.title;
  $("editItemId").value = item.id;
  $("editItemType").value = type;

  fields.innerHTML = config.fields.map((field) => {
    const value = item[field.key] ?? "";

    if (field.type === "select") {
      return `
        <label>
          ${field.label}
          <select data-edit-field="${field.key}">
            ${field.options.map((option) => `
              <option value="${option.value}"
                ${String(value) === option.value ? "selected" : ""}>
                ${option.label}
              </option>
            `).join("")}
          </select>
        </label>
      `;
    }

    return `
      <label>
        ${field.label}
        <input
          type="${field.type}"
          data-edit-field="${field.key}"
          value="${escapeHTML(String(value))}"
          ${field.required ? "required" : ""}
          ${field.min !== undefined ? `min="${field.min}"` : ""}
          ${field.max !== undefined ? `max="${field.max}"` : ""}
          ${field.step !== undefined ? `step="${field.step}"` : ""}
        >
      </label>
    `;
  }).join("");

  if (!dialog.open) dialog.showModal();
}

function setupEditItemDialog() {
  const dialog = $("editItemDialog");
  const form = $("editItemForm");

  if (!dialog || !form) return;

  $("closeEditItemDialog")?.addEventListener("click", () => {
    dialog.close();
  });

  $("cancelEditItem")?.addEventListener("click", () => {
    dialog.close();
  });

  form.addEventListener("submit", async (event) => {
    event.preventDefault();

    const id = $("editItemId").value;
    const type = $("editItemType").value;

    const collections = {
      client: state.clients,
      service: state.services,
      professional: state.professionals
    };

    const renderers = {
      client: renderClients,
      service: renderServices,
      professional: renderProfessionals
    };

    const item = collections[type]?.find((entry) => entry.id === id);

    if (!item) {
      notify("Não foi possível localizar o registo.", "error");
      return;
    }

    const previous = { ...item };

    const fields = form.querySelectorAll("[data-edit-field]");

    fields.forEach((field) => {
      const key = field.dataset.editField;

      if (key === "duration" || key === "price") {
        item[key] = Number(field.value || 0);
      } else if (key === "active") {
        item[key] = field.value === "true";
      } else {
        item[key] = field.value.trim();
      }
    });

    if (!item.name) {
      Object.assign(item, previous);
      notify("O nome é obrigatório.", "error");
      return;
    }

    if (type === "service" &&
        (item.duration < 5 || item.duration > 600 || item.price < 0)) {
      Object.assign(item, previous);
      notify("Verifique a duração e o preço do serviço.", "error");
      return;
    }

    if (type === "professional" &&
        timeToMinutes(item.start) >= timeToMinutes(item.end)) {
      Object.assign(item, previous);
      notify("O fim do horário deve ser posterior ao início.", "error");
      return;
    }

    const saved = await saveData();

    if (!saved) {
      Object.assign(item, previous);
      renderers[type]();
      return;
    }

    renderers[type]();

    if (type === "client" || type === "service" || type === "professional") {
      refreshAppointmentOptions();
    }

    if (type === "professional") {
      renderCalendar();
    }

    dialog.close();
    notify("Alterações guardadas com sucesso.");
  });
}





/* =========================================
   18. GUARDAR MARCAÇÕES
========================================= */


function setupAppointmentForm() {
  const form = $("appointmentForm");
  if (!form) return;

  form.addEventListener("submit", async (event) => {
    event.preventDefault();

    const id = $("appointmentId").value;

    const appointment = {
      clientId: $("appointmentClient").value,
      professionalId: $("appointmentProfessional").value,
      serviceId: $("appointmentService").value,
      date: $("appointmentDate").value,
      time: $("appointmentTime").value,
      duration: Number($("appointmentDuration").value || 30),
      status: $("appointmentStatus").value || "Agendado",
      value: Number($("appointmentValue").value || 0),
      notes: $("appointmentNotes").value.trim()
    };

    if (
      !appointment.clientId ||
      !appointment.professionalId ||
      !appointment.serviceId ||
      !appointment.date ||
      !appointment.time
    ) {
      notify("Preencha todos os campos obrigatórios.", "error");
      return;
    }

    if (
      appointment.duration < 5 ||
      appointment.duration > 600 ||
      appointment.value < 0
    ) {
      notify("Verifique a duração e o valor da marcação.", "error");
      return;
    }

    if (!validateAppointment(appointment, id)) return;

    const previousAppointments = state.appointments.map(
      (item) => ({ ...item })
    );

    if (id) {
      const index = state.appointments.findIndex(
        (item) => item.id === id
      );

      if (index === -1) {
        notify("Marcação não encontrada.", "error");
        return;
      }

      const previous = state.appointments[index];

      state.appointments[index] = {
        ...previous,
        ...appointment,
        whatsappStatus: previous.whatsappStatus || "not_sent",
        whatsappSentAt: previous.whatsappSentAt || null,
        confirmedAt: previous.confirmedAt || null
      };

      if (appointment.status === "Confirmado") {
        state.appointments[index].whatsappStatus = "confirmed";
        state.appointments[index].confirmedAt =
          previous.confirmedAt || new Date().toISOString();
      }

    } else {
      state.appointments.push({
        id: createId(),
        ...appointment,
        whatsappStatus: appointment.status === "Confirmado"
          ? "confirmed"
          : "not_sent",
        whatsappSentAt: null,
        confirmedAt: appointment.status === "Confirmado"
          ? new Date().toISOString()
          : null,
        createdAt: new Date().toISOString()
      });
    }

    const saved = await saveData();

    if (!saved) {
      state.appointments = previousAppointments;
      renderCalendar();
      return;
    }

    renderCalendar();
    closeAppointmentDialog();

    notify(
      id
        ? "Marcação atualizada no Firebase."
        : "Marcação guardada no Firebase."
    );
  });
}

/* =========================================
   19. VALIDAÇÃO DE HORÁRIOS
========================================= */


function validateAppointment(appointment, currentId = null) {
  const professional = state.professionals.find(
    (person) => person.id === appointment.professionalId
  );

  if (!professional) {
    notify("Selecione um profissional válido.", "error");
    return false;
  }

  const start = timeToMinutes(appointment.time);
  const end = start + appointment.duration;

  const workingStart = timeToMinutes(professional.start || "08:00");
  const workingEnd = timeToMinutes(professional.end || "17:00");

  // Verifica se está dentro do horário de trabalho.
  if (start < workingStart || end > workingEnd) {
    notify(
      `Conflito de horário: ${professional.name} trabalha entre ${professional.start || "08:00"} e ${professional.end || "17:00"}.`,
      "error"
    );
    return false;
  }

  const buffer = Number(state.bufferMinutes || 0);

  // Procura uma marcação que entre em conflito.
  const conflict = state.appointments.find((existing) => {
    if (existing.id === currentId) return false;

    if (existing.professionalId !== appointment.professionalId) {
      return false;
    }

    if (existing.date !== appointment.date) return false;

    if (["Cancelado", "Não compareceu"].includes(existing.status)) {
      return false;
    }

    const existingStart = timeToMinutes(existing.time);
    const existingEnd =
      existingStart + Number(existing.duration || 30);

    return (
      start < existingEnd + buffer &&
      end > existingStart - buffer
    );
  });

  if (conflict) {
    const existingStart = timeToMinutes(conflict.time);
    const existingEnd =
      existingStart + Number(conflict.duration || 30);

    const directOverlap =
      start < existingEnd && end > existingStart;

    const clientName = getClientName(conflict.clientId);
    const serviceName = getServiceName(conflict.serviceId);
    const date = formatDate(parseDate(conflict.date));

    if (directOverlap) {
      notify(
        `CONFLITO DE HORÁRIO: ${professional.name} já tem uma marcação com ${clientName}, das ${conflict.time} às ${minutesToTime(existingEnd)} (${serviceName}), em ${date}.`,
        "error"
      );
    } else {
      notify(
        `INTERVALO DE SEGURANÇA: existe uma marcação de ${clientName} às ${conflict.time}. É necessário respeitar o intervalo de ${buffer} minutos.`,
        "error"
      );
    }

    return false;
  }

  return true;
}


/* =========================================
   20. APAGAR MARCAÇÃO
========================================= */


function setupDeleteAppointment() {
  $("deleteAppointmentBtn")?.addEventListener("click", async () => {
    const id = $("appointmentId")?.value;

    if (!id) return;

    if (!confirm("Tem a certeza de que pretende apagar esta marcação?")) {
      return;
    }

    const previousAppointments = [...state.appointments];

    state.appointments = state.appointments.filter(
      (appointment) => appointment.id !== id
    );

    const saved = await saveData();

    if (!saved) {
      state.appointments = previousAppointments;
      renderCalendar();
      return;
    }

    renderCalendar();
    closeAppointmentDialog();

    notify("Marcação apagada com sucesso.");
  });
}


/* =========================================
   21. WHATSAPP
========================================= */

function normalizeWhatsAppPhone(phone) {
  let number = String(phone || "").replace(/\D/g, "");

  if (number.startsWith("00")) {
    number = number.slice(2);
  }

  if (number.length === 9) {
    number = "351" + number;
  }

  return number;
}

function setupWhatsAppButton() {
  $("whatsappAppointmentBtn")?.addEventListener("click", () => {
    const appointmentId = $("appointmentId")?.value;

    const appointment = state.appointments.find(
      (item) => item.id === appointmentId
    );

    if (!appointment) {
      notify("Guarde primeiro a marcação.", "error");
      return;
    }

    const client = state.clients.find(
      (item) => item.id === appointment.clientId
    );

    if (!client?.phone) {
      notify("Este cliente não tem número de telefone registado.", "error");
      return;
    }

    const phone = normalizeWhatsAppPhone(client.phone);

    if (phone.length < 10) {
      notify("O número de telefone não é válido.", "error");
      return;
    }

    const service = state.services.find(
      (item) => item.id === appointment.serviceId
    );

    const formattedDate = appointment.date
      ? new Intl.DateTimeFormat("pt-PT").format(
          parseDate(appointment.date)
        )
      : "";

    const message =
      `Olá, ${client.name}! 😊\n\n` +
      `Gostaríamos de confirmar a sua marcação:\n` +
      `Serviço: ${service?.name || "Serviço"}\n` +
      `Data: ${formattedDate}\n` +
      `Hora: ${appointment.time}\n\n` +
      `Por favor, responda a esta mensagem para confirmar. Obrigado!`;

    const whatsappUrl =
      `https://wa.me/${phone}?text=${encodeURIComponent(message)}`;

    window.open(whatsappUrl, "_blank");

    notify(
      "Mensagem preparada. Aguarde a resposta do cliente para confirmar."
    );
  });

 
$("markWhatsAppSentBtn")?.addEventListener("click", async () => {
  const id = $("appointmentId")?.value;

  const appointment = state.appointments.find(
    (item) => item.id === id
  );

  if (!appointment) {
    notify("Marcação não encontrada.", "error");
    return;
  }

  const previous = {
    whatsappStatus: appointment.whatsappStatus,
    whatsappSentAt: appointment.whatsappSentAt,
    whatsappHistory: [...(appointment.whatsappHistory || [])]
  };

  const now = new Date().toISOString();

  appointment.whatsappSentAt = now;

  if (appointment.whatsappStatus !== "confirmed") {
    appointment.whatsappStatus = "pending";
  }

  appointment.whatsappHistory = [
    ...(appointment.whatsappHistory || []),
    {
      type: "sent",
      description: "Envio registado pelo salão",
      at: now
    }
  ];

  const saved = await saveData();

  if (!saved) {
    appointment.whatsappStatus = previous.whatsappStatus;
    appointment.whatsappSentAt = previous.whatsappSentAt;
    appointment.whatsappHistory = previous.whatsappHistory;
    return;
  }

  updateWhatsAppPanel(appointment);
  renderCalendar();

  notify("Envio registado no histórico.");
});


$("confirmClientBtn")?.addEventListener("click", async () => {
  const id = $("appointmentId")?.value;

  const appointment = state.appointments.find(
    (item) => item.id === id
  );

  if (!appointment) {
    notify("Marcação não encontrada.", "error");
    return;
  }

  if (appointment.whatsappStatus === "confirmed") {
    notify("Este cliente já está confirmado.");
    return;
  }

  const previous = {
    status: appointment.status,
    whatsappStatus: appointment.whatsappStatus,
    confirmedAt: appointment.confirmedAt,
    whatsappHistory: [...(appointment.whatsappHistory || [])]
  };

  const now = new Date().toISOString();

  appointment.status = "Confirmado";
  appointment.whatsappStatus = "confirmed";
  appointment.confirmedAt = now;

  appointment.whatsappHistory = [
    ...(appointment.whatsappHistory || []),
    {
      type: "confirmed",
      description: "Cliente confirmado pelo salão",
      at: now
    }
  ];

  $("appointmentStatus").value = "Confirmado";

  const saved = await saveData();

  if (!saved) {
    appointment.status = previous.status;
    appointment.whatsappStatus = previous.whatsappStatus;
    appointment.confirmedAt = previous.confirmedAt;
    appointment.whatsappHistory = previous.whatsappHistory;

    $("appointmentStatus").value = previous.status;
    return;
  }

  updateWhatsAppPanel(appointment);
  renderCalendar();

  notify("Confirmação guardada com sucesso.");
});
}


/* =========================================
   22. CLIENTES
========================================= */

function setupClientForm() {
  const form = $("clientForm");
  if (!form) return;

  form.addEventListener("submit", async (event) => {
    event.preventDefault();

    const name = $("clientName").value.trim();
    const phone = $("clientPhone").value.trim();
    const email = $("clientEmail").value.trim();

    if (!name) {
      notify("Indique o nome do cliente.", "error");
      return;
    }

    const client = {
      id: createId(),
      name,
      phone,
      email
    };

    state.clients.push(client);

    const saved = await saveData();

    if (!saved) {
      state.clients = state.clients.filter(
        (item) => item.id !== client.id
      );
      return;
    }

    renderClients();
    refreshAppointmentOptions();

    form.reset();

    notify("Cliente guardado no Firebase com sucesso.");
  });
}


function renderClients() {
  const list = $("clientsList");
  if (!list) return;

  if (!state.clients.length) {
    list.innerHTML = `
      <div class="empty-state">
        <strong>Sem clientes</strong>
        Os clientes adicionados aparecerão aqui.
      </div>
    `;
    return;
  }

  list.innerHTML = state.clients
    .slice()
    .sort((a, b) => (a.name || "").localeCompare(b.name || "", "pt"))
    .map((client) => `
      <div class="list-item">
        <div>
          <strong>${escapeHTML(client.name)}</strong>
          <small>
            ${escapeHTML(client.phone || "Sem telefone")}
            · ${escapeHTML(client.email || "Sem e-mail")}
          </small>
        </div>

        <div>
          <button type="button"
            class="btn btn-small"
            data-edit-client="${escapeHTML(client.id)}">
            Editar
          </button>

          <button type="button"
            class="btn btn-small btn-danger"
            data-delete-client="${escapeHTML(client.id)}">
            Apagar
          </button>
        </div>
      </div>
    `).join("");

 list.querySelectorAll("[data-edit-client]").forEach((button) => {
  button.addEventListener("click", () => {
    const id = button.dataset.editClient;

    const client = state.clients.find(
      (item) => item.id === id
    );

    if (!client) return;

    openEditItemDialog("client", client);
  });
});

  list.querySelectorAll("[data-delete-client]").forEach((button) => {
    button.addEventListener("click", async () => {
      const id = button.dataset.deleteClient;

      if (!confirm("Apagar este cliente?")) return;

      const hasAppointments = state.appointments.some(
        (appointment) => appointment.clientId === id
      );

      if (hasAppointments) {
        notify(
          "Este cliente tem marcações associadas. Apague ou altere primeiro essas marcações.",
          "error"
        );
        return;
      }

      const previousClients = [...state.clients];

      state.clients = state.clients.filter(
        (client) => client.id !== id
      );

      const saved = await saveData();

      if (!saved) {
        state.clients = previousClients;
        renderClients();
        return;
      }

      renderClients();
      refreshAppointmentOptions();

      notify("Cliente apagado com sucesso.");
    });
  });
}


function renderCancelledAppointments() {
  const list = $("cancelledAppointmentsList");
  if (!list) return;

  const cancelled = state.appointments
    .filter((appointment) => appointment.status === "Cancelado")
    .sort((a, b) => {
      return new Date(b.createdAt || b.date) - new Date(a.createdAt || a.date);
    });

  if (!cancelled.length) {
    list.innerHTML = `
      <div class="empty-state">
        <strong>Sem marcações canceladas</strong>
        As marcações canceladas aparecerão aqui.
      </div>
    `;
    return;
  }

  list.innerHTML = cancelled.map((appointment) => {
    const events = Array.isArray(appointment.whatsappHistory)
      ? appointment.whatsappHistory
      : [];

    const historyHTML = events.length
      ? events.map((event) => {
          const date = event.at && !isNaN(new Date(event.at).getTime())
            ? new Date(event.at).toLocaleString("pt-PT")
            : "Data não disponível";

          return `
            <div class="cancelled-history-event">
              <strong>${escapeHTML(event.description || "Registo WhatsApp")}</strong>
              <small>${escapeHTML(date)}</small>
            </div>
          `;
        }).join("")
      : "<p>Esta marcação não tem registos de WhatsApp.</p>";

    return `
      <details class="list-item cancelled-history-card">
        <summary>
          <div>
            <strong>${escapeHTML(getClientName(appointment.clientId))}</strong>
            <small>
              ${escapeHTML(appointment.date || "")}
              · ${escapeHTML(appointment.time || "")}
              · ${escapeHTML(getProfessionalName(appointment.professionalId))}
            </small>
            <small>
              Serviço: ${escapeHTML(getServiceName(appointment.serviceId))}
            </small>
            <small>
              Histórico WhatsApp: ${events.length} registo(s)
            </small>
          </div>
          <span class="badge">Cancelado</span>
        </summary>

        <div class="cancelled-history-details">
          <strong>Histórico completo do WhatsApp</strong>
          ${historyHTML}
        </div>
      </details>
    `;
  }).join("");
}

     
/* =========================================
   23. SERVIÇOS
========================================= */


function setupServiceForm() {
  const form = $("serviceForm");
  if (!form) return;

  form.addEventListener("submit", async (event) => {
    event.preventDefault();

    const name = $("serviceName").value.trim();
    const duration = Number($("serviceDuration").value || 30);
    const price = Number($("servicePrice").value || 0);

    if (!name) {
      notify("Indique o nome do serviço.", "error");
      return;
    }

    if (duration < 5 || duration > 600 || price < 0) {
      notify("Verifique a duração e o preço do serviço.", "error");
      return;
    }

    const service = {
      id: createId(),
      name,
      duration,
      price
    };

    state.services.push(service);

    const saved = await saveData();

    if (!saved) {
      state.services = state.services.filter(
        (item) => item.id !== service.id
      );
      return;
    }

    renderServices();
    refreshAppointmentOptions();

    form.reset();

    notify("Serviço guardado no Firebase com sucesso.");
  });
}

function renderServices() {
  const list = $("servicesList");
  if (!list) return;

  if (!state.services.length) {
    list.innerHTML = `
      <div class="empty-state">
        <strong>Sem serviços</strong>
        Adicione os serviços disponíveis no salão.
      </div>
    `;
    return;
  }

  list.innerHTML = state.services.map((service) => `
    <div class="list-item">
      <div>
        <strong>${escapeHTML(service.name)}</strong>
        <small>
          ${Number(service.duration || 0)} minutos
          · ${Number(service.price || 0).toFixed(2)} €
        </small>
      </div>

      <div class="list-item-actions">
        <button type="button"
          class="btn btn-small"
          data-edit-service="${escapeHTML(service.id)}">
          Editar
        </button>

        <button type="button"
          class="btn btn-small btn-danger"
          data-delete-service="${escapeHTML(service.id)}">
          Apagar
        </button>
      </div>
       </div>
  `).join("");

list.querySelectorAll("[data-edit-service]").forEach((button) => {
  button.addEventListener("click", () => {
    const id = button.dataset.editService;

    const service = state.services.find(
      (item) => item.id === id
    );

    if (!service) return;

    openEditItemDialog("service", service);
  });
});


   
 list.querySelectorAll("[data-delete-service]").forEach((button) => {
  button.addEventListener("click", async () => {
    const id = button.dataset.deleteService;

    if (!confirm("Apagar este serviço?")) return;

    const hasAppointments = state.appointments.some(
      (appointment) => appointment.serviceId === id
    );

    if (hasAppointments) {
      notify(
        "Este serviço tem marcações associadas. Altere primeiro essas marcações.",
        "error"
      );
      return;
    }

    const previousServices = [...state.services];

    state.services = state.services.filter(
      (service) => service.id !== id
    );

    const saved = await saveData();

    if (!saved) {
      state.services = previousServices;
      renderServices();
      return;
    }

    renderServices();
    refreshAppointmentOptions();

    notify("Serviço apagado com sucesso.");
  });
});
}
/* =========================================
   24. PROFISSIONAIS
========================================= */


function setupProfessionalForm() {
  const form = $("professionalForm");
  if (!form) return;

  form.addEventListener("submit", async (event) => {
    event.preventDefault();

    const name = $("professionalName").value.trim();
    const start = $("professionalStart").value || "08:00";
    const end = $("professionalEnd").value || "17:00";

    if (!name) {
      notify("Indique o nome do profissional.", "error");
      return;
    }

    if (timeToMinutes(start) >= timeToMinutes(end)) {
      notify("O fim do horário deve ser posterior ao início.", "error");
      return;
    }

    const professional = {
      id: createId(),
      name,
      start,
      end,
      active: true
    };

    state.professionals.push(professional);

    const saved = await saveData();

    if (!saved) {
      state.professionals = state.professionals.filter(
        (item) => item.id !== professional.id
      );
      return;
    }

    renderProfessionals();
    refreshAppointmentOptions();
    renderCalendar();

    form.reset();

    notify("Profissional guardado no Firebase com sucesso.");
  });
}

function renderProfessionals() {
  const list = $("professionalsList");
  if (!list) return;

  if (!state.professionals.length) {
    list.innerHTML = `
      <div class="empty-state">
        <strong>Sem profissionais</strong>
        Adicione os profissionais do salão.
      </div>
    `;
    return;
  }

  list.innerHTML = state.professionals.map((person) => `
    <div class="list-item">
      <div>
        <strong>${escapeHTML(person.name)}</strong>
        <small>
          ${escapeHTML(person.start || "08:00")}
          – ${escapeHTML(person.end || "17:00")}
        </small>
      </div>

           <div class="list-item-actions">
        <button type="button"
          class="btn btn-small"
          data-edit-professional="${escapeHTML(person.id)}">
          Editar
        </button>

        <button type="button"
          class="btn btn-small btn-danger"
          data-delete-professional="${escapeHTML(person.id)}">
          Apagar
        </button>
      </div>
        </div>
  `).join("");

   list.querySelectorAll("[data-edit-professional]").forEach((button) => {
  button.addEventListener("click", () => {
    const id = button.dataset.editProfessional;

    const professional = state.professionals.find(
      (item) => item.id === id
    );

    if (!professional) return;

    openEditItemDialog("professional", professional);
  });
});

   
  list.querySelectorAll("[data-delete-professional]").forEach((button) => {
  button.addEventListener("click", async () => {
    const id = button.dataset.deleteProfessional;

    const hasAppointments = state.appointments.some(
      (appointment) =>
        appointment.professionalId === id &&
        !["Cancelado", "Não compareceu"].includes(appointment.status)
    );

    if (hasAppointments) {
      notify(
        "Este profissional tem marcações associadas. Não pode ser apagado.",
        "error"
      );
      return;
    }

    if (!confirm("Apagar este profissional?")) return;

    const previousProfessionals = [...state.professionals];

    state.professionals = state.professionals.filter(
      (person) => person.id !== id
    );

    const saved = await saveData();

    if (!saved) {
      state.professionals = previousProfessionals;
      renderProfessionals();
      return;
    }

    renderProfessionals();
    refreshAppointmentOptions();
    renderCalendar();

    notify("Profissional apagado com sucesso.");
  });
});

}
   
/* =========================================
   25. INICIALIZAÇÃO ÚNICA
========================================= */

hideLoading();
if ("serviceWorker" in navigator) {
  window.addEventListener("load", () => {
    navigator.serviceWorker.register("./service-worker.js")
      .then(() => {
        console.log("EBS Beauty: aplicação PWA preparada.");
      })
      .catch((error) => {
        console.error("Erro ao registar PWA:", error);
      });
  });
}
