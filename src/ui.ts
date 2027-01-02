// Plain DOM/CSS menus, HUD, announcements and touch controls. No framework.
import { BOOK as RULEBOOK, cleanRules, PLAIN, type Rules, sameRules, SETS } from './bg/rules';
import { bag } from './bg/moods';
import { EARN, unlocks } from './unlocks';
import { BACKS, type Dye, HEADS, LOOK0, OUTFITS, parseLook, POWERS, WINS } from './game/looks';
import { MatchState, BREAK_COST, awakenMaxTicks, dashCooldown } from './sim';
import { icon } from './icons';
import { admin } from './admin';
import { CharId, CHAR_DESCS, CHAR_NAMES, ownerOnly, ROSTER, CHAR_STATS, CHAR_TAGS, MOVES, moveTotal } from './game/moves';
import { audio } from './audio';
import type { BattleOpts } from './bg/hud';
import { TRACKS } from './music';

export interface UIActions {
  onStartAI(p1: number, p2: number): void;
  onStartLocal(p1: number, p2: number): void;
  onOpenOnline(): void;
  onCreateRoom(char: number): void;
  onJoinRoom(code: string, char: number): void;
  onCancelRoom(): void;
  onRematch(): void;
  onMenu(): void;
  onToggleSound(): void;
  onToggleRain(): void;
  onPickBeat(track: number): void;
  onToggleArena(): void;
  onStartRoam(p1: number): void;
  onStartBattle(o: BattleOpts): void;
  /** the fight that never ends, with whoever is online */ onEndless(c: CharId, how?: { rules?: Rules; make?: boolean; code?: string; solo?: boolean }): Promise<string>;
  onRoamFight(): void;
  onRoamEmote(id: string): void;
  onRoamCam(): void;
  onPreview(p1: number, p2: number): void;
  onTurn(): void;
}

export interface HudInfo { online?: { ping: number; status: string } | null; me?: number; }

/** The order on the pickers: open to everyone, then the ones who have to be earned, then the owner's. */
const LINEUP = [...ROSTER].sort((a, b) => rank(a) - rank(b) || a - b);
function rank(c: CharId) { return ownerOnly(c) ? 99 : EARN[c] ? 1 + EARN[c]!.kos / 100 : 0; }
/** A fighter's portrait out of `assets/faces.webp` (six across, in CharId order), with the name for anyone who cannot see it. */
const face = (c: CharId) => `aria-label="${CHAR_NAMES[c]}" title="${CHAR_NAMES[c]}" style="--fx:${(c % 6) * 20}%;--fy:${(Math.floor(c / 6) * 100) / (Math.ceil(ROSTER.length / 6) - 1)}%;--fh:${Math.ceil(ROSTER.length / 6) * 100}%"`;

const CLOSE_ICON = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 5l14 14M19 5L5 19"/></svg>';
const SND_ON = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 9.5h3.5L12 6v12l-4.5-3.5H4z"/><path d="M15.5 9.2a4 4 0 010 5.6M18 6.8a7.4 7.4 0 010 10.4"/></svg>';
const SND_OFF = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 9.5h3.5L12 6v12l-4.5-3.5H4z"/><path d="M16 9.5l5 5M21 9.5l-5 5"/></svg>';

const STAT_KEYS: ['Power' | 'Speed' | 'Reach' | 'Weight', 'power' | 'speed' | 'reach' | 'weight'][] = [
  ['Power', 'power'], ['Speed', 'speed'], ['Reach', 'reach'], ['Weight', 'weight'],
];
const TEMPLATE = `
<div class="fight-fx" id="fight-fx"></div>

<!-- ============ MAIN MENU ============ -->
<section class="screen menu" id="menu">
  <div class="mm">
    <h1 class="mm-logo">LEAK</h1>
    <div class="mm-pick" id="mm-pick" role="group" aria-label="Your fighter">${LINEUP.map((i) => `<button data-c="${i}" aria-pressed="${i === 0}" ${face(i)}></button>`).join('')}</div>
    <h2 class="mm-name" id="mm-name" aria-live="polite">${CHAR_NAMES[0]}</h2>
    <p class="mm-line" id="mm-line"></p>
    <div class="cz" id="cz" hidden></div>
    <button class="mm-go" id="btn-brawl" data-sfx="confirm">Fight</button><button class="mm-cz" id="btn-cz">Customize</button>
    <div class="mm-opts"><label>Bots <select id="mm-bots"><option>1</option><option>3</option><option selected>5</option><option>7</option></select></label><label>Skill <select id="mm-level"><option value="0">Easy</option><option value="1" selected>Normal</option><option value="2">Brutal</option></select></label><label>Time <select id="mm-time"><option value="3">3 min</option><option value="5" selected>5 min</option><option value="8">8 min</option></select></label><label>Hazards <select id="mm-haz"><option value="1" selected>On</option><option value="0">Off</option></select></label></div>
    <nav class="mm-more" aria-label="Other ways to play"><button id="btn-endless" class="mm-end" data-sfx="confirm">Endless <i id="mm-here" hidden></i></button><button id="btn-practice" data-sfx="confirm">Practice</button><button id="btn-ai" data-sfx="confirm">One on one</button><button id="btn-local" data-sfx="confirm">Two players</button><button id="btn-online" data-sfx="confirm">Online</button><button id="btn-roam" data-sfx="confirm">Walk the plaza</button></nav>
  </div>
  <div class="mm-foot"><button id="menu-beat" title="Open the soundtrack"></button><button id="menu-rain"></button><button id="menu-arena"></button><button id="menu-admin">Admin</button><button id="menu-sound">Sound: on</button></div>
</section>

<!-- ============ ENDLESS ============ -->
<div class="overlay hidden" id="end-panel">
  <div class="panel end" role="dialog" aria-modal="true" aria-labelledby="end-title">
    <div class="panel-head"><h2 id="end-title">Endless</h2><button class="panel-close" id="end-close" aria-label="Close Endless">${CLOSE_ICON}<span class="esc">ESC</span> Close</button></div>
    <div class="end-top"><div><button class="mm-go" id="end-public" data-sfx="confirm">Jump in</button><p>Fight whoever is online. Normal rules.</p></div><form id="end-join"><label for="end-code">Friend's room code</label><div><input class="code-input" id="end-code" maxlength="5" placeholder="Code" autocapitalize="characters" autocomplete="off" spellcheck="false"><button class="end-btn" data-sfx="confirm">Join</button></div></form></div>
    <p class="end-err" id="end-err" role="alert"></p>
    <div class="end-own"><h3>Or make your own</h3><button class="end-plain" id="end-reset">Reset rules</button></div>
    <div class="end-sets" id="end-sets">${SETS.map((q, i) => `<button data-s="${i}" aria-pressed="false"><b>${q.n}</b><span>${q.t}</span></button>`).join('')}</div>
    <div class="end-rules" id="end-rules">${[...new Set(RULEBOOK.map((b) => b.g))].map((g) => `<fieldset><legend>${g}</legend>${RULEBOOK.filter((b) => b.g === g).map((b) => `<label>${b.n}<select data-k="${b.k}">${b.o.map(([v, n], i) => `<option value="${i}">${n}</option>`).join('')}</select></label>`).join('')}</fieldset>`).join('')}</div>
    <div class="end-go"><button class="end-btn is-main" id="end-make" data-sfx="confirm">Open a private room</button><button class="end-btn" id="end-solo" data-sfx="confirm">Play alone</button></div>
  </div>
</div>

<!-- ============ SOUNDTRACK ============ -->
<div class="overlay hidden" id="ost-panel">
  <div class="panel ost" role="dialog" aria-modal="true" aria-labelledby="ost-title">
    <div class="panel-head"><h2 id="ost-title">Soundtrack</h2><button class="panel-close" id="ost-close" aria-label="Close soundtrack">${CLOSE_ICON}<span class="esc">ESC</span> Close</button></div>
    <div class="ost-body"><img class="ost-cover" src="${import.meta.env.BASE_URL}assets/cover.jpg" width="640" height="640" loading="lazy" alt="LEAK soundtrack cover: Blood King in black armor in front of the word LEAK"><ol class="ost-list" id="ost-list">${TRACKS.map((t, i) => `<li><button data-t="${i}" aria-pressed="false"><b>${t.name}</b><i>${t.style}</i></button></li>`).join('')}</ol></div>
  </div>
</div>

<!-- ============ ONLINE PANEL ============ -->
<div class="overlay hidden" id="online-panel">
  <div class="panel" role="dialog" aria-modal="true" aria-labelledby="online-title">
    <div class="panel-head">
      <h2 id="online-title">Online 1v1</h2>
      <button class="panel-close" id="online-close" aria-label="Close online panel">${CLOSE_ICON}<span class="esc">ESC</span> Close</button>
    </div>
    <p class="lede">Pick your fighter, then open a room or enter a friend's code. The server runs the match. Host plays as Player 1; the player who joins is Player 2.</p>
    <div class="online-pick"><span>Your fighter: <b id="online-name">${CHAR_NAMES[0]}</b></span><div class="pick-row" id="online-pick-row">${LINEUP.map((i) => `<button class="pick-btn${i ? '' : ' on'}" data-ochar="${i}" ${face(i)}></button>`).join('')}</div></div>
    <div class="online-grid">
      <div class="online-box">
        <h3>Create room</h3>
        <p>You play as Player 1.</p>
        <button class="btn primary" id="btn-create-room" data-sfx="confirm">Open room</button>
      </div>
      <div class="online-box">
        <h3>Join room</h3>
        <p>You play as Player 2.</p>
        <input class="code-input" id="room-code-input" maxlength="5" placeholder="Room code" aria-label="Room code" autocapitalize="characters" autocomplete="off" spellcheck="false" inputmode="text" />
        <button class="btn cyan" id="btn-join-room" data-sfx="confirm">Join room</button>
      </div>
    </div>
    <div class="online-status" id="online-status">Open a room or enter a code.</div>
    <div class="wait-box hidden" id="wait-box">
      <div class="room-code-big" id="room-code-big">-----</div>
      <button class="btn-small" id="btn-copy-code">Copy code</button>
      <p id="wait-text">Waiting for challenger</p>
    </div>
  </div>
</div>

<!-- ============ CHARACTER SELECT ============ -->
<div class="overlay hidden" id="select-panel">
  <div class="panel select-card" role="dialog" aria-modal="true" aria-labelledby="select-title">
    <div class="panel-head">
      <h2 id="select-title">Against the computer, choose fighters</h2>
      <button class="panel-close" id="select-close" aria-label="Close fighter select">${CLOSE_ICON}<span class="esc">ESC</span> Close</button>
    </div>
    <p class="lede" id="select-lede">Pick your fighter and the AI opponent.</p>
    <div class="select-cols">
      <div class="select-col" id="sel-col-0">
        <h3 id="sel-title-0">Your fighter</h3>
        <div class="pick-row" id="sel-row-0">${LINEUP.map((i) => `<button class="pick-btn${i === 0 ? ' on' : ''}" data-side="0" data-char="${i}" ${face(i)}></button>`).join('')}</div>
        <div class="pick-info" id="sel-info-0"></div>
      </div>
      <div class="select-col" id="sel-col-1">
        <h3 id="sel-title-1">AI opponent</h3>
        <div class="pick-row" id="sel-row-1">${LINEUP.map((i) => `<button class="pick-btn${i === 1 ? ' on' : ''}" data-side="1" data-char="${i}" ${face(i)}></button>`).join('')}</div>
        <div class="pick-info" id="sel-info-1"></div>
      </div>
    </div>
    <div class="select-actions"><button class="btn primary" id="btn-select-go" data-sfx="confirm">Start fight</button></div>
  </div>
</div>

<!-- ============ FIGHT HUD ============ -->
<div class="hud hidden" id="hud">
  <div class="fpanel p1" id="hud-p1">
    <div class="fpanel-top">
      <span class="fname" id="name-p1">ROOK</span><span class="ftag" id="tag-p1">Shadow, violet</span>
      <span class="pips" id="pips-p1"><i class="pip"></i><i class="pip"></i></span>
    </div>
    <div class="hp-track"><div class="hp-lag" id="lag-p1"></div><div class="hp-fill" id="hp-p1"></div><span class="hp-num" id="hpnum-p1">100</span></div>
    <div class="aw-row"><div class="aw-track" id="awtrack-p1"><div class="aw-fill" id="aw-p1"></div></div><span class="aw-label" id="awlabel-p1">Awakening 0%</span></div>
  </div>
  <div class="center-hud">
    <div class="timer" id="timer">60</div>
    <div class="round-label"><span id="round-num">Round 1</span><span class="round-extra">, first to 2</span></div>
    <div class="hud-tools"><button id="hud-sound" class="snd" aria-label="Toggle sound">${SND_ON}${SND_OFF}<span class="snd-text">ON</span></button><button id="hud-exit" aria-label="Exit to menu">Exit</button></div>
  </div>
  <div class="fpanel p2" id="hud-p2">
    <div class="fpanel-top">
      <span class="fname" id="name-p2">CABLE</span><span class="ftag" id="tag-p2">Storm, white-blue</span>
      <span class="pips" id="pips-p2"><i class="pip"></i><i class="pip"></i></span>
    </div>
    <div class="hp-track"><div class="hp-lag" id="lag-p2"></div><div class="hp-fill" id="hp-p2"></div><span class="hp-num" id="hpnum-p2">100</span></div>
    <div class="aw-row"><div class="aw-track" id="awtrack-p2"><div class="aw-fill" id="aw-p2"></div></div><span class="aw-label" id="awlabel-p2">Awakening 0%</span></div>
  </div>
  <div class="net-pill hidden" id="net-pill">Online</div>
</div>

<!-- ============ BOTTOM SKILL HOTBAR ============ -->
<div class="hotbar hidden" id="hotbar">
  <div class="hslot s-light" data-slot="light"><span class="hicon"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 19L19 5M13 5h6v6M4 12c2.5 4.5 5.5 7 10 8"/></svg></span><span class="hname">Light</span><span class="hkey">J</span><i class="hcd"></i></div>
  <div class="hslot s-heavy" data-slot="heavy"><span class="hicon"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 2.5l2.5 5.6 6 .7-4.5 4 1.3 6-5.3-3.2L6.7 18.8l1.3-6-4.5-4 6-.7z"/></svg></span><span class="hname">Heavy</span><span class="hkey">K</span><i class="hcd"></i></div>
  <div class="hslot s-dash" data-slot="dash"><span class="hicon"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 6l6 6-6 6M12 6l6 6-6 6"/></svg></span><span class="hname">Dash</span><span class="hkey">L</span><i class="hcd"></i></div>
  <div class="hslot s-guard" data-slot="guard"><span class="hicon"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 3l7 3v5.2c0 4.3-2.9 7.9-7 9.8-4.1-1.9-7-5.5-7-9.8V6z"/></svg></span><span class="hname">Block</span><span class="hkey">S</span><i class="hcd"></i></div>
  <div class="hslot s-awaken" data-slot="awaken"><span class="hicon"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 2.5c3 4.2 6.2 6.6 6.2 10.6a6.2 6.2 0 01-12.4 0c0-2.1 1-3.6 2.5-4.9.3 2.1 1 3.3 2.1 3.8.4-3.6 1-6.6 1.6-9.5z"/></svg></span><span class="hname">Awaken</span><span class="hkey">Q</span><i class="hcd"></i></div>
  <div class="hslot s-breaker" data-slot="breaker"><span class="hicon"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M13 2L4.5 13.5H10L9 22l8.5-11.5H12z"/></svg></span><span class="hname">Breaker</span><span class="hkey">E</span><i class="hcd"></i></div>
</div>

<!-- ============ ROAM HUD ============ -->
<div class="roam-hud hidden" id="roam-hud">
  <div class="roam-top">
    <span class="roam-kicker">Downtown,  <b id="roam-fighter">ROOK</b></span>
    <i class="roam-net" id="roam-net">Solo</i>
    <span class="roam-tip"><span class="tip-long">All your moves work here. Hit anyone to start something</span><span class="tip-short">Tap to hit anything</span></span>
  </div>
  <div class="roam-target hidden" id="roam-target"></div>
  <div class="roam-btns">
    <button class="btn primary" id="btn-roam-fight" data-sfx="confirm">Duel <kbd>F</kbd></button>
    <button class="btn-small" id="btn-roam-emote" data-sfx="confirm">Emote <kbd>B</kbd></button>
    <button class="btn-small" id="btn-roam-cam">Reset cam <kbd>R</kbd></button>
    <button class="btn-small" id="btn-roam-menu">Menu <kbd>ESC</kbd></button>
  </div>
  <div class="emote-panel hidden" id="emote-panel" role="group" aria-label="Emotes">
    <span class="emote-title">Emote</span>
    <button class="emote-btn" data-emote="wave" data-sfx="confirm"><b>1</b>Wave</button>
    <button class="emote-btn" data-emote="taunt" data-sfx="confirm"><b>2</b>Taunt</button>
    <button class="emote-btn" data-emote="sit" data-sfx="confirm"><b>3</b>Sit</button>
    <button class="emote-btn" data-emote="cheer" data-sfx="confirm"><b>4</b>Cheer</button>
    <button class="emote-close" id="emote-close">Close <kbd>B</kbd></button>
  </div>
  <div class="roam-hint"><kbd>W</kbd><kbd>A</kbd><kbd>S</kbd><kbd>D</kbd> Move <kbd>Shift</kbd> Sprint <kbd>Space</kbd> Jump <kbd>J</kbd> Hit <kbd>Q</kbd> Dash <kbd>V</kbd> First person</div>
</div>

<div class="combo p1" id="combo-p1"><span class="combo-hits" id="combo-hits-p1">2 hits</span><span class="combo-dmg" id="combo-dmg-p1">0 dmg</span></div>
<div class="combo p2" id="combo-p2"><span class="combo-hits" id="combo-hits-p2">2 hits</span><span class="combo-dmg" id="combo-dmg-p2">0 dmg</span></div>

<div class="announce" id="announce"><div class="ann-main" id="ann-main"></div><div class="ann-sub" id="ann-sub"></div></div>
<div class="toast" id="toast"></div>

<!-- ============ RESULT ============ -->
<div class="overlay hidden" id="result">
  <div class="panel result-card" role="dialog" aria-modal="true" aria-labelledby="result-title">
    <img class="result-seal" src="/leak-mark-mono.svg" alt="" width="40" height="40" />
    <div class="result-kicker" id="result-kicker">Match complete</div>
    <h2 class="result-title" id="result-title">ROOK wins</h2>
    <p class="result-sub" id="result-sub">2 – 0</p>
    <div class="result-btns">
      <button class="btn primary" id="btn-rematch" data-sfx="confirm">Rematch</button>
      <button class="btn ghost" id="btn-result-menu">Main menu</button>
    </div>
  </div>
</div>

<!-- ============ TOUCH CONTROLS ============ -->
<div class="touch-layer" id="touch">
  <div class="stick" id="stick" aria-label="Move joystick"><div class="stick-ring"></div><div class="stick-knob" id="stick-knob"></div></div>
  <button class="roam-fight" id="tbtn-fight" aria-label="Start fight">${icon('fight')}</button>
  <button class="roam-jump" id="tbtn-jump" aria-label="Jump">${icon('jump')}</button>
  <button class="roam-emote-btn" id="tbtn-emote" aria-label="Emotes">${icon('emote')}</button>
  <button class="roam-cam" id="tbtn-cam" aria-label="Reset camera">Cam</button>
  <div class="pad">
    <button class="tbtn t-awaken" data-t="awaken" aria-label="Awakening">Awaken</button>
    <button class="tbtn t-dash" data-t="dash" aria-label="Dash">${icon('dash')}</button>
    <button class="tbtn t-break" data-t="break" aria-label="Breaker">Breaker</button>
    <button class="tbtn t-block" data-t="block" aria-label="Block and parry">${icon('block')}</button>
    <button class="tbtn t-heavy" data-t="heavy" aria-label="Heavy attack">${icon('heavy')}</button>
  </div>
</div>
`;

export class UI {
  root: HTMLElement;
  private actions: UIActions;
  private $ = <T extends HTMLElement>(id: string) => this.root.querySelector('#' + id) as T;
  private menu!: HTMLElement; private hud!: HTMLElement; private fightFx!: HTMLElement;
  private onlinePanel!: HTMLElement; private result!: HTMLElement;
  private announceEl!: HTMLElement; private annMain!: HTMLElement; private annSub!: HTMLElement;
  private toastEl!: HTMLElement; private netPill!: HTMLElement; private touch!: HTMLElement;
  private onlineStatus!: HTMLElement; private waitBox!: HTMLElement; private roomCodeBig!: HTMLElement;
  private waitText!: HTMLElement; private btnCreate!: HTMLButtonElement; private btnJoin!: HTMLButtonElement; private codeInput!: HTMLInputElement;
  private annTimer = 0; private toastTimer = 0;
  private lag: [number, number] = [100, 100];
  private lagHold: [number, number] = [0, 0];
  private lastFrame = 0;
  private last = { hp: [-1, -1], aw: [-1, -1], timer: -1, round: -1, combo: [-1, -1], comboDmg: [-1, -1], awake: [-1, -1], pips: [-1, -1], hpnum: [-1, -1], online: '', drain: [-1, -1], chars: '' };
  private soundMuted = false;
  private hots: Record<string, { el: HTMLElement; key: string }> = {};
  private roamHud!: HTMLElement;
  private emotePanel!: HTMLElement;
  private roamTargetEl!: HTMLElement;
  private roamNetEl!: HTMLElement;
  emoteOpen = false;
  private selectPanel!: HTMLElement;
  private selectMode: 'ai' | 'local' | 'roam' | null = null;
  private selectPick: [number, number] = [0, 1];
  private roomPick: [number, number] = [0, 1];
  private onlinePick = 0;
  private loaderEl: HTMLElement | null = null;
  private ldFill: HTMLElement | null = null;
  private ldBar: HTMLElement | null = null;
  private ldPct: HTMLElement | null = null;
  private ldStage: HTMLElement | null = null;
  private ldTip: HTMLElement | null = null;
  private loaderTimer = 0;
  private loaderPct = -1;
  private loaderStage = '';
  selectOpen = false;
  onlineOpen = false;

  constructor(root: HTMLElement, actions: UIActions) {
    this.root = root; this.actions = actions;
    root.innerHTML = TEMPLATE;
    // The loading screen lives in index.html so it paints before the bundle runs.
    this.loaderEl = document.getElementById('loader');
    this.ldFill = document.getElementById('ld-fill');
    this.ldBar = document.getElementById('ld-bar');
    this.ldPct = document.getElementById('ld-pct');
    this.ldStage = document.getElementById('ld-stage');
    this.ldTip = document.getElementById('ld-tip');
    this.menu = this.$('menu'); this.hud = this.$('hud'); this.fightFx = this.$('fight-fx');
    this.onlinePanel = this.$('online-panel'); this.result = this.$('result'); this.selectPanel = this.$('select-panel');
    this.announceEl = this.$('announce'); this.annMain = this.$('ann-main'); this.annSub = this.$('ann-sub');
    this.toastEl = this.$('toast'); this.netPill = this.$('net-pill'); this.touch = this.$('touch'); this.roamHud = this.$('roam-hud');
    this.emotePanel = this.$('emote-panel'); this.roamTargetEl = this.$('roam-target'); this.roamNetEl = this.$('roam-net');
    this.onlineStatus = this.$('online-status'); this.waitBox = this.$('wait-box'); this.roomCodeBig = this.$('room-code-big');
    this.waitText = this.$('wait-text'); this.btnCreate = this.$('btn-create-room') as HTMLButtonElement; this.btnJoin = this.$('btn-join-room') as HTMLButtonElement;
    this.codeInput = this.$('room-code-input') as HTMLInputElement;
    // One soft click for every UI button (existing audio system).
    root.addEventListener('click', (e) => {
      const b = (e.target as HTMLElement | null)?.closest?.('button') as HTMLButtonElement | null;
      if (!b || b.disabled || b.classList.contains('tbtn') || b.classList.contains('roam-fight')) return;
      audio.play(b.dataset.sfx === 'confirm' ? 'ui_confirm' : 'ui_click', { power: 0.7 });
    });
    this.root.querySelectorAll<HTMLElement>('#mm-pick button').forEach((b) => b.addEventListener('click', () => this.setPick(Number(b.dataset.c))));
    const brawl = (training: boolean) => !training && !unlocks.owns(this.shown) ? this.actions.onStartBattle({ char: this.pick, bots: 1, level: 2, minutes: 8, hazards: false, training: false, map: 'roof', boss: this.shown }) : this.actions.onStartBattle({ char: this.roomPick[0] as CharId, bots: training ? 1 : Number((this.$('mm-bots') as HTMLSelectElement).value), level: Number((this.$('mm-level') as HTMLSelectElement).value), minutes: Number((this.$('mm-time') as HTMLSelectElement).value), hazards: (this.$('mm-haz') as HTMLSelectElement).value === '1', training, ...(training ? { map: 'roof' as const } : bag.next()) });
    this.$('btn-endless').addEventListener('click', () => this.openEndless()); this.bindEndless(); this.$('btn-brawl').addEventListener('click', () => brawl(false)); this.$('btn-practice').addEventListener('click', () => brawl(true)); unlocks.changed = () => this.refreshLocks(); this.setPick(0, true);
    this.$('btn-cz').addEventListener('click', () => this.openStyle()); this.$('cz').addEventListener('click', (e) => { const b = (e.target as HTMLElement).closest<HTMLElement>('button'); if (b) this.pressStyle(b); });
    this.$('btn-ai').addEventListener('click', () => this.openSelect('ai'));
    this.$('btn-roam').addEventListener('click', () => this.openSelect('roam'));
    this.$('btn-roam-fight').addEventListener('click', () => this.actions.onRoamFight());
    this.$('btn-roam-menu').addEventListener('click', () => this.actions.onMenu());
    this.$('tbtn-fight').addEventListener('click', () => this.actions.onRoamFight());
    this.$('btn-roam-emote').addEventListener('click', () => this.toggleEmotes());
    this.$('tbtn-emote').addEventListener('click', () => this.toggleEmotes());
    this.$('btn-roam-cam').addEventListener('click', () => this.actions.onRoamCam());
    this.$('tbtn-cam').addEventListener('click', () => this.actions.onRoamCam());
    this.$('emote-close').addEventListener('click', () => this.closeEmotes());
    this.root.querySelectorAll<HTMLElement>('.emote-btn').forEach((b) => {
      b.addEventListener('click', () => { this.actions.onRoamEmote(b.dataset.emote ?? 'wave'); this.closeEmotes(); });
    });
    this.$('btn-local').addEventListener('click', () => this.openSelect('local'));
    this.$('btn-online').addEventListener('click', () => this.actions.onOpenOnline());
    this.$('online-close').addEventListener('click', () => this.actions.onCancelRoom());
    this.btnCreate.addEventListener('click', () => this.actions.onCreateRoom(this.onlinePick));
    this.btnJoin.addEventListener('click', () => this.submitJoin());
    this.$('select-close').addEventListener('click', () => this.closeSelect());
    this.$('btn-select-go').addEventListener('click', () => this.confirmSelect());
    this.root.querySelectorAll<HTMLElement>('#select-panel .pick-btn').forEach((b) => {
      b.addEventListener('click', () => {
        const side = Number(b.dataset.side) as 0 | 1, c = Number(b.dataset.char);
        this.selectPick[side] = c;
        this.refreshSelect();
        this.actions.onPreview(this.selectPick[0], this.selectMode === 'roam' ? 1 : this.selectPick[1]);
      });
    });
    this.root.querySelectorAll<HTMLElement>('#online-pick-row .pick-btn').forEach((b) => {
      b.addEventListener('click', () => {
        this.onlinePick = Number(b.dataset.ochar) || 0;
        this.root.querySelectorAll<HTMLElement>('#online-pick-row .pick-btn').forEach((x) => x.classList.toggle('on', x === b)); this.$('online-name').textContent = CHAR_NAMES[this.onlinePick];
      });
    });
    this.codeInput.addEventListener('keydown', (e) => { e.stopPropagation(); if (e.key === 'Enter') this.submitJoin(); });
    this.codeInput.addEventListener('input', () => { this.codeInput.value = this.codeInput.value.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 5); });
    this.$('btn-copy-code').addEventListener('click', () => this.copyCode());
    this.$('hud-sound').addEventListener('click', () => this.actions.onToggleSound());
    this.$('menu-admin').addEventListener('click', () => admin.toggle(true)); this.$('menu-rain').addEventListener('click', () => this.actions.onToggleRain()); this.$('menu-beat').addEventListener('click', () => this.openOst()); this.$('ost-close').addEventListener('click', () => this.closeOst());
    this.$('ost-panel').addEventListener('click', (e) => { const el = e.target as HTMLElement, b = el.closest<HTMLElement>('[data-t]'); if (b) this.actions.onPickBeat(+b.dataset.t!); else if (el.id === 'ost-panel') this.closeOst(); });
    this.$('menu-sound').addEventListener('click', () => this.actions.onToggleSound());
    this.$('hud-exit').addEventListener('click', () => this.actions.onMenu());
    this.$('btn-rematch').addEventListener('click', () => this.actions.onRematch());
    this.$('btn-result-menu').addEventListener('click', () => this.actions.onMenu());
    this.$('menu-arena').addEventListener('click', () => this.actions.onToggleArena());
    this.root.querySelectorAll<HTMLElement>('.hslot').forEach((el) => { this.hots[el.dataset.slot ?? ''] = { el, key: '' }; });
    // Keep the scrim from closing anything by accident, but let a click on it blur text input.
    this.codeInput.addEventListener('blur', () => { /* keep */ });
  }

  /** Choose the fighter shown on the title screen; the other modes start from the same pick. */
  get pick() { return this.roomPick[0] as CharId; }
  /** The name lit on the title screen. It can be a fighter who is still locked; `pick` never is. */
  private shown: CharId = 0;
  private refreshLocks() {
    const c = this.shown, own = unlocks.owns(c), go = this.$('btn-brawl') as HTMLButtonElement;
    this.root.querySelectorAll<HTMLElement>('#mm-pick button, .pick-btn').forEach((b) => { const k = Number(b.dataset.c ?? b.dataset.char ?? b.dataset.ochar) as CharId, rival = b.dataset.side === '1' && this.selectMode === 'ai'; b.classList.toggle('locked', !unlocks.owns(k)); if (b instanceof HTMLButtonElement && b.classList.contains('pick-btn')) b.disabled = !unlocks.owns(k) && !rival; });
    this.$('mm-name').textContent = CHAR_NAMES[c]; this.$('mm-line').textContent = own ? CHAR_DESCS[c] : unlocks.how(c); this.$('menu').classList.toggle('is-locked', !own);
    const n = unlocks.needs(c); go.disabled = !own && !unlocks.ready(c); go.textContent = own ? 'Fight' : ownerOnly(c) ? 'Owner only' : n.after !== null ? 'Locked' : n.kos ? `${n.kos} knockout${n.kos > 1 ? 's' : ''} to go` : `Fight ${CHAR_NAMES[c]}`;
    if (!own) this.closeStyle();
    if (!unlocks.owns(this.pick)) { this.roomPick = [0, this.roomPick[1]]; this.selectPick = [0, 1]; } if (!unlocks.owns(this.onlinePick as CharId)) { this.onlinePick = 0; this.root.querySelectorAll<HTMLElement>('#online-pick-row .pick-btn').forEach((x) => x.classList.toggle('on', x.dataset.ochar === '0')); this.$('online-name').textContent = CHAR_NAMES[0]; }
  }
  // ---- customize
  styling = false;
  openStyle() { this.styling = true; this.$('menu').classList.add('styling'); this.$('cz').hidden = false; this.drawStyle(); }
  closeStyle() { if (!this.styling) return; this.styling = false; this.$('menu').classList.remove('styling'); this.$('cz').hidden = true; this.$('btn-cz').focus(); }
  private drawStyle() {
    const c = this.pick, L = parseLook(unlocks.look(c)), dyes = (row: number, title: string, list: readonly Dye[]) => `<fieldset><legend>${title}<span>${list[L[row]].name}</span></legend><div class="cz-dyes">${list.map((d, i) => `<button data-r="${row}" data-i="${i}" aria-pressed="${L[row] === i}" aria-label="${d.name}" title="${d.name}" ${d.css ? `style="background:${d.css}"` : 'class="cz-own"'}></button>`).join('')}</div></fieldset>`;
    const words = (row: number, title: string, list: readonly string[]) => `<fieldset><legend>${title}</legend><div class="cz-words">${list.map((n, i) => { const why = unlocks.hidden(row, i); return `<button data-r="${row}" data-i="${i}" aria-pressed="${L[row] === i}" ${why ? `class="cz-locked" title="${why}"` : ''}>${n}</button>`; }).join('')}</div></fieldset>`;
    const at = document.activeElement as HTMLElement | null, key = at?.dataset?.r !== undefined ? `[data-r="${at.dataset.r}"][data-i="${at.dataset.i}"]` : '';
    this.$('cz').innerHTML = dyes(0, 'Outfit', OUTFITS) + dyes(1, 'Power', POWERS) + words(2, 'Head', HEADS) + words(3, 'Back', BACKS) + words(4, 'When you win', WINS.map((w) => w.name)) + `<div class="cz-end"><button class="mm-go" data-do="done">Done</button><button data-do="turn">Turn around</button><button data-do="reset">Reset</button></div>`;
    if (key) this.$('cz').querySelector<HTMLElement>(key)?.focus();
  }
  private pressStyle(b: HTMLElement) {
    const c = this.pick; if (b.dataset.do === 'done') return this.closeStyle(); if (b.dataset.do === 'turn') return this.actions.onTurn();
    if (b.dataset.do === 'reset') unlocks.dress(c, LOOK0); else if (b.dataset.r) { const why = unlocks.hidden(Number(b.dataset.r), Number(b.dataset.i)); if (why) { this.toast(why, 'breaker', 1800); return; } const L = parseLook(unlocks.look(c)); L[Number(b.dataset.r)] = Number(b.dataset.i); unlocks.dress(c, L.join('.')); } else return; this.drawStyle();
  }
  setPick(c: number, quiet = false) {
    this.shown = c as CharId; if (unlocks.owns(c as CharId)) { this.roomPick = [c, this.roomPick[1]]; this.selectPick = [c, c === 1 ? 0 : 1]; } this.refreshLocks(); if (this.styling) this.drawStyle(); this.root.querySelectorAll<HTMLElement>('#mm-pick button').forEach((b) => b.setAttribute('aria-pressed', String(Number(b.dataset.c) === c)));
    if (!quiet) this.actions.onPreview(c, this.selectPick[1]);
  }
  setRain(on: boolean) { this.$('menu-rain').textContent = on ? 'Rain: on' : 'Rain: off'; }
  setBeat(track: number) { this.$('menu-beat').textContent = 'Soundtrack: ' + TRACKS[track].name; for (const b of this.$('ost-list').querySelectorAll<HTMLElement>('[data-t]')) b.setAttribute('aria-pressed', String(+b.dataset.t! === track)); }
  endOpen = false; private house: Rules = { ...PLAIN };
  openEndless(err = '') { this.endOpen = true; this.$('end-err').textContent = err; this.$('end-panel').classList.remove('hidden'); this.drawRules(); this.$(err ? 'end-code' : 'end-public').focus(); }
  closeEndless(back = true) { if (!this.endOpen) return; this.endOpen = false; this.$('end-panel').classList.add('hidden'); if (back) this.$('btn-endless').focus(); }
  private drawRules() {
    for (const s of this.$('end-rules').querySelectorAll<HTMLSelectElement>('select')) { const b = RULEBOOK.find((q) => q.k === s.dataset.k)!; s.value = String(b.o.findIndex(([v]) => v === this.house[b.k])); s.classList.toggle('is-set', this.house[b.k] !== PLAIN[b.k]); }
    this.$('end-sets').querySelectorAll<HTMLElement>('button').forEach((b, i) => b.setAttribute('aria-pressed', String(sameRules({ ...PLAIN, ...SETS[i].r }, this.house))));
  }
  private bindEndless() {
    try { this.house = cleanRules(JSON.parse(localStorage.getItem('leak-endless') ?? 'null')); } catch { /* private window */ }
    const keep = () => { try { localStorage.setItem('leak-endless', JSON.stringify(this.house)); } catch { /* private window */ } this.drawRules(); };
    const go = async (how: { rules?: Rules; make?: boolean; code?: string; solo?: boolean }) => { this.closeEndless(false); const err = await this.actions.onEndless(this.roomPick[0] as CharId, how); if (err) this.openEndless(err); };
    this.$('end-panel').addEventListener('click', (e) => { const el = e.target as HTMLElement, b = el.closest<HTMLElement>('[data-s]'); if (b) { this.house = { ...PLAIN, ...SETS[+b.dataset.s!].r }; keep(); } else if (el.id === 'end-panel') this.closeEndless(); });
    this.$('end-rules').addEventListener('change', (e) => { const s = e.target as HTMLSelectElement, b = RULEBOOK.find((q) => q.k === s.dataset.k)!; this.house = { ...this.house, [b.k]: b.o[+s.value][0] }; keep(); });
    this.$('end-close').addEventListener('click', () => this.closeEndless()); this.$('end-reset').addEventListener('click', () => { this.house = { ...PLAIN }; keep(); });
    this.$('end-public').addEventListener('click', () => void go({})); this.$('end-make').addEventListener('click', () => void go({ rules: this.house, make: true })); this.$('end-solo').addEventListener('click', () => void go({ rules: this.house, solo: true }));
    this.$('end-join').addEventListener('submit', (e) => { e.preventDefault(); const code = (this.$('end-code') as HTMLInputElement).value.toUpperCase().replace(/[^A-Z0-9]/g, ''); if (code.length < 5) { this.$('end-err').textContent = 'Room codes have five letters and numbers.'; return; } void go({ code }); });
  }
  ostOpen = false;
  openOst() { this.ostOpen = true; this.$('ost-panel').classList.remove('hidden'); this.$('ost-list').querySelector<HTMLElement>('[aria-pressed="true"]')?.focus(); }
  closeOst() { if (!this.ostOpen) return; this.ostOpen = false; this.$('ost-panel').classList.add('hidden'); this.$('menu-beat').focus(); }
  setArenaLabel(variant: string) {
    const el = this.$('menu-arena');
    const label = 'Duel stage: ' + variant;
    if (el.textContent !== label) el.textContent = label;
  }

  private submitJoin() {
    const code = this.codeInput.value.trim().toUpperCase();
    if (code.length < 4) { this.setOnlineStatus('Enter a room code of 4 or 5 characters.', 'err'); return; }
    this.actions.onJoinRoom(code, this.onlinePick);
  }

  private pickInfoHtml(c: number, tag?: string): string {
    const s = CHAR_STATS[c] ?? CHAR_STATS[0];
    const rows = STAT_KEYS.map(([n, key]) => `<span class="stat-label">${n}</span><span class="stat-bar"><i style="width:${s[key]}%"></i></span>`).join('');
    return `<div class="pick-name"><b>${CHAR_NAMES[c]}</b><span>${tag ?? CHAR_TAGS[c]}</span></div><p class="pick-desc">${CHAR_DESCS[c]}</p><div class="pick-stats">${rows}</div>`;
  }

  private refreshSelect() {
    if (!this.selectMode) return;
    const mode = this.selectMode; this.refreshLocks();
    const title = this.$('select-title'), lede = this.$('select-lede'), go = this.$('btn-select-go');
    const t0 = this.$('sel-title-0'), t1 = this.$('sel-title-1');
    if (mode === 'ai') { title.textContent = 'One on one'; lede.textContent = 'Best of three, one minute a round.'; t0.textContent = 'Your fighter'; t1.textContent = 'Opponent'; go.textContent = 'Start fight'; }
    else if (mode === 'local') { title.textContent = 'Two players'; lede.textContent = 'Two players on one keyboard. Pick the same fighter and Player 2 gets the second colours.'; t0.textContent = 'Player 1'; t1.textContent = 'Player 2'; go.textContent = 'Start fight'; }
    else { title.textContent = 'Walk the plaza'; lede.textContent = 'Pick who you walk the plaza as. All your moves work there.'; t0.textContent = 'Your fighter'; t1.textContent = 'Next opponent'; go.textContent = 'Go for a walk'; }
    const col1 = this.$('sel-col-1');
    col1.style.display = mode === 'roam' ? 'none' : '';
    this.selectPanel.querySelector('.panel')?.classList.toggle('roam-pick', mode === 'roam');
    const p2 = mode === 'roam' ? 1 : this.selectPick[1];
    for (const side of [0, 1] as const) {
      const c = side === 0 ? this.selectPick[0] : p2;
      const blue = side === 1 && c === 2;
      const magenta = side === 1 && c === 3;
      this.root.querySelectorAll<HTMLElement>(`#sel-row-${side} .pick-btn`).forEach((b) => {
        const on = Number(b.dataset.char) === c;
        b.classList.toggle('on', on);
        b.classList.toggle('ice', on && blue);
        b.classList.toggle('magenta', on && magenta);
      });
      const info = this.$('sel-info-' + side);
      info.innerHTML = this.pickInfoHtml(c, side === 1 && c === 3 ? 'Magenta glass' : undefined) + (blue ? '<p class="pick-note">Player 2 burns blue</p>' : magenta ? '<p class="pick-note magenta">Player 2 uses the magenta shards</p>' : '');
      info.className = 'pick-info c' + c + (blue ? ' ice' : '') + (magenta ? ' magenta' : '');
    }
  }

  openSelect(mode: 'ai' | 'local' | 'roam') {
    this.selectMode = mode; this.selectOpen = true;
    if (mode === 'roam') this.selectPick = [this.roomPick[0] ?? 0, 1];
    this.refreshSelect();
    this.selectPanel.classList.remove('hidden');
    this.actions.onPreview(this.selectPick[0], mode === 'roam' ? 1 : this.selectPick[1]);
  }
  closeSelect() {
    this.selectOpen = false; this.selectMode = null;
    this.selectPanel.classList.add('hidden');
    this.actions.onPreview(this.roomPick[0], this.selectPick[1]);
  }
  private confirmSelect() {
    if (!this.selectMode) return;
    const mode = this.selectMode, p1 = this.selectPick[0], p2 = mode === 'roam' ? 1 : this.selectPick[1];
    this.selectOpen = false; this.selectMode = null;
    this.selectPanel.classList.add('hidden');
    if (mode === 'ai') { this.roomPick = [p1, p2]; this.actions.onStartAI(p1, p2); }
    else if (mode === 'local') { this.roomPick = [p1, p2]; this.actions.onStartLocal(p1, p2); }
    else { this.roomPick = [p1, 1]; this.$('roam-fighter').textContent = CHAR_NAMES[p1]; this.actions.onStartRoam(p1); }
  }

  private copyCode() {
    const code = this.roomCodeBig.textContent ?? '';
    if (navigator.clipboard?.writeText) navigator.clipboard.writeText(code).then(() => { this.waitText.textContent = 'Code copied, waiting for challenger'; }).catch(() => {});
  }

  /** The rooftop draws its own screen, so everything here steps aside. */
  showBattle() { this.showFight(); this.hud.classList.add('hidden'); this.$('hotbar').classList.add('hidden'); this.fightFx.classList.remove('on'); this.touch.classList.remove('on'); }
  /** How many people are in the endless fight right now. */
  setHere(n: number) { const e = this.$('mm-here'); e.hidden = n < 1; e.textContent = `${n} in there`; }
  get emotesOpen() { return this.emoteOpen; }
  showMenu() {
    this.menu.classList.remove('hidden'); this.closeStyle(); this.setPick(this.pick, true);
    this.selectPanel.classList.add('hidden'); this.selectOpen = false; this.selectMode = null;
    this.hud.classList.add('hidden');
    this.roamHud.classList.add('hidden');
    this.closeEmotes(); this.setRoamTarget(null);
    this.$('hotbar').classList.add('hidden');
    this.fightFx.classList.remove('on');
    this.result.classList.add('hidden');
    this.touch.classList.remove('on', 'roam');
    this.hideAnnounce(); this.hideCombos();
  }
  showFight() {
    this.closeEmotes(); this.setRoamTarget(null);
    this.menu.classList.add('hidden');
    this.selectPanel.classList.add('hidden'); this.selectOpen = false;
    this.onlinePanel.classList.add('hidden'); this.onlineOpen = false;
    this.roamHud.classList.add('hidden');
    this.result.classList.add('hidden');
    this.hud.classList.remove('hidden');
    this.$('hotbar').classList.remove('hidden');
    this.fightFx.classList.add('on');
    this.touch.classList.remove('roam');
  }
  showRoam() {
    this.menu.classList.add('hidden');
    this.selectPanel.classList.add('hidden'); this.selectOpen = false;
    this.onlinePanel.classList.add('hidden'); this.onlineOpen = false;
    this.result.classList.add('hidden');
    this.hud.classList.add('hidden');
    this.$('hotbar').classList.add('hidden');
    this.fightFx.classList.add('on');
    this.roamHud.classList.remove('hidden');
    this.closeEmotes(); this.setRoamTarget(null);
    this.hideAnnounce(); this.hideCombos();
  }
  setTouchMode(roam: boolean, brawl = false) { this.touch.classList.toggle('roam', roam); this.touch.classList.toggle('brawl', brawl); }
  toggleEmotes() { if (this.emoteOpen) this.closeEmotes(); else this.openEmotes(); }
  openEmotes() { if (!this.roamHud.classList.contains('hidden')) { this.emoteOpen = true; this.emotePanel.classList.remove('hidden'); } }
  closeEmotes() { this.emoteOpen = false; this.emotePanel.classList.add('hidden'); }
  /** Top-bar lobby status, e.g. "PUBLIC LOBBY · 3 ONLINE" or "AI WALKERS". */
  setRoamNet(text: string) { if (this.roamNetEl.textContent !== text) this.roamNetEl.textContent = text; }
  /** Small hint shown when another fighter is in challenge range. */
  setRoamTarget(text: string | null) {
    if (!text) { this.roamTargetEl.classList.add('hidden'); return; }
    if (this.roamTargetEl.textContent !== text) this.roamTargetEl.textContent = text;
    this.roamTargetEl.classList.remove('hidden');
  }
  openOnlinePanel() {
    this.onlineOpen = true;
    this.onlinePanel.classList.remove('hidden');
    this.waitBox.classList.add('hidden');
    this.btnCreate.disabled = false; this.btnJoin.disabled = false;
    this.setOnlineStatus('Open a room or enter a code.', '');
    setTimeout(() => { if (this.onlineOpen) this.codeInput.focus(); }, 100);
  }
  closeOnlinePanel() { this.onlineOpen = false; this.onlinePanel.classList.add('hidden'); }
  setOnlineStatus(text: string, cls: 'ok' | 'err' | '' = '', waitingCode?: string) {
    this.onlineStatus.textContent = text;
    this.onlineStatus.className = 'online-status ' + cls;
    if (waitingCode) {
      this.waitBox.classList.remove('hidden');
      this.roomCodeBig.textContent = waitingCode;
      this.waitText.textContent = 'Waiting for challenger';
      this.btnCreate.disabled = true;
      // Bring the code into view on short screens.
      window.setTimeout(() => { if (!this.waitBox.classList.contains('hidden')) this.waitBox.scrollIntoView({ block: 'nearest' }); }, 30);
    } else if (waitingCode === '') {
      this.waitBox.classList.add('hidden');
      this.btnCreate.disabled = false; this.btnJoin.disabled = false;
    }
  }
  resetOnlineForm() {
    this.waitBox.classList.add('hidden');
    this.btnCreate.disabled = false; this.btnJoin.disabled = false;
    this.codeInput.value = '';
  }
  setTouchVisible(on: boolean) {
    this.touch.classList.toggle('on', on);
    this.root.classList.toggle('touch-ui', on);
  }
  bumpOnline() {}

  setSound(muted: boolean) {
    this.soundMuted = muted;
    this.$('menu-sound').textContent = muted ? 'Sound: off' : 'Sound: on';
    const hs = this.$('hud-sound');
    hs.classList.toggle('off', muted);
    this.$('hud-sound').querySelector('.snd-text')!.textContent = muted ? 'OFF' : 'ON';
  }

  announce(main: string, sub: string, cls: string, holdMs: number) {
    this.annMain.textContent = main;
    this.annMain.className = 'ann-main ' + cls;
    this.annSub.textContent = sub;
    this.announceEl.classList.remove('show');
    void this.announceEl.offsetWidth;
    this.announceEl.classList.add('show');
    window.clearTimeout(this.annTimer);
    if (holdMs > 0) this.annTimer = window.setTimeout(() => this.announceEl.classList.remove('show'), holdMs);
  }
  hideAnnounce() { window.clearTimeout(this.annTimer); this.announceEl.classList.remove('show'); }
  toast(text: string, cls = '', ms = 900) {
    this.toastEl.textContent = text;
    this.toastEl.className = 'toast ' + cls;
    void this.toastEl.offsetWidth;
    this.toastEl.classList.add('show');
    window.clearTimeout(this.toastTimer);
    this.toastTimer = window.setTimeout(() => this.toastEl.classList.remove('show'), ms);
  }
  hideCombos() {
    this.$('combo-p1').classList.remove('show'); this.$('combo-p2').classList.remove('show');
  }
  showResult(winner: number, names: [string, string], online: boolean, detail: string, lobbyBack = false) {
    const title = this.$('result-title');
    title.textContent = winner === 0 ? names[0] + ' wins' : names[1] + ' wins';
    const wName = winner === 0 ? names[0] : names[1];
    title.className = 'result-title' + (wName === 'CABLE' ? ' cable-win' : wName === 'BLASTFORGE' ? ' forge-win' : wName === 'CIPHER' ? ' cipher-win' : '');
    this.$('result-kicker').textContent = lobbyBack ? (online ? 'Online lobby duel complete' : 'Plaza duel complete') : online ? 'Online match complete' : 'Match complete';
    this.$('result-sub').textContent = detail;
    const rematch = this.$('btn-rematch') as HTMLButtonElement;
    rematch.textContent = lobbyBack ? 'Back to plaza' : 'Rematch';
    rematch.style.display = (online && !lobbyBack) ? 'none' : '';
    this.closeEmotes(); this.setRoamTarget(null);
    this.hideAnnounce();
    this.result.classList.remove('hidden');
    this.touch.classList.remove('on');
    this.root.classList.remove('touch-ui');
    this.$('hotbar').classList.add('hidden');
  }

  updateHUD(st: MatchState, info: HudInfo = {}) {
    const now = performance.now();
    const dt = Math.min(0.05, (now - this.lastFrame) / 1000 || 0.016);
    this.lastFrame = now;
    for (let i = 0; i < 2; i++) {
      const f = st.f[i], p = i === 0 ? 'p1' : 'p2';
      // pips
      if (this.last.pips[i] !== f.roundsWon) {
        this.last.pips[i] = f.roundsWon;
        const pips = this.root.querySelectorAll(`#pips-${p} .pip`);
        pips.forEach((el, k) => el.classList.toggle('on', k < f.roundsWon));
      }
      // health lag bar
      if (f.hp < this.lag[i] - 0.01) { this.lagHold[i] -= dt; if (this.lagHold[i] <= 0) this.lag[i] = Math.max(f.hp, this.lag[i] - dt * 46); }
      else { this.lag[i] = f.hp; this.lagHold[i] = 0.32; }
      const hp = Math.round(Math.max(0, f.hp) * 10) / 10;
      if (this.last.hp[i] !== hp) {
        this.last.hp[i] = hp;
        this.$('hp-' + p).style.width = hp + '%';
        this.$('lag-' + p).style.width = Math.max(hp, this.lag[i]).toFixed(1) + '%';
        const num = Math.ceil(f.hp);
        if (this.last.hpnum[i] !== num) { this.last.hpnum[i] = num; this.$('hpnum-' + p).textContent = String(num); }
      } else {
        this.$('lag-' + p).style.width = Math.max(hp, this.lag[i]).toFixed(1) + '%';
      }
      // awakening
      const active = f.awakenTicks > 0;
      const forge = f.char === 2;
      const cipher = f.char === 3;
      const locked = forge && !active && f.hp < 15;
      const awVal = active ? (f.awakenTicks / awakenMaxTicks(f.char)) * 100 : f.meter;
      const awRound = Math.round(awVal * 10) / 10;
      const awMode = active ? 2 : (f.meter >= 100 && !locked) ? 1 : 0;
      const secsLeft = active ? Math.ceil(f.awakenTicks / 60) : 0;
      const drain = forge && active ? 1 : 0;
      if (this.last.drain[i] !== drain) {
        this.last.drain[i] = drain;
        this.$('hud-' + p).classList.toggle('draining', forge && active);
      }
      if (this.last.aw[i] !== awRound || this.last.awake[i] !== awMode || (active && (forge || cipher))) {
        this.last.aw[i] = awRound; this.last.awake[i] = awMode;
        this.$('aw-' + p).style.width = Math.max(0, Math.min(100, awVal)).toFixed(1) + '%';
        const track = this.$('awtrack-' + p);
        track.classList.toggle('full', !active && f.meter >= 100 && !locked);
        track.classList.toggle('active', active);
        let label: string;
        if (active) label = forge ? `CORE REMOVED ${secsLeft}s · -2 HP/S` : cipher ? `SHATTERED CODE ${secsLeft}s` : 'Awakened';
        else if (locked) label = 'Awakening locked, HP < 15';
        else if (f.meter >= 100) label = 'Awakening ready';
        else label = `Awakening ${Math.floor(f.meter)}%`;
        const lbl = this.$('awlabel-' + p);
        if (lbl.textContent !== label) lbl.textContent = label;
      }
      // combo
      const showCombo = f.combo >= 2 && (f.state === 'hit' || f.state === 'ragdoll');
      if (this.last.combo[i] !== f.combo || this.last.comboDmg[i] !== f.comboDmg) {
        this.last.combo[i] = f.combo; this.last.comboDmg[i] = f.comboDmg;
        const el = this.$('combo-' + p);
        el.classList.toggle('show', showCombo);
        this.$('combo-hits-' + p).textContent = `${f.combo} hit${f.combo === 1 ? '' : 'S'}`;
        this.$('combo-dmg-' + p).textContent = `${f.comboDmg} dmg`;
      } else if (!showCombo) {
        this.$('combo-' + p).classList.remove('show');
      }
    }
    const secs = Math.max(0, Math.ceil(st.timer / 60));
    if (this.last.timer !== secs) {
      this.last.timer = secs;
      const t = this.$('timer'); t.textContent = String(secs).padStart(2, '0'); t.classList.toggle('low', secs <= 10);
    }
    if (this.last.round !== st.round) {
      this.last.round = st.round;
      this.$('round-num').textContent = `Round ${st.round}`;
    }
    // ---- bottom skill hotbar: cooldown sweeps for the local player's fighter ----
    const me = info.me ?? 0;
    const f = st.f[me];
    let lightCd = 0, heavyCd = 0;
    if (f.state === 'attack' && f.attack) {
      const mv = MOVES[f.char][f.attack];
      const p = Math.max(0, Math.min(1, f.attackTicks / moveTotal(mv)));
      if (f.attack === 'heavy') heavyCd = 1 - p; else lightCd = 1 - p;
    }
    const dashCd = Math.max(0, Math.min(1, f.dashCd / dashCooldown(f.char)));
    const down = f.state === 'hit' || f.state === 'ragdoll' || f.state === 'getup' || f.state === 'awaken' || f.state === 'ko' || f.state === 'airslam';
    const awActive = f.awakenTicks > 0;
    const awLocked = f.char === 2 && !awActive && f.hp < 15;
    const awCd = awActive ? Math.max(0, Math.min(1, f.awakenTicks / awakenMaxTicks(f.char))) : 1 - Math.max(0, Math.min(1, f.meter / 100));
    const brCd = 1 - Math.max(0, Math.min(1, f.meter / BREAK_COST));
    const setSlot = (name: string, cd: number, flags: string) => {
      const h = this.hots[name];
      if (!h) return;
      const c = Math.round(cd * 100) / 100;
      const key = `${c}|${flags}`;
      if (h.key === key) return;
      h.key = key;
      h.el.style.setProperty('--cd', Math.round(c * 100) + '%');
      h.el.classList.toggle('active', flags.includes('a'));
      h.el.classList.toggle('ready', flags.includes('r'));
      h.el.classList.toggle('locked', flags.includes('l'));
      h.el.classList.toggle('cooling', cd > 0.02 && !flags.includes('a'));
    };
    setSlot('light', lightCd, down ? 'l' : '');
    setSlot('heavy', heavyCd, down ? 'l' : '');
    setSlot('dash', dashCd, down ? 'l' : '');
    setSlot('guard', 0, f.state === 'block' ? 'a' : down ? 'l' : '');
    setSlot('awaken', awCd, awActive ? 'a' : (awLocked ? 'l' : (f.meter >= 100 && !down ? 'r' : '')));
    setSlot('breaker', brCd, (f.meter >= BREAK_COST && (f.state === 'hit' || f.state === 'block')) ? 'r' : '');
    const netKey = info.online ? `${info.online.status}|${Math.round(info.online.ping)}` : '';
    if (this.last.online !== netKey) {
      this.last.online = netKey;
      if (info.online) {
        this.netPill.classList.remove('hidden');
        this.netPill.textContent = `Online, ${info.online.status}, ${Math.round(info.online.ping)} ms`;
        this.netPill.classList.toggle('bad', info.online.ping > 180 || info.online.status !== 'LIVE');
      } else {
        this.netPill.classList.add('hidden');
      }
    }
  }

  setFighterNames(p1: string, p2: string) {
    const id = (n: string) => n === 'ROOK' ? 0 : n === 'CABLE' ? 1 : n === 'BLASTFORGE' ? 2 : 3;
    this.setHudFighters(id(p1), id(p2));
  }
  setHudFighters(c1: number, c2: number) {
    const key = `${c1}|${c2}`;
    if (this.last.chars === key) return;
    this.last.chars = key;
    this.$('name-p1').textContent = CHAR_NAMES[c1] ?? 'ROOK'; this.$('tag-p1').textContent = CHAR_TAGS[c1] ?? CHAR_TAGS[0];
    this.$('name-p2').textContent = CHAR_NAMES[c2] ?? 'CABLE';
    this.$('tag-p2').textContent = c2 === 2 ? 'Blue furnace' : c2 === 3 ? 'Magenta glass' : c2 === 4 ? 'Cold blood' : c2 === 5 ? 'Red sprite' : c2 === 6 ? 'Stolen blade' : c2 === 7 ? 'Black ice' : c2 === 8 ? 'The first star' : c2 === 9 ? 'Cold glass' : c2 === 10 ? 'Other skull' : c2 === 11 ? 'Red tide' : c2 === 12 ? 'Harvest moon' : c2 === 13 ? 'Other firm' : c2 === 14 ? 'Red dusk' : c2 === 15 ? 'Emerald set' : c2 === 24 ? 'Exile' : c2 === 25 ? 'Night build' : c2 === 26 ? 'Matinee' : c2 === 27 ? 'Other way round' : c2 === 28 ? 'Cold hell' : c2 === 29 ? 'Production model' : c2 === 30 ? 'Dead world' : c2 === 31 ? 'Other hoodie' : c2 === 32 ? 'Cold core' : c2 === 33 ? 'Eclipse plate' : c2 === 34 ? 'High roller' : c2 === 35 ? 'Night whites' : c2 === 36 ? 'Safe mode' : c2 === 37 ? 'Stained glass' : c2 === 21 ? 'Moon day' : c2 === 22 ? 'White mass' : c2 === 23 ? 'Night shift' : c2 === 18 ? 'Dry season' : c2 === 19 ? 'Dress blacks' : c2 === 20 ? 'Other side' : c2 === 16 ? 'Spearmint' : c2 === 17 ? 'Winter issue' : (CHAR_TAGS[c2] ?? CHAR_TAGS[1]);
    const p1 = this.$('hud-p1'), p2 = this.$('hud-p2');
    p1.classList.toggle('char2', c1 === 2);
    p2.classList.toggle('char2', c2 === 2);
    p1.classList.toggle('char4', c1 === 4); p2.classList.toggle('char4', c2 === 4);
    for (const c of [5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16, 17, 18, 19, 20, 21, 22, 23, 24, 25, 26, 27, 28, 29, 30, 31, 32, 33, 34, 35, 36, 37]) { p1.classList.toggle('char' + c, c1 === c); p2.classList.toggle('char' + c, c2 === c); }
    p1.classList.toggle('char3', c1 === 3);
    p2.classList.toggle('char3', c2 === 3);
    p2.classList.toggle('forge-blue', c2 === 2);
    p2.classList.toggle('cipher-magenta', c2 === 3);
  }
  resetHudCache() {
    this.last.hp = [-1, -1]; this.last.aw = [-1, -1]; this.last.timer = -1; this.last.round = -1; this.last.combo = [-1, -1]; this.last.awake = [-1, -1]; this.last.pips = [-1, -1]; this.last.hpnum = [-1, -1]; this.last.online = ''; this.last.drain = [-1, -1]; this.last.chars = '';
    this.lag = [100, 100]; this.lagHold = [0, 0]; this.lastFrame = performance.now();
    this.last.comboDmg = [-1, -1];
    for (const k of Object.keys(this.hots)) this.hots[k].key = '';
  }
  sfxButton() { return this.soundMuted; }
  hideResult() { this.result.classList.add('hidden'); }

  /** Show the loading screen with a real play tip. Starts a fresh wipe-in; safe to call at boot and at match start. */
  showLoader(tip: string, pct = 0, stage = 'Loading assets') {
    const el = this.loaderEl; if (!el) return;
    window.clearTimeout(this.loaderTimer);
    el.classList.remove('done', 'gone');
    el.setAttribute('aria-hidden', 'false');
    if (this.ldTip && tip) this.ldTip.textContent = tip;
    this.loaderPct = -1; this.loaderStage = '';
    this.setLoader(pct, stage);
  }
  /** Update loading progress in percent (0-100). DOM writes happen only when the value changes. */
  setLoader(pct: number, stage?: string) {
    if (!this.loaderEl) return;
    const p = Math.max(0, Math.min(100, Math.round(pct)));
    if (p !== this.loaderPct) {
      this.loaderPct = p;
      if (this.ldFill) this.ldFill.style.transform = `scaleX(${(p / 100).toFixed(3)})`;
      if (this.ldPct) this.ldPct.textContent = String(p).padStart(3, '0');
      if (this.ldBar) this.ldBar.setAttribute('aria-valuenow', String(p));
    }
    if (stage && stage !== this.loaderStage) {
      this.loaderStage = stage;
      if (this.ldStage) this.ldStage.textContent = stage;
    }
  }
  /** Wipe the loader away. Pointer events are released immediately; the DOM node is removed from paint after the wipe. */
  hideLoader(immediate = false) {
    const el = this.loaderEl; if (!el) return;
    window.clearTimeout(this.loaderTimer);
    el.classList.add('done');
    el.setAttribute('aria-hidden', 'true');
    const calm = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    this.loaderTimer = window.setTimeout(() => {
      if (el.classList.contains('done')) el.classList.add('gone');
    }, immediate || calm ? 0 : 340);
  }
}
