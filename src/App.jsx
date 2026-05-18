// App.jsx — WC Draft 2026 v2
// Cambios v2:
// - Bombos oficiales FIFA 2026
// - Resultados separados (grupos + eliminatoria)
// - Si nadie puja, equipo vuelve al final de la cola
// - Límite de puja: debe quedar al menos 1 pt por equipo faltante
// - Empate sin contrincantes con fondos: gana el primer pujador del valor

import { useState, useEffect, useRef } from "react";
import { createClient } from "@supabase/supabase-js";

const supabase = createClient(
  import.meta.env.VITE_SUPABASE_URL,
  import.meta.env.VITE_SUPABASE_ANON_KEY
);

async function saveRoom(code, state) {
  await supabase.from("rooms").upsert({ code, state, updated_at: new Date().toISOString() });
}
async function loadRoom(code) {
  const { data } = await supabase.from("rooms").select("state").eq("code", code).single();
  return data ? data.state : null;
}
function subscribeRoom(code, callback) {
  return supabase
    .channel(`room_${code}`)
    .on("postgres_changes", { event: "*", schema: "public", table: "rooms", filter: `code=eq.${code}` },
      (payload) => callback(payload.new.state)
    )
    .subscribe();
}

// ─── PUNTOS POR RESULTADO ─────────────────────────────────────────────────────
// Puntos de grupos (se acumulan con los de eliminatoria)
const GROUP_POINTS = {
  groupFirst: 4,
  groupSecond: 2,
  groupThird: 1, // mejores terceros que clasifican
  groupEliminated: 0,
};
// Puntos de eliminatoria (la mayor ronda alcanzada)
const KNOCKOUT_POINTS = {
  roundOf32: 5,
  roundOf16: 10,
  quarterFinal: 16,
  fourth: 21,
  third: 26,
  runnerUp: 32,
  champion: 40,
  none: 0,
};

const GROUP_RESULTS = [
  { key: "groupFirst", label: "1° de grupo", pts: 4 },
  { key: "groupSecond", label: "2° de grupo", pts: 2 },
  { key: "groupThird", label: "Mejor tercero (clasifica)", pts: 1 },
  { key: "groupEliminated", label: "Eliminado en grupos", pts: 0 },
];
const KNOCKOUT_RESULTS = [
  { key: "none", label: "No avanzó", pts: 0 },
  { key: "roundOf32", label: "Eliminado en 32avos", pts: 5 },
  { key: "roundOf16", label: "Eliminado en Octavos", pts: 10 },
  { key: "quarterFinal", label: "Eliminado en Cuartos", pts: 16 },
  { key: "fourth", label: "4° lugar", pts: 21 },
  { key: "third", label: "3° lugar 🥉", pts: 26 },
  { key: "runnerUp", label: "Finalista 🥈", pts: 32 },
  { key: "champion", label: "Campeón 🏆", pts: 40 },
];

// ─── GRUPOS OFICIALES MUNDIAL 2026 (sorteo confirmado) ────────────────────────
// fifaRank = ranking FIFA estimado al sorteo (orden de subasta de mayor a menor favorito)
const TEAMS = [
  // Grupo A
  { id: 1, name: "México", flag: "🇲🇽", group: "A", host: true, fifaRank: 15 },
  { id: 2, name: "Sudáfrica", flag: "🇿🇦", group: "A", fifaRank: 58 },
  { id: 3, name: "Corea del Sur", flag: "🇰🇷", group: "A", fifaRank: 23 },
  { id: 4, name: "Chequia", flag: "🇨🇿", group: "A", fifaRank: 43 },
  // Grupo B
  { id: 5, name: "Canadá", flag: "🇨🇦", group: "B", host: true, fifaRank: 27 },
  { id: 6, name: "Bosnia y Herzegovina", flag: "🇧🇦", group: "B", fifaRank: 70 },
  { id: 7, name: "Qatar", flag: "🇶🇦", group: "B", fifaRank: 53 },
  { id: 8, name: "Suiza", flag: "🇨🇭", group: "B", fifaRank: 19 },
  // Grupo C
  { id: 9, name: "Brasil", flag: "🇧🇷", group: "C", fifaRank: 5 },
  { id: 10, name: "Marruecos", flag: "🇲🇦", group: "C", fifaRank: 11 },
  { id: 11, name: "Haití", flag: "🇭🇹", group: "C", fifaRank: 85 },
  { id: 12, name: "Escocia", flag: "🏴󠁧󠁢󠁳󠁣󠁴󠁿", group: "C", fifaRank: 39 },
  // Grupo D
  { id: 13, name: "Estados Unidos", flag: "🇺🇸", group: "D", host: true, fifaRank: 14 },
  { id: 14, name: "Paraguay", flag: "🇵🇾", group: "D", fifaRank: 38 },
  { id: 15, name: "Australia", flag: "🇦🇺", group: "D", fifaRank: 26 },
  { id: 16, name: "Turquía", flag: "🇹🇷", group: "D", fifaRank: 25 },
  // Grupo E
  { id: 17, name: "Alemania", flag: "🇩🇪", group: "E", fifaRank: 9 },
  { id: 18, name: "Curazao", flag: "🇨🇼", group: "E", fifaRank: 82 },
  { id: 19, name: "Costa de Marfil", flag: "🇨🇮", group: "E", fifaRank: 41 },
  { id: 20, name: "Ecuador", flag: "🇪🇨", group: "E", fifaRank: 24 },
  // Grupo F
  { id: 21, name: "Países Bajos", flag: "🇳🇱", group: "F", fifaRank: 7 },
  { id: 22, name: "Japón", flag: "🇯🇵", group: "F", fifaRank: 18 },
  { id: 23, name: "Suecia", flag: "🇸🇪", group: "F", fifaRank: 36 },
  { id: 24, name: "Túnez", flag: "🇹🇳", group: "F", fifaRank: 49 },
  // Grupo G
  { id: 25, name: "Bélgica", flag: "🇧🇪", group: "G", fifaRank: 8 },
  { id: 26, name: "Egipto", flag: "🇪🇬", group: "G", fifaRank: 35 },
  { id: 27, name: "Irán", flag: "🇮🇷", group: "G", fifaRank: 21 },
  { id: 28, name: "Nueva Zelanda", flag: "🇳🇿", group: "G", fifaRank: 84 },
  // Grupo H
  { id: 29, name: "España", flag: "🇪🇸", group: "H", fifaRank: 1 },
  { id: 30, name: "Cabo Verde", flag: "🇨🇻", group: "H", fifaRank: 71 },
  { id: 31, name: "Arabia Saudita", flag: "🇸🇦", group: "H", fifaRank: 60 },
  { id: 32, name: "Uruguay", flag: "🇺🇾", group: "H", fifaRank: 16 },
  // Grupo I
  { id: 33, name: "Francia", flag: "🇫🇷", group: "I", fifaRank: 3 },
  { id: 34, name: "Senegal", flag: "🇸🇳", group: "I", fifaRank: 20 },
  { id: 35, name: "Irak", flag: "🇮🇶", group: "I", fifaRank: 56 },
  { id: 36, name: "Noruega", flag: "🇳🇴", group: "I", fifaRank: 30 },
  // Grupo J
  { id: 37, name: "Argentina", flag: "🇦🇷", group: "J", fifaRank: 2 },
  { id: 38, name: "Argelia", flag: "🇩🇿", group: "J", fifaRank: 34 },
  { id: 39, name: "Austria", flag: "🇦🇹", group: "J", fifaRank: 22 },
  { id: 40, name: "Jordania", flag: "🇯🇴", group: "J", fifaRank: 65 },
  // Grupo K
  { id: 41, name: "Portugal", flag: "🇵🇹", group: "K", fifaRank: 6 },
  { id: 42, name: "RD del Congo", flag: "🇨🇩", group: "K", fifaRank: 57 },
  { id: 43, name: "Uzbekistán", flag: "🇺🇿", group: "K", fifaRank: 52 },
  { id: 44, name: "Colombia", flag: "🇨🇴", group: "K", fifaRank: 13 },
  // Grupo L
  { id: 45, name: "Inglaterra", flag: "🏴󠁧󠁢󠁥󠁮󠁧󠁿", group: "L", fifaRank: 4 },
  { id: 46, name: "Croacia", flag: "🇭🇷", group: "L", fifaRank: 10 },
  { id: 47, name: "Ghana", flag: "🇬🇭", group: "L", fifaRank: 73 },
  { id: 48, name: "Panamá", flag: "🇵🇦", group: "L", fifaRank: 33 },
];

// Orden inicial de subasta: del mejor ranking FIFA al peor
const AUCTION_ORDER = TEAMS.slice().sort((a, b) => a.fifaRank - b.fifaRank).map(t => t.id);

const PLAYER_COLORS = [
  { bg: "rgba(77,184,255,0.15)", border: "#4db8ff", text: "#4db8ff", av: "rgba(77,184,255,0.25)" },
  { bg: "rgba(232,192,74,0.15)", border: "#e8c04a", text: "#e8c04a", av: "rgba(232,192,74,0.25)" },
  { bg: "rgba(72,200,120,0.15)", border: "#48c878", text: "#48c878", av: "rgba(72,200,120,0.25)" },
  { bg: "rgba(200,16,46,0.15)", border: "#c8102e", text: "#ff6680", av: "rgba(200,16,46,0.25)" },
  { bg: "rgba(160,100,255,0.15)", border: "#a064ff", text: "#a064ff", av: "rgba(160,100,255,0.25)" },
  { bg: "rgba(64,200,200,0.15)", border: "#40c8c8", text: "#40c8c8", av: "rgba(64,200,200,0.25)" },
  { bg: "rgba(255,140,60,0.15)", border: "#ff8c3c", text: "#ff8c3c", av: "rgba(255,140,60,0.25)" },
  { bg: "rgba(255,100,160,0.15)", border: "#ff64a0", text: "#ff64a0", av: "rgba(255,100,160,0.25)" },
];
const COUNTDOWN = 30;
const TEAMS_PER_PLAYER = 6;
const STARTING_POINTS = 100;

function genCode() {
  const c = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
  return Array.from({ length: 6 }, () => c[Math.floor(Math.random() * c.length)]).join("");
}

function initRoom(code) {
  return {
    code, phase: "lobby", players: [],
    // v2.2: cola ordenada por ranking FIFA (mejor ranking primero)
    teamQueue: [...AUCTION_ORDER],
    currentTeamId: null,
    currentBid: 0,
    currentLeader: null,
    firstBidderId: null,
    timer: COUNTDOWN,
    timerActive: false,
    timerLastTick: null,
    auctionLog: [],
    soldTeams: {},
    groupResults: {},
    knockoutResults: {},
    lastUpdate: Date.now(),
  };
}

function computeTimer(state) {
  if (!state.timerActive || !state.timerLastTick) return state.timer;
  const elapsed = Math.floor((Date.now() - state.timerLastTick) / 1000);
  return Math.max(0, state.timer - elapsed);
}

// v2: máximo que un jugador puede pujar
// = puntos - (equipos faltantes - 1)  [debe guardar 1 pt por cada otro equipo que le falte]
function maxBidFor(player) {
  const teamsLeft = TEAMS_PER_PLAYER - player.teams.length; // incluye el actual
  if (teamsLeft <= 0) return 0;
  return Math.max(0, player.points - (teamsLeft - 1));
}

// v2: ¿alguien más puede superar la puja actual?
function anyoneCanOutbid(state) {
  const bid = state.currentBid;
  for (const p of state.players) {
    if (p.id === state.currentLeader) continue;
    if (p.teams.length >= TEAMS_PER_PLAYER) continue;
    if (maxBidFor(p) > bid) return true;
  }
  return false;
}

const font = `@import url('https://fonts.googleapis.com/css2?family=Bebas+Neue&family=DM+Sans:wght@400;500&display=swap');
*{box-sizing:border-box;margin:0;padding:0}
.fd{font-family:'Bebas Neue',sans-serif;letter-spacing:1px}
.app{font-family:'DM Sans',sans-serif}`;

const S = {
  app: { background: "#0a0f1e", minHeight: "100vh", color: "#fff" },
  topbar: { background: "linear-gradient(90deg,#c8102e,#002868)", padding: "10px 20px", display: "flex", alignItems: "center", justifyContent: "space-between" },
  card: (x = {}) => ({ background: "rgba(255,255,255,0.05)", border: "1px solid rgba(255,255,255,0.09)", borderRadius: 10, padding: "12px 16px", ...x }),
  input: { background: "rgba(255,255,255,0.07)", border: "1px solid rgba(255,255,255,0.15)", borderRadius: 8, padding: "10px 14px", color: "#fff", fontSize: 15, fontFamily: "'DM Sans',sans-serif", outline: "none", width: "100%" },
  inputMono: { background: "rgba(255,255,255,0.07)", border: "1px solid rgba(255,255,255,0.2)", borderRadius: 8, padding: "12px 16px", color: "#e8c04a", fontSize: 28, fontFamily: "'Bebas Neue',sans-serif", letterSpacing: 6, outline: "none", width: "100%", textAlign: "center", textTransform: "uppercase" },
  btn: (v = "default") => {
    const m = {
      default: { background: "rgba(255,255,255,0.08)", border: "1px solid rgba(255,255,255,0.15)" },
      primary: { background: "#c8102e", border: "none" },
      success: { background: "#1a7a3a", border: "none" },
      gold: { background: "#b8960a", border: "none" },
      ghost: { background: "transparent", border: "1px solid rgba(255,255,255,0.2)" },
      disabled: { background: "rgba(255,255,255,0.04)", border: "1px solid rgba(255,255,255,0.08)", opacity: 0.5, cursor: "not-allowed" },
    };
    return { ...m[v], color: "#fff", borderRadius: 8, padding: "10px 18px", fontFamily: "'Bebas Neue',sans-serif", fontSize: 16, letterSpacing: 1, cursor: v === "disabled" ? "not-allowed" : "pointer" };
  },
  div: { borderTop: "1px solid rgba(255,255,255,0.07)", margin: "12px 0" },
  badge: (col) => ({ background: col ? `rgba(${col},.25)` : "rgba(255,255,255,.1)", border: `1px solid ${col ? `rgba(${col},.4)` : "rgba(255,255,255,.2)"}`, borderRadius: 20, padding: "3px 12px", fontSize: 12, color: "#fff", display: "inline-block" }),
};

function Av({ name, ci, size = 36 }) {
  const c = PLAYER_COLORS[ci % PLAYER_COLORS.length];
  const ini = name.split(" ").map(w => w[0]).join("").toUpperCase().slice(0, 2);
  return (
    <div style={{ width: size, height: size, borderRadius: "50%", background: c.av, color: c.text, display: "flex", alignItems: "center", justifyContent: "center", fontSize: size * .36, fontWeight: 500, flexShrink: 0, border: `1.5px solid ${c.border}` }}>{ini}</div>
  );
}

function Ring({ secs, max = COUNTDOWN, size = 88 }) {
  const r = 35, circ = 2 * Math.PI * r, dash = circ * (secs / max);
  const col = secs <= 5 ? "#ff4444" : secs <= 10 ? "#ff8c3c" : "#e8c04a";
  return (
    <div style={{ position: "relative", width: size, height: size, flexShrink: 0 }}>
      <svg width={size} height={size} viewBox="0 0 88 88">
        <circle cx="44" cy="44" r={r} fill="none" stroke="rgba(255,255,255,0.08)" strokeWidth="4" />
        <circle cx="44" cy="44" r={r} fill="none" stroke={col} strokeWidth="4"
          strokeDasharray={`${dash} ${circ}`} strokeLinecap="round" transform="rotate(-90 44 44)"
          style={{ transition: "stroke-dasharray 0.8s linear, stroke 0.3s" }} />
      </svg>
      <div style={{ position: "absolute", inset: 0, display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center" }}>
        <span className="fd" style={{ fontSize: 30, color: col, lineHeight: 1 }}>{secs}</span>
        <span style={{ fontSize: 9, color: "rgba(255,255,255,0.35)", letterSpacing: 1 }}>SEG</span>
      </div>
    </div>
  );
}

function QRCode({ text, size = 160 }) {
  const url = `https://api.qrserver.com/v1/create-qr-code/?size=${size}x${size}&data=${encodeURIComponent(text)}&bgcolor=0a0f1e&color=e8c04a&margin=8`;
  return <img src={url} alt="QR" style={{ width: size, height: size, borderRadius: 8, border: "1px solid rgba(232,192,74,0.3)" }} />;
}

function EntryScreen({ onHost, onJoin }) {
  const [joinCode, setJoinCode] = useState("");
  const [err, setErr] = useState("");
  const [checking, setChecking] = useState(false);
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const code = params.get("sala");
    if (code) setJoinCode(code.toUpperCase());
  }, []);

  async function handleJoin() {
    const code = joinCode.trim().toUpperCase();
    if (code.length !== 6) { setErr("El código debe tener 6 caracteres"); return; }
    setChecking(true);
    const room = await loadRoom(code);
    setChecking(false);
    if (!room) { setErr("Sala no encontrada. Verifica el código."); return; }
    if (room.phase !== "lobby") { setErr("Esta sala ya inició el draft."); return; }
    onJoin(code);
  }

  return (
    <div style={{ padding: 32, maxWidth: 480, margin: "0 auto" }}>
      <div style={{ textAlign: "center", marginBottom: 32 }}>
        <div className="fd" style={{ fontSize: 48, lineHeight: 1, marginBottom: 6 }}>⚽ WC DRAFT</div>
        <div className="fd" style={{ fontSize: 22, color: "#e8c04a" }}>USA · CANADA · MEXICO 2026</div>
        <div style={{ marginTop: 10, fontSize: 13, color: "rgba(255,255,255,0.4)" }}>Multijugador en tiempo real</div>
      </div>
      <button style={{ ...S.btn("primary"), width: "100%", fontSize: 22, padding: 16, marginBottom: 16 }} onClick={onHost}>⚡ CREAR SALA</button>
      <div style={{ display: "flex", alignItems: "center", gap: 12, marginBottom: 16 }}>
        <div style={{ flex: 1, ...S.div, margin: 0 }} />
        <span style={{ fontSize: 12, color: "rgba(255,255,255,0.3)", flexShrink: 0 }}>o únete con código</span>
        <div style={{ flex: 1, ...S.div, margin: 0 }} />
      </div>
      <input style={S.inputMono} placeholder="XXXXXX" maxLength={6} value={joinCode}
        onChange={e => { setJoinCode(e.target.value.toUpperCase()); setErr(""); }}
        onKeyDown={e => e.key === "Enter" && handleJoin()} />
      {err && <div style={{ color: "#ff6680", fontSize: 12, marginTop: 6, textAlign: "center" }}>{err}</div>}
      <button style={{ ...S.btn(checking ? "disabled" : "success"), width: "100%", fontSize: 20, padding: 14, marginTop: 10 }} onClick={handleJoin}>
        {checking ? "Buscando sala..." : "UNIRSE A SALA"}
      </button>
      <div style={{ marginTop: 24, ...S.card({ background: "rgba(232,192,74,0.05)", borderColor: "rgba(232,192,74,0.15)" }) }}>
        <div style={{ fontSize: 12, color: "#e8c04a", marginBottom: 8, fontWeight: 500 }}>📋 Reglas v2.2</div>
        <div style={{ fontSize: 12, color: "rgba(255,255,255,0.5)", lineHeight: 1.8 }}>
          • 48 equipos · 100 pts iniciales · 6 equipos a ganar<br />
          • Subasta ordenada del mejor al peor ranking FIFA<br />
          • Si nadie puja, el equipo vuelve al final de la cola<br />
          • Debes reservar 1 pt por cada equipo que aún te falte<br />
          • Si nadie puede superar tu puja, ganas el equipo<br />
          • Solo cuentan los puntos que ganen tus equipos (no los sobrantes)
        </div>
      </div>
    </div>
  );
}

function LobbyScreen({ room, myIdx, onRoomUpdate, onSetMyIdx }) {
  const [name, setName] = useState("");
  const [joined, setJoined] = useState(myIdx !== null);
  const [copied, setCopied] = useState(false);
  const shareUrl = `${window.location.origin}${window.location.pathname}?sala=${room.code}`;

  async function handleJoin() {
    const t = name.trim();
    if (!t || room.players.length >= 8) return;
    if (room.players.find(p => p.name.toLowerCase() === t.toLowerCase())) { alert("Nombre ya tomado"); return; }
    const idx = room.players.length;
    const updated = { ...room, players: [...room.players, { id: idx, name: t, points: STARTING_POINTS, teams: [], colorIdx: idx }], lastUpdate: Date.now() };
    await saveRoom(room.code, updated);
    localStorage.setItem(`wcdraft_idx_${room.code}`, idx);
    onRoomUpdate(updated);
    onSetMyIdx(idx);
    setJoined(true);
  }

  async function handleStart() {
    if (room.players.length < 2) { alert("Se necesitan al menos 2 jugadores"); return; }
    const firstId = room.teamQueue[0];
    const updated = { ...room, phase: "draft", currentTeamId: firstId, timerActive: true, timer: COUNTDOWN, timerLastTick: Date.now(), lastUpdate: Date.now() };
    await saveRoom(room.code, updated);
    onRoomUpdate(updated);
  }

  function copyLink() {
    navigator.clipboard.writeText(shareUrl).then(() => { setCopied(true); setTimeout(() => setCopied(false), 2500); });
  }

  const isHost = myIdx === 0;
  const me = myIdx !== null ? room.players[myIdx] : null;

  return (
    <div style={{ padding: 20, maxWidth: 560, margin: "0 auto" }}>
      <div style={{ textAlign: "center", marginBottom: 20 }}>
        <div className="fd" style={{ fontSize: 36 }}>⚽ SALA DE ESPERA</div>
      </div>
      <div style={S.card({ marginBottom: 16, background: "rgba(232,192,74,0.06)", borderColor: "rgba(232,192,74,0.25)" })}>
        <div style={{ fontSize: 11, color: "#e8c04a", letterSpacing: 2, marginBottom: 12 }}>COMPARTIR SALA</div>
        <div style={{ display: "flex", gap: 16, alignItems: "center" }}>
          <QRCode text={shareUrl} size={120} />
          <div style={{ flex: 1 }}>
            <div style={{ fontSize: 11, color: "rgba(255,255,255,0.4)", marginBottom: 4 }}>Código</div>
            <div className="fd" style={{ fontSize: 40, color: "#e8c04a", letterSpacing: 8, lineHeight: 1 }}>{room.code}</div>
            <div style={{ fontSize: 11, color: "rgba(255,255,255,0.35)", margin: "6px 0 10px" }}>Escanea el QR o comparte el link</div>
            <button style={{ ...S.btn(copied ? "success" : "gold"), fontSize: 13, padding: "7px 12px", flex: 1 }} onClick={copyLink}>
              {copied ? "✅ Link copiado" : "🔗 Copiar link"}
            </button>
          </div>
        </div>
      </div>

      {!joined ? (
        <div style={S.card({ marginBottom: 14 })}>
          <div style={{ fontSize: 12, color: "rgba(255,255,255,0.4)", marginBottom: 8 }}>Tu nombre en la sala</div>
          <div style={{ display: "flex", gap: 8 }}>
            <input style={S.input} placeholder="Ej: Carlos R." value={name} maxLength={20}
              onChange={e => setName(e.target.value)} onKeyDown={e => e.key === "Enter" && handleJoin()} />
            <button style={S.btn("primary")} onClick={handleJoin}>Entrar</button>
          </div>
        </div>
      ) : (
        <div style={S.card({ marginBottom: 14, borderColor: PLAYER_COLORS[me.colorIdx].border, textAlign: "center" })}>
          <div style={{ fontSize: 12, color: "rgba(255,255,255,0.4)", marginBottom: 4 }}>Conectado como</div>
          <div className="fd" style={{ fontSize: 26, color: PLAYER_COLORS[me.colorIdx].text }}>
            {me.name}{isHost ? " 👑 Host" : ""}
          </div>
        </div>
      )}

      <div style={S.card({ marginBottom: 14 })}>
        <div style={{ fontSize: 11, color: "rgba(255,255,255,0.3)", letterSpacing: 2, marginBottom: 10 }}>
          JUGADORES ({room.players.length}/8)
        </div>
        {room.players.length === 0
          ? <div style={{ color: "rgba(255,255,255,0.25)", fontSize: 13, textAlign: "center", padding: "16px 0" }}>Nadie se ha unido aún</div>
          : room.players.map((p, i) => (
            <div key={p.id} style={{ display: "flex", alignItems: "center", gap: 10, padding: "7px 0", borderBottom: i < room.players.length - 1 ? "1px solid rgba(255,255,255,0.05)" : "none" }}>
              <Av name={p.name} ci={p.colorIdx} />
              <span style={{ flex: 1, fontSize: 14 }}>{p.name} {i === 0 ? "👑" : ""}{i === myIdx ? " (tú)" : ""}</span>
              <span style={{ fontSize: 12, color: "rgba(255,255,255,0.35)" }}>{STARTING_POINTS} pts</span>
            </div>
          ))
        }
      </div>

      {isHost && joined && (
        <button style={{ ...S.btn(room.players.length >= 2 ? "primary" : "disabled"), width: "100%", fontSize: 20, padding: 14 }} onClick={handleStart}>
          {room.players.length >= 2 ? `⚽ INICIAR DRAFT (${room.players.length} jugadores)` : "Esperando más jugadores..."}
        </button>
      )}
      {!isHost && joined && <div style={{ textAlign: "center", color: "rgba(255,255,255,0.35)", fontSize: 13, padding: "12px 0" }}>⏳ Esperando que el host inicie...</div>}
      {!joined && <div style={{ textAlign: "center", color: "rgba(255,255,255,0.35)", fontSize: 13 }}>👆 Ingresa tu nombre para unirte</div>}
    </div>
  );
}

function DraftScreen({ room, myIdx, onRoomUpdate }) {
  const [bidInput, setBidInput] = useState("");
  const [sideTab, setSideTab] = useState("players");
  const [liveTimer, setLiveTimer] = useState(computeTimer(room));
  const timerRef = useRef(null);
  const isHost = myIdx === 0;
  const roomRef = useRef(room);
  roomRef.current = room;

  useEffect(() => {
    if (timerRef.current) clearInterval(timerRef.current);
    setLiveTimer(computeTimer(room));
    timerRef.current = setInterval(() => {
      const t = computeTimer(roomRef.current);
      setLiveTimer(t);
      if (t <= 0 && isHost) {
        clearInterval(timerRef.current);
        handleTimerEnd(roomRef.current);
      }
    }, 500);
    return () => clearInterval(timerRef.current);
  }, [room.currentTeamId, room.timerLastTick, room.currentBid]);

  // v2: el timer termina → sell o requeue
  async function handleTimerEnd(state) {
    const t = TEAMS.find(x => x.id === state.currentTeamId);
    if (!t) return;
    if (state.currentLeader === null || state.currentLeader === undefined) {
      // Nadie pujó → vuelve al final de la cola
      await requeueTeam(state, "Sin pujas — vuelve a la cola");
    } else {
      await sellTeam(state, state.currentLeader, state.currentBid, t);
    }
  }

  async function sellTeam(state, winnerId, price, t) {
    const winner = state.players[winnerId];
    const newPlayers = state.players.map(p =>
      p.id === winnerId ? { ...p, points: p.points - price, teams: [...p.teams, t.id] } : p
    );
    const sold = { ...state.soldTeams, [t.id]: { playerId: winnerId, price } };
    const log = [{ teamId: t.id, teamName: t.name, flag: t.flag, price, winner: winner.name, winnerId, label: `→ ${winner.name} por ${price} pts` }, ...state.auctionLog];
    const remainingQueue = state.teamQueue.filter(id => id !== t.id);
    const nextId = remainingQueue[0] || null;
    const updated = {
      ...state, players: newPlayers, soldTeams: sold, auctionLog: log,
      teamQueue: remainingQueue, currentTeamId: nextId,
      currentBid: 0, currentLeader: null, firstBidderId: null,
      timer: COUNTDOWN, timerLastTick: Date.now(), timerActive: nextId !== null,
      phase: nextId === null ? "results" : "draft",
      lastUpdate: Date.now(),
    };
    await saveRoom(room.code, updated);
    onRoomUpdate(updated);
  }

  async function requeueTeam(state, msg) {
    const t = TEAMS.find(x => x.id === state.currentTeamId);
    if (!t) return;
    // Mover el equipo actual al final de la cola
    const rest = state.teamQueue.filter(id => id !== t.id);
    const newQueue = [...rest, t.id];
    const log = [{ teamId: t.id, teamName: t.name, flag: t.flag, price: 0, winner: null, label: msg }, ...state.auctionLog];
    const nextId = newQueue[0];
    const updated = {
      ...state, teamQueue: newQueue, currentTeamId: nextId,
      currentBid: 0, currentLeader: null, firstBidderId: null,
      timer: COUNTDOWN, timerLastTick: Date.now(), timerActive: true,
      auctionLog: log, lastUpdate: Date.now(),
    };
    await saveRoom(room.code, updated);
    onRoomUpdate(updated);
  }

  async function placeBid(amount) {
    if (myIdx === null) return;
    const player = room.players[myIdx];
    const bid = parseInt(amount);
    const max = maxBidFor(player);
    if (!bid || bid <= room.currentBid || bid > max) return;
    if (player.teams.length >= TEAMS_PER_PLAYER) { alert("Ya tienes 6 equipos"); return; }

    const t = TEAMS.find(x => x.id === room.currentTeamId);
    const newLog = [{ teamId: t.id, teamName: t.name, flag: t.flag, price: bid, playerId: myIdx, playerName: player.name, label: `${player.name}: ${bid} pts` }, ...room.auctionLog];
    // Si es la primera puja al valor actual, marcar firstBidderId
    const newState = {
      ...room, currentBid: bid, currentLeader: myIdx,
      firstBidderId: room.firstBidderId === null || room.firstBidderId === undefined ? myIdx : room.firstBidderId,
      timer: COUNTDOWN, timerLastTick: Date.now(), timerActive: true, auctionLog: newLog, lastUpdate: Date.now()
    };

    // v2: si nadie más puede superar esta puja, asignar inmediatamente
    if (!anyoneCanOutbid(newState)) {
      await sellTeam(newState, myIdx, bid, t);
    } else {
      await saveRoom(room.code, newState);
      onRoomUpdate(newState);
    }
    setBidInput("");
  }

  if (room.phase === "results" || !room.currentTeamId) {
    return <ResultsScreen room={room} myIdx={myIdx} onRoomUpdate={onRoomUpdate} />;
  }

  const team = TEAMS.find(x => x.id === room.currentTeamId);
  const me = myIdx !== null ? room.players[myIdx] : null;
  const minBid = room.currentBid + 1;
  const myMax = me ? maxBidFor(me) : 0;
  const canBid = me && parseInt(bidInput) >= minBid && parseInt(bidInput) <= myMax && me.teams.length < TEAMS_PER_PLAYER;
  const currentTeamLog = room.auctionLog.filter(e => e.teamId === team?.id).slice(0, 5);
  const totalDone = Object.keys(room.soldTeams).length;

  return (
    <div style={{ display: "grid", gridTemplateColumns: "1fr 260px", minHeight: "calc(100vh - 50px)" }}>
      <div style={{ padding: "16px 20px", borderRight: "1px solid rgba(255,255,255,0.07)" }}>
        <div style={{ display: "flex", alignItems: "center", gap: 12, marginBottom: 14 }}>
          <span style={{ fontSize: 44 }}>{team.flag}</span>
          <div>
            <div className="fd" style={{ fontSize: 30, lineHeight: 1 }}>{team.name}</div>
            <div style={{ fontSize: 11, color: "rgba(255,255,255,0.4)", marginTop: 2 }}>
              Grupo {team.group}{team.host ? " · 🏠 Anfitrión" : ""} · FIFA #{team.fifaRank}
            </div>
          </div>
        </div>

        <div style={{ display: "flex", alignItems: "center", gap: 16, marginBottom: 14 }}>
          <Ring secs={liveTimer} />
          <div>
            <div className="fd" style={{ fontSize: 52, lineHeight: 1 }}>
              {room.currentBid}<span style={{ fontSize: 16, color: "rgba(255,255,255,0.4)" }}> pts</span>
            </div>
            <div style={{ fontSize: 12, color: "rgba(255,255,255,0.4)", marginTop: 2 }}>
              {room.currentLeader !== null && room.currentLeader !== undefined
                ? <>líder: <span style={{ color: PLAYER_COLORS[room.players[room.currentLeader]?.colorIdx]?.text, fontWeight: 500 }}>{room.players[room.currentLeader]?.name}</span></>
                : "Sin pujas aún"}
            </div>
          </div>
        </div>

        {me && (
          <div style={{ display: "flex", gap: 8, marginBottom: 12 }}>
            {[
              { l: "Tu bolsa", v: `${me.points} pts`, c: me.points < 20 ? "#ff6680" : "#48c878" },
              { l: "Tus equipos", v: `${me.teams.length}/6`, c: "#fff" },
              { l: "Máx puja", v: `${myMax}`, c: "#e8c04a" }
            ].map(s => (
              <div key={s.l} style={S.card({ flex: 1, textAlign: "center", padding: "7px 8px" })}>
                <div style={{ fontSize: 10, color: "rgba(255,255,255,0.3)", letterSpacing: 1 }}>{s.l}</div>
                <div className="fd" style={{ fontSize: 18, color: s.c }}>{s.v}</div>
              </div>
            ))}
          </div>
        )}

        {me && me.teams.length < TEAMS_PER_PLAYER ? (
          <>
            <div style={{ display: "flex", gap: 8, marginBottom: 8 }}>
              <input style={{ ...S.input, fontFamily: "'Bebas Neue',sans-serif", fontSize: 20 }}
                type="number" min={minBid} max={myMax} placeholder={`Mín: ${minBid} · Máx: ${myMax}`}
                value={bidInput} onChange={e => setBidInput(e.target.value)}
                onKeyDown={e => e.key === "Enter" && canBid && placeBid(bidInput)} />
              <button style={S.btn(canBid ? "primary" : "disabled")} onClick={() => canBid && placeBid(bidInput)}>PUJAR</button>
            </div>
            <div style={{ display: "flex", gap: 6, marginBottom: 8 }}>
              {[minBid, minBid + 2, minBid + 5, minBid + 10].filter(v => v <= myMax).map(v => (
                <button key={v} style={{ ...S.btn(), flex: 1, fontSize: 13, padding: "6px 0" }} onClick={() => placeBid(v)}>{v}</button>
              ))}
              {myMax >= minBid && (
                <button style={{ ...S.btn("gold"), flex: 1, fontSize: 13, padding: "6px 0" }} onClick={() => placeBid(myMax)}>MÁX {myMax}</button>
              )}
            </div>
            <div style={{ fontSize: 10, color: "rgba(255,255,255,0.35)", marginBottom: 12, lineHeight: 1.5 }}>
              💡 Máx puja = tus puntos menos 1 por cada equipo que aún te falta (te quedan {TEAMS_PER_PLAYER - me.teams.length - 1} equipos después de este)
            </div>
          </>
        ) : me && (
          <div style={S.card({ textAlign: "center", padding: 12, marginBottom: 12, background: "rgba(232,192,74,0.06)", borderColor: "rgba(232,192,74,0.2)" })}>
            <div style={{ color: "#e8c04a" }}>✅ Ya tienes tus 6 equipos — solo observas</div>
          </div>
        )}

        <div style={S.div} />
        <div style={{ fontSize: 11, color: "rgba(255,255,255,0.3)", letterSpacing: 1, marginBottom: 8 }}>HISTORIAL</div>
        {currentTeamLog.length === 0
          ? <div style={{ fontSize: 13, color: "rgba(255,255,255,0.25)", fontStyle: "italic" }}>Sin pujas aún</div>
          : currentTeamLog.map((e, i) => (
            <div key={i} style={{ display: "flex", justifyContent: "space-between", padding: "5px 0", borderBottom: "1px solid rgba(255,255,255,0.04)", fontSize: 13 }}>
              <span style={{ color: e.playerId === myIdx ? PLAYER_COLORS[me?.colorIdx]?.text : "rgba(255,255,255,0.6)" }}>{e.playerName}</span>
              <span className="fd" style={{ color: "#e8c04a", fontSize: 15 }}>{e.price} pts</span>
            </div>
          ))
        }

        <div style={{ marginTop: 14 }}>
          <div style={{ display: "flex", justifyContent: "space-between", fontSize: 11, color: "rgba(255,255,255,0.3)", marginBottom: 4 }}>
            <span>Progreso</span><span>{totalDone}/48 vendidos · Cola: {room.teamQueue.length}</span>
          </div>
          <div style={{ height: 4, background: "rgba(255,255,255,0.07)", borderRadius: 2 }}>
            <div style={{ height: "100%", width: `${(totalDone / 48) * 100}%`, background: "linear-gradient(90deg,#c8102e,#e8c04a)", borderRadius: 2, transition: "width 0.4s" }} />
          </div>
        </div>
      </div>

      <div style={{ background: "rgba(255,255,255,0.02)", padding: 14, overflowY: "auto" }}>
        <div style={{ display: "flex", borderBottom: "1px solid rgba(255,255,255,0.08)", marginBottom: 12 }}>
          {["players", "sold", "queue"].map(t => (
            <button key={t} onClick={() => setSideTab(t)} style={{ padding: "6px 0", marginRight: 10, fontSize: 10, color: sideTab === t ? "#e8c04a" : "rgba(255,255,255,0.3)", background: "none", border: "none", borderBottom: `2px solid ${sideTab === t ? "#e8c04a" : "transparent"}`, cursor: "pointer", letterSpacing: 1, textTransform: "uppercase" }}>
              {t === "players" ? "Jugadores" : t === "sold" ? "Vendidos" : "Cola"}
            </button>
          ))}
        </div>

        {sideTab === "players" && room.players.map((p, i) => {
          const isLeading = room.currentLeader === i;
          const isMe = myIdx === i;
          const c = PLAYER_COLORS[p.colorIdx];
          return (
            <div key={p.id} style={S.card({ marginBottom: 7, padding: "8px 10px", borderColor: isLeading ? c.border : isMe ? c.border : "rgba(255,255,255,0.08)", background: isLeading ? c.bg : isMe ? c.bg : "rgba(255,255,255,0.04)" })}>
              <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                <Av name={p.name} ci={p.colorIdx} size={30} />
                <div style={{ flex: 1, minWidth: 0 }}>
                  <div style={{ fontSize: 12, fontWeight: 500, color: isLeading || isMe ? c.text : "#fff", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                    {p.name}{isLeading ? " 🏆" : ""}{isMe ? " (tú)" : ""}
                  </div>
                  <div style={{ fontSize: 9, color: "rgba(255,255,255,0.35)", marginTop: 2 }}>
                    {p.teams.length}/6 · máx puja: {maxBidFor(p)}
                  </div>
                </div>
                <div className="fd" style={{ fontSize: 16, color: "#e8c04a" }}>{p.points}</div>
              </div>
              <div style={{ marginTop: 4, height: 2, background: "rgba(255,255,255,0.06)", borderRadius: 1 }}>
                <div style={{ height: "100%", width: `${(p.points / STARTING_POINTS) * 100}%`, background: c.border, borderRadius: 1 }} />
              </div>
            </div>
          );
        })}

        {sideTab === "sold" && (
          Object.entries(room.soldTeams).length === 0
            ? <div style={{ fontSize: 12, color: "rgba(255,255,255,0.25)", textAlign: "center", padding: "20px 0" }}>Sin equipos vendidos aún</div>
            : Object.entries(room.soldTeams).map(([tid, { playerId, price }]) => {
              const t = TEAMS.find(x => x.id === parseInt(tid));
              const p = room.players[playerId];
              if (!t || !p) return null;
              const c = PLAYER_COLORS[p.colorIdx];
              return (
                <div key={tid} style={{ display: "flex", alignItems: "center", gap: 7, padding: "5px 0", borderBottom: "1px solid rgba(255,255,255,0.05)", fontSize: 11 }}>
                  <span style={{ fontSize: 16 }}>{t.flag}</span>
                  <span style={{ flex: 1, color: "rgba(255,255,255,0.65)" }}>{t.name}</span>
                  <span style={{ color: c.text }}>{p.name}</span>
                  <span className="fd" style={{ color: "#e8c04a", fontSize: 13 }}>{price}</span>
                </div>
              );
            })
        )}

        {sideTab === "queue" && (
          <div>
            <div style={{ fontSize: 10, color: "rgba(255,255,255,0.4)", marginBottom: 8 }}>
              Próximos equipos (orden de cola)
            </div>
            {room.teamQueue.slice(0, 12).map((tid, i) => {
              const t = TEAMS.find(x => x.id === tid);
              if (!t) return null;
              return (
                <div key={tid} style={{ display: "flex", alignItems: "center", gap: 7, padding: "4px 0", fontSize: 11, opacity: i === 0 ? 1 : 0.6 }}>
                  <span style={{ width: 16, color: "rgba(255,255,255,0.3)" }}>{i + 1}</span>
                  <span style={{ fontSize: 14 }}>{t.flag}</span>
                  <span style={{ flex: 1, color: i === 0 ? "#e8c04a" : "rgba(255,255,255,0.55)" }}>{t.name}</span>
                  <span style={{ fontSize: 9, color: "rgba(255,255,255,0.3)" }}>G{t.group} · #{t.fifaRank}</span>
                </div>
              );
            })}
          </div>
        )}

        <div style={{ marginTop: 10, padding: "8px 10px", background: "rgba(255,255,255,0.03)", borderRadius: 8, fontSize: 10, color: "rgba(255,255,255,0.3)", textAlign: "center" }}>
          Sala: <span style={{ color: "#e8c04a", letterSpacing: 2 }}>{room.code}</span><br />
          ⚡ Realtime activo
        </div>
      </div>
    </div>
  );
}

function ResultsScreen({ room, myIdx, onRoomUpdate }) {
  const [tab, setTab] = useState("mine");
  const isHost = myIdx === 0;

  async function goWorldCup() {
    const updated = { ...room, phase: "worldcup", lastUpdate: Date.now() };
    await saveRoom(room.code, updated);
    onRoomUpdate(updated);
  }

  const me = myIdx !== null ? room.players[myIdx] : null;

  return (
    <div style={{ padding: 20 }}>
      <div style={{ textAlign: "center", marginBottom: 20 }}>
        <div className="fd" style={{ fontSize: 36, color: "#e8c04a" }}>🎉 DRAFT COMPLETADO</div>
        <div style={{ fontSize: 13, color: "rgba(255,255,255,0.5)", marginTop: 4 }}>48 equipos asignados</div>
      </div>

      <div style={{ display: "flex", borderBottom: "1px solid rgba(255,255,255,0.08)", marginBottom: 16 }}>
        {["mine", "all"].map(t => (
          <button key={t} onClick={() => setTab(t)} style={{ padding: "8px 0", marginRight: 16, fontSize: 11, color: tab === t ? "#e8c04a" : "rgba(255,255,255,0.3)", background: "none", border: "none", borderBottom: `2px solid ${tab === t ? "#e8c04a" : "transparent"}`, cursor: "pointer", letterSpacing: 1, textTransform: "uppercase" }}>
            {t === "mine" ? "Mis equipos" : "Todos"}
          </button>
        ))}
      </div>

      {tab === "mine" && me && (
        <div>
          <div className="fd" style={{ fontSize: 22, marginBottom: 12, color: PLAYER_COLORS[me.colorIdx].text }}>
            {me.name} — {me.points} pts restantes
          </div>
          <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 8 }}>
            {me.teams.map(tid => {
              const t = TEAMS.find(x => x.id === tid);
              const sold = room.soldTeams[tid];
              return t ? (
                <div key={tid} style={S.card({ display: "flex", alignItems: "center", gap: 10 })}>
                  <span style={{ fontSize: 28 }}>{t.flag}</span>
                  <div>
                    <div style={{ fontSize: 14, fontWeight: 500 }}>{t.name}</div>
                    <div style={{ fontSize: 11, color: "rgba(255,255,255,0.4)" }}>Pagado: <span style={{ color: "#e8c04a" }}>{sold?.price || 0} pts</span></div>
                  </div>
                </div>
              ) : null;
            })}
          </div>
        </div>
      )}

      {tab === "all" && room.players.map(p => {
        const c = PLAYER_COLORS[p.colorIdx];
        return (
          <div key={p.id} style={S.card({ marginBottom: 10, borderColor: c.border, background: c.bg })}>
            <div style={{ display: "flex", alignItems: "center", gap: 10, marginBottom: 8 }}>
              <Av name={p.name} ci={p.colorIdx} />
              <div>
                <div className="fd" style={{ fontSize: 18, color: c.text }}>{p.name}</div>
                <div style={{ fontSize: 11, color: "rgba(255,255,255,0.4)" }}>Gastó {STARTING_POINTS - p.points} pts · Le quedan {p.points} pts</div>
              </div>
            </div>
            <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
              {p.teams.map(tid => {
                const t = TEAMS.find(x => x.id === tid);
                const sold = room.soldTeams[tid];
                return t ? (
                  <div key={tid} style={{ fontSize: 12, background: "rgba(255,255,255,0.07)", borderRadius: 6, padding: "3px 8px", display: "flex", alignItems: "center", gap: 4 }}>
                    {t.flag} {t.name} <span style={{ color: "#e8c04a", fontSize: 10 }}>({sold?.price || 0}pts)</span>
                  </div>
                ) : null;
              })}
            </div>
          </div>
        );
      })}

      {isHost && (
        <button style={{ ...S.btn("success"), width: "100%", fontSize: 20, padding: 14, marginTop: 16 }} onClick={goWorldCup}>
          ⚽ SEGUIMIENTO DEL MUNDIAL →
        </button>
      )}
    </div>
  );
}

function WorldCupScreen({ room, myIdx, onRoomUpdate }) {
  const [tab, setTab] = useState("scores");
  const [editMode, setEditMode] = useState(false);
  const [pendingGroup, setPendingGroup] = useState({ ...room.groupResults });
  const [pendingKO, setPendingKO] = useState({ ...room.knockoutResults });
  const isHost = myIdx === 0;

  // v2: puntos = grupos + eliminatoria
  function getTeamPoints(tid) {
    const g = room.groupResults[tid];
    const k = room.knockoutResults[tid];
    const gp = g ? (GROUP_POINTS[g] || 0) : 0;
    const kp = k && k !== "none" ? (KNOCKOUT_POINTS[k] || 0) : 0;
    return { group: gp, knockout: kp, total: gp + kp };
  }

  function getScore(p) {
    return p.teams.reduce((sum, tid) => sum + getTeamPoints(tid).total, 0);
  }

  async function save() {
    const updated = { ...room, groupResults: pendingGroup, knockoutResults: pendingKO, lastUpdate: Date.now() };
    await saveRoom(room.code, updated);
    onRoomUpdate(updated);
    setEditMode(false);
  }

  const sorted = [...room.players].sort((a, b) => getScore(b) - getScore(a));

  return (
    <div style={{ padding: 20 }}>
      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 16 }}>
        <div className="fd" style={{ fontSize: 26 }}>⚽ MUNDIAL EN VIVO</div>
        {isHost && (
          <button style={S.btn(editMode ? "gold" : "default")} onClick={() => editMode ? save() : setEditMode(true)}>
            {editMode ? "💾 Guardar" : "✏️ Editar resultados"}
          </button>
        )}
      </div>

      <div style={{ display: "flex", borderBottom: "1px solid rgba(255,255,255,0.08)", marginBottom: 16 }}>
        {["scores", "teams", "pts"].map(t => (
          <button key={t} onClick={() => setTab(t)} style={{ padding: "8px 0", marginRight: 16, fontSize: 11, color: tab === t ? "#e8c04a" : "rgba(255,255,255,0.3)", background: "none", border: "none", borderBottom: `2px solid ${tab === t ? "#e8c04a" : "transparent"}`, cursor: "pointer", letterSpacing: 1, textTransform: "uppercase" }}>
            {t === "scores" ? "Clasificación" : t === "teams" ? "Equipos" : "Tabla pts"}
          </button>
        ))}
      </div>

      {tab === "scores" && sorted.map((p, rank) => {
        const score = getScore(p);
        const c = PLAYER_COLORS[p.colorIdx];
        return (
          <div key={p.id} style={S.card({ marginBottom: 10, borderColor: rank === 0 ? "#e8c04a" : c.border, background: rank === 0 ? "rgba(232,192,74,0.08)" : c.bg, display: "flex", alignItems: "center", gap: 12 })}>
            <div className="fd" style={{ fontSize: 26, width: 34, textAlign: "center", color: rank < 3 ? "#e8c04a" : "rgba(255,255,255,0.3)" }}>
              {["🥇", "🥈", "🥉"][rank] || rank + 1}
            </div>
            <Av name={p.name} ci={p.colorIdx} size={38} />
            <div style={{ flex: 1 }}>
              <div className="fd" style={{ fontSize: 17, color: c.text }}>{p.name}</div>
              <div style={{ display: "flex", gap: 4, flexWrap: "wrap", marginTop: 4 }}>
                {p.teams.map(tid => {
                  const t = TEAMS.find(x => x.id === tid);
                  const { total } = getTeamPoints(tid);
                  return t ? (
                    <span key={tid} style={{ fontSize: 10, background: total > 0 ? "rgba(232,192,74,0.1)" : "rgba(255,255,255,0.05)", borderRadius: 4, padding: "2px 6px", color: total > 0 ? "#e8c04a" : "rgba(255,255,255,0.4)", border: `1px solid ${total > 0 ? "rgba(232,192,74,0.2)" : "rgba(255,255,255,0.07)"}` }}>
                      {t.flag} {t.name.split(" ")[0]}{total > 0 ? ` +${total}` : ""}
                    </span>
                  ) : null;
                })}
              </div>
            </div>
            <div className="fd" style={{ fontSize: 34, color: rank === 0 ? "#e8c04a" : "#fff" }}>
              {score}<span style={{ fontSize: 12, color: "rgba(255,255,255,0.4)", fontFamily: "'DM Sans'" }}> pts</span>
            </div>
          </div>
        );
      })}

      {tab === "teams" && (
        <div>
          {editMode && <div style={{ ...S.badge("200,160,10"), marginBottom: 12, fontSize: 11, display: "block" }}>✏️ Asigna fase de grupos y eliminatoria, luego guarda</div>}
          <div style={{ display: "grid", gridTemplateColumns: editMode ? "1fr" : "1fr 1fr", gap: 8 }}>
            {TEAMS.map(t => {
              const sold = room.soldTeams[t.id];
              const owner = sold ? room.players[sold.playerId] : null;
              const gKey = editMode ? pendingGroup[t.id] : room.groupResults[t.id];
              const kKey = editMode ? pendingKO[t.id] : room.knockoutResults[t.id];
              const { total } = editMode
                ? { total: (gKey ? GROUP_POINTS[gKey] || 0 : 0) + (kKey && kKey !== "none" ? KNOCKOUT_POINTS[kKey] || 0 : 0) }
                : getTeamPoints(t.id);
              const c = owner ? PLAYER_COLORS[owner.colorIdx] : null;
              return (
                <div key={t.id} style={S.card({ padding: "8px 10px" })}>
                  <div style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: editMode ? 6 : 0 }}>
                    <span style={{ fontSize: 20 }}>{t.flag}</span>
                    <div style={{ flex: 1, minWidth: 0 }}>
                      <div style={{ fontSize: 12, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{t.name}</div>
                      {owner ? <div style={{ fontSize: 10, color: c.text }}>{owner.name}</div> : <div style={{ fontSize: 10, color: "rgba(255,255,255,0.25)" }}>Sin asignar</div>}
                    </div>
                    {total > 0 && <span className="fd" style={{ color: "#e8c04a", fontSize: 16 }}>+{total}</span>}
                  </div>
                  {editMode && (
                    <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 6 }}>
                      <select style={{ background: "#1a2040", border: "1px solid rgba(255,255,255,0.15)", borderRadius: 6, color: "#fff", padding: "4px 6px", fontSize: 11 }}
                        value={pendingGroup[t.id] || ""} onChange={e => setPendingGroup(prev => ({ ...prev, [t.id]: e.target.value || undefined }))}>
                        <option value="">Grupos: sin resultado</option>
                        {GROUP_RESULTS.map(r => <option key={r.key} value={r.key}>{r.label} (+{r.pts})</option>)}
                      </select>
                      <select style={{ background: "#1a2040", border: "1px solid rgba(255,255,255,0.15)", borderRadius: 6, color: "#fff", padding: "4px 6px", fontSize: 11 }}
                        value={pendingKO[t.id] || ""} onChange={e => setPendingKO(prev => ({ ...prev, [t.id]: e.target.value || undefined }))}>
                        <option value="">Elim: sin resultado</option>
                        {KNOCKOUT_RESULTS.map(r => <option key={r.key} value={r.key}>{r.label} (+{r.pts})</option>)}
                      </select>
                    </div>
                  )}
                  {!editMode && (gKey || kKey) && (
                    <div style={{ fontSize: 10, color: "rgba(255,255,255,0.5)", marginTop: 4, display: "flex", gap: 8 }}>
                      {gKey && <span>📋 {GROUP_RESULTS.find(r => r.key === gKey)?.label}</span>}
                      {kKey && kKey !== "none" && <span>🏆 {KNOCKOUT_RESULTS.find(r => r.key === kKey)?.label}</span>}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      )}

      {tab === "pts" && (
        <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 12 }}>
          <div style={S.card()}>
            <div style={{ fontSize: 11, color: "#e8c04a", letterSpacing: 2, marginBottom: 10 }}>FASE DE GRUPOS</div>
            {GROUP_RESULTS.map((r, i) => (
              <div key={r.key} style={{ display: "flex", justifyContent: "space-between", padding: "8px 0", borderBottom: i < GROUP_RESULTS.length - 1 ? "1px solid rgba(255,255,255,0.05)" : "none", fontSize: 13 }}>
                <span>{r.label}</span>
                <span className="fd" style={{ color: r.pts > 0 ? "#e8c04a" : "rgba(255,255,255,0.3)" }}>+{r.pts}</span>
              </div>
            ))}
          </div>
          <div style={S.card()}>
            <div style={{ fontSize: 11, color: "#e8c04a", letterSpacing: 2, marginBottom: 10 }}>ELIMINATORIA</div>
            {KNOCKOUT_RESULTS.filter(r => r.key !== "none").map((r, i, arr) => (
              <div key={r.key} style={{ display: "flex", justifyContent: "space-between", padding: "8px 0", borderBottom: i < arr.length - 1 ? "1px solid rgba(255,255,255,0.05)" : "none", fontSize: 13 }}>
                <span>{r.label}</span>
                <span className="fd" style={{ color: "#e8c04a" }}>+{r.pts}</span>
              </div>
            ))}
          </div>
          <div style={{ ...S.card({ gridColumn: "1 / -1", fontSize: 11, color: "rgba(255,255,255,0.5)", textAlign: "center" }) }}>
            💡 Los puntos de grupos y eliminatoria se suman. Ej: Campeón (40) + 1° de grupo (4) = <strong style={{ color: "#e8c04a" }}>44 pts</strong>
          </div>
        </div>
      )}
    </div>
  );
}

export default function App() {
  const [screen, setScreen] = useState("loading");
  const [room, setRoom] = useState(null);
  const [myIdx, setMyIdx] = useState(null);
  const [roomCode, setRoomCode] = useState(null);
  const subRef = useRef(null);

  useEffect(() => {
    (async () => {
      const saved = localStorage.getItem("wcdraft_lastroom");
      if (saved) {
        const savedRoom = await loadRoom(saved);
        const savedIdx = localStorage.getItem(`wcdraft_idx_${saved}`);
        if (savedRoom && savedIdx !== null) {
          setRoom(savedRoom);
          setMyIdx(parseInt(savedIdx));
          setRoomCode(saved);
          setScreen("room");
          return;
        }
      }
      setScreen("entry");
    })();
  }, []);

  useEffect(() => {
    if (screen !== "room" || !roomCode) return;
    if (subRef.current) supabase.removeChannel(subRef.current);
    subRef.current = subscribeRoom(roomCode, (freshState) => setRoom(freshState));
    return () => { if (subRef.current) supabase.removeChannel(subRef.current); };
  }, [screen, roomCode]);

  async function handleHost() {
    const code = genCode();
    const newRoom = initRoom(code);
    await saveRoom(code, newRoom);
    localStorage.setItem("wcdraft_lastroom", code);
    setRoom(newRoom);
    setRoomCode(code);
    setMyIdx(null);
    setScreen("room");
  }
  async function handleJoin(code) {
    const r = await loadRoom(code);
    if (!r) return;
    localStorage.setItem("wcdraft_lastroom", code);
    setRoom(r);
    setRoomCode(code);
    setMyIdx(null);
    setScreen("room");
  }
  async function handleSetMyIdx(idx) {
    setMyIdx(idx);
    if (roomCode) localStorage.setItem(`wcdraft_idx_${roomCode}`, idx);
  }
  async function leaveRoom() {
    if (subRef.current) supabase.removeChannel(subRef.current);
    localStorage.removeItem("wcdraft_lastroom");
    setRoom(null); setRoomCode(null); setMyIdx(null);
    setScreen("entry");
  }

  if (screen === "loading") {
    return <div style={{ ...S.app, display: "flex", alignItems: "center", justifyContent: "center", minHeight: 300 }}>
      <div className="fd" style={{ fontSize: 22, color: "#e8c04a" }}>⚽ Cargando...</div>
    </div>;
  }

  const phase = room?.phase;
  const phaseLabel = { lobby: "🟡 Lobby", draft: "🔴 Draft en vivo", results: "✅ Draft listo", worldcup: "⚽ Mundial" }[phase] || "";

  return (
    <>
      <style>{font}</style>
      <div style={S.app} className="app">
        <div style={S.topbar}>
          <div className="fd" style={{ fontSize: 20, letterSpacing: 2 }}>⚽ WC DRAFT 2026</div>
          <div style={{ display: "flex", gap: 8, alignItems: "center" }}>
            {roomCode && <div style={{ ...S.badge(), fontSize: 11 }}>Sala: <strong style={{ color: "#e8c04a", letterSpacing: 2 }}>{roomCode}</strong></div>}
            {phase && <div style={{ ...S.badge("200,16,46"), fontSize: 11 }}>{phaseLabel}</div>}
            {screen === "room" && <button style={{ ...S.btn(), fontSize: 11, padding: "4px 10px" }} onClick={leaveRoom}>← Salir</button>}
          </div>
        </div>
        {screen === "entry" && <EntryScreen onHost={handleHost} onJoin={handleJoin} />}
        {screen === "room" && room && (
          <>
            {phase === "lobby" && <LobbyScreen room={room} myIdx={myIdx} onRoomUpdate={setRoom} onSetMyIdx={handleSetMyIdx} />}
            {phase === "draft" && <DraftScreen room={room} myIdx={myIdx} onRoomUpdate={setRoom} />}
            {phase === "results" && <ResultsScreen room={room} myIdx={myIdx} onRoomUpdate={setRoom} />}
            {phase === "worldcup" && <WorldCupScreen room={room} myIdx={myIdx} onRoomUpdate={setRoom} />}
          </>
        )}
      </div>
    </>
  );
}