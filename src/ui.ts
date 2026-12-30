// Plain DOM/CSS menus, HUD, announcements and touch controls. No framework.
import { MatchState, BREAK_COST, awakenMaxTicks, dashCooldown } from './sim';
import { CHAR_DESCS, CHAR_NAMES, CHAR_STATS, CHAR_TAGS, MOVES, moveTotal } from './game/moves';
import { audio } from './audio';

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
  onToggleArena(): void;
  onStartRoam(p1: number): void;
  onRoamFight(): void;
  onRoamEmote(id: string): void;
  onRoamCam(): void;
  onPreview(p1: number, p2: number): void;
}

export interface HudInfo { online?: { ping: number; status: string } | null; me?: number; }

const ARROW = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 12h13M13 6l6 6-6 6"/></svg>';
const CLOSE_ICON = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 5l14 14M19 5L5 19"/></svg>';
const SND_ON = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 9.5h3.5L12 6v12l-4.5-3.5H4z"/><path d="M15.5 9.2a4 4 0 010 5.6M18 6.8a7.4 7.4 0 010 10.4"/></svg>';
const SND_OFF = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 9.5h3.5L12 6v12l-4.5-3.5H4z"/><path d="M16 9.5l5 5M21 9.5l-5 5"/></svg>';

const STAT_KEYS: ['POWER' | 'SPEED' | 'REACH' | 'WEIGHT', 'power' | 'speed' | 'reach' | 'weight'][] = [
  ['POWER', 'power'], ['SPEED', 'speed'], ['REACH', 'reach'], ['WEIGHT', 'weight'],
];
const CARD_CLASS = ['rook', 'cable', 'blastforge', 'cipher'];
const cardsHtml = [0, 1, 2, 3].map((c) => {
  const s = CHAR_STATS[c];
  const bars = STAT_KEYS.map(([label, key]) => `<span class="stat-label">${label}</span><span class="stat-bar"><i style="width:${s[key]}%"></i></span>`).join('');
  return `<article class="fc ${CARD_CLASS[c]}">
        <div class="fc-head"><span class="fc-num">0${c + 1}</span><span class="fc-name">${CHAR_NAMES[c]}</span><span class="fc-tag">${CHAR_TAGS[c]}</span></div>
        <p class="fc-desc">${CHAR_DESCS[c]}</p>
        <div class="fc-stats">${bars}</div>
      </article>`;
}).join('\n      ');

const TEMPLATE = `
<div class="fight-fx" id="fight-fx"></div>

<!-- ============ MAIN MENU ============ -->
<section class="screen menu" id="menu">
  <div class="menu-top">
    <span class="brand"><img class="brand-icon" src="/leak-icon.svg" alt="" width="20" height="20" />LEAK <b>//</b> RAIN CITY</span>
    <span class="meta">BUILD 0.9 · CIPHER</span>
  </div>
  <div class="menu-main">
    <div class="hero">
      <div class="logo-wrap"><h1 class="logo">LEAK</h1></div>
      <div class="logo-rule" aria-hidden="true"><i></i><i></i></div>
      <p class="tagline">Best of 3. 60 seconds a round.</p>
      <div class="mode-row">
        <button class="mode-btn m-ai" id="btn-ai" data-sfx="confirm"><span class="mode-name">VS AI</span><span class="mode-desc">Fight the computer. Best of 3.</span><span class="mode-arrow">${ARROW}</span></button>
        <button class="mode-btn m-roam" id="btn-roam" data-sfx="confirm"><span class="mode-name">ROAM</span><span class="mode-desc">Walk the Plaza. Press F to fight.</span><span class="mode-arrow">${ARROW}</span></button>
        <button class="mode-btn m-local" id="btn-local" data-sfx="confirm"><span class="mode-name">LOCAL 2P</span><span class="mode-desc">Two players on one keyboard.</span><span class="mode-arrow">${ARROW}</span></button>
        <button class="mode-btn m-online" id="btn-online" data-sfx="confirm"><span class="mode-name">ONLINE 1V1</span><span class="mode-desc">Play a friend with a room code.</span><span class="mode-arrow">${ARROW}</span></button>
      </div>
    </div>
    <div class="fighters">
      ${cardsHtml}
    </div>
  </div>
  <div class="menu-foot">
    <div class="keyrow">
      <span class="keygroup"><b>P1</b><kbd>A</kbd><kbd>D</kbd><span class="kl">MOVE</span><kbd>SPACE</kbd><span class="kl">JUMP</span><kbd>J</kbd><span class="kl">LIGHT</span><kbd>K</kbd><span class="kl">HEAVY</span><kbd>L</kbd><span class="kl">DASH</span><kbd>SHIFT</kbd><span class="kl">AIR-DASH</span><kbd>S</kbd><span class="kl">BLOCK</span><kbd>Q</kbd><span class="kl">AWAKEN</span><kbd>E</kbd><span class="kl">BREAKER</span></span>
      <span class="keygroup"><b>P2</b><kbd>←</kbd><kbd>→</kbd><span class="kl">MOVE</span><kbd>↑</kbd><span class="kl">JUMP</span><kbd>1</kbd><span class="kl">LIGHT</span><kbd>2</kbd><span class="kl">HEAVY</span><kbd>3</kbd><span class="kl">DASH</span><kbd>↓</kbd><span class="kl">BLOCK</span><kbd>4</kbd><span class="kl">AWAKEN</span><kbd>5</kbd><span class="kl">BREAKER</span></span>
    </div>
    <div class="foot-right"><button class="btn-small" id="menu-arena">ARENA: PLAZA</button><button class="btn-small" id="menu-sound">SOUND: ON</button></div>
  </div>
</section>

<!-- ============ ONLINE PANEL ============ -->
<div class="overlay hidden" id="online-panel">
  <div class="panel" role="dialog" aria-modal="true" aria-labelledby="online-title">
    <div class="panel-head">
      <h2 id="online-title">ONLINE 1V1</h2>
      <button class="panel-close" id="online-close" aria-label="Close online panel">${CLOSE_ICON}<span class="esc">ESC</span> CLOSE</button>
    </div>
    <p class="lede">Pick your fighter, then open a room or enter a friend's code. The server runs the match. Host plays as Player 1; the player who joins is Player 2.</p>
    <div class="online-pick"><span>YOUR FIGHTER</span><div class="pick-row" id="online-pick-row"><button class="pick-btn on" data-ochar="0">ROOK</button><button class="pick-btn" data-ochar="1">CABLE</button><button class="pick-btn" data-ochar="2">BLASTFORGE</button><button class="pick-btn" data-ochar="3">CIPHER</button></div></div>
    <div class="online-grid">
      <div class="online-box">
        <h3>CREATE ROOM</h3>
        <p>You play as Player 1.</p>
        <button class="btn primary" id="btn-create-room" data-sfx="confirm">OPEN ROOM</button>
      </div>
      <div class="online-box">
        <h3>JOIN ROOM</h3>
        <p>You play as Player 2.</p>
        <input class="code-input" id="room-code-input" maxlength="5" placeholder="ROOM CODE" aria-label="Room code" autocapitalize="characters" autocomplete="off" spellcheck="false" inputmode="text" />
        <button class="btn cyan" id="btn-join-room" data-sfx="confirm">JOIN ROOM</button>
      </div>
    </div>
    <div class="online-status" id="online-status">Open a room or enter a code.</div>
    <div class="wait-box hidden" id="wait-box">
      <div class="room-code-big" id="room-code-big">-----</div>
      <button class="btn-small" id="btn-copy-code">COPY CODE</button>
      <p id="wait-text">WAITING FOR CHALLENGER</p>
    </div>
  </div>
</div>

<!-- ============ CHARACTER SELECT ============ -->
<div class="overlay hidden" id="select-panel">
  <div class="panel select-card" role="dialog" aria-modal="true" aria-labelledby="select-title">
    <div class="panel-head">
      <h2 id="select-title">VS AI · CHOOSE FIGHTERS</h2>
      <button class="panel-close" id="select-close" aria-label="Close fighter select">${CLOSE_ICON}<span class="esc">ESC</span> CLOSE</button>
    </div>
    <p class="lede" id="select-lede">Pick your fighter and the AI opponent.</p>
    <div class="select-cols">
      <div class="select-col" id="sel-col-0">
        <h3 id="sel-title-0">YOUR FIGHTER</h3>
        <div class="pick-row" id="sel-row-0"><button class="pick-btn on" data-side="0" data-char="0">ROOK</button><button class="pick-btn" data-side="0" data-char="1">CABLE</button><button class="pick-btn" data-side="0" data-char="2">BLASTFORGE</button><button class="pick-btn" data-side="0" data-char="3">CIPHER</button></div>
        <div class="pick-info" id="sel-info-0"></div>
      </div>
      <div class="select-col" id="sel-col-1">
        <h3 id="sel-title-1">AI OPPONENT</h3>
        <div class="pick-row" id="sel-row-1"><button class="pick-btn" data-side="1" data-char="0">ROOK</button><button class="pick-btn on" data-side="1" data-char="1">CABLE</button><button class="pick-btn" data-side="1" data-char="2">BLASTFORGE</button><button class="pick-btn" data-side="1" data-char="3">CIPHER</button></div>
        <div class="pick-info" id="sel-info-1"></div>
      </div>
    </div>
    <div class="select-actions"><button class="btn primary" id="btn-select-go" data-sfx="confirm">START FIGHT</button></div>
  </div>
</div>

<!-- ============ FIGHT HUD ============ -->
<div class="hud hidden" id="hud">
  <div class="fpanel p1" id="hud-p1">
    <div class="fpanel-top">
      <span class="fname" id="name-p1">ROOK</span><span class="ftag" id="tag-p1">SHADOW // VIOLET</span>
      <span class="pips" id="pips-p1"><i class="pip"></i><i class="pip"></i></span>
    </div>
    <div class="hp-track"><div class="hp-lag" id="lag-p1"></div><div class="hp-fill" id="hp-p1"></div><span class="hp-num" id="hpnum-p1">100</span></div>
    <div class="aw-row"><div class="aw-track" id="awtrack-p1"><div class="aw-fill" id="aw-p1"></div></div><span class="aw-label" id="awlabel-p1">AWAKENING 0%</span></div>
  </div>
  <div class="center-hud">
    <div class="timer" id="timer">60</div>
    <div class="round-label"><span id="round-num">ROUND 1</span><span class="round-extra"> · FIRST TO 2</span></div>
    <div class="hud-tools"><button id="hud-sound" class="snd" aria-label="Toggle sound">${SND_ON}${SND_OFF}<span class="snd-text">ON</span></button><button id="hud-exit" aria-label="Exit to menu">EXIT</button></div>
  </div>
  <div class="fpanel p2" id="hud-p2">
    <div class="fpanel-top">
      <span class="fname" id="name-p2">CABLE</span><span class="ftag" id="tag-p2">STORM // WHITE-BLUE</span>
      <span class="pips" id="pips-p2"><i class="pip"></i><i class="pip"></i></span>
    </div>
    <div class="hp-track"><div class="hp-lag" id="lag-p2"></div><div class="hp-fill" id="hp-p2"></div><span class="hp-num" id="hpnum-p2">100</span></div>
    <div class="aw-row"><div class="aw-track" id="awtrack-p2"><div class="aw-fill" id="aw-p2"></div></div><span class="aw-label" id="awlabel-p2">AWAKENING 0%</span></div>
  </div>
  <div class="net-pill hidden" id="net-pill">ONLINE</div>
</div>

<!-- ============ BOTTOM SKILL HOTBAR ============ -->
<div class="hotbar hidden" id="hotbar">
  <div class="hslot s-light" data-slot="light"><span class="hicon"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 19L19 5M13 5h6v6M4 12c2.5 4.5 5.5 7 10 8"/></svg></span><span class="hname">LIGHT</span><span class="hkey">J</span><i class="hcd"></i></div>
  <div class="hslot s-heavy" data-slot="heavy"><span class="hicon"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 2.5l2.5 5.6 6 .7-4.5 4 1.3 6-5.3-3.2L6.7 18.8l1.3-6-4.5-4 6-.7z"/></svg></span><span class="hname">HEAVY</span><span class="hkey">K</span><i class="hcd"></i></div>
  <div class="hslot s-dash" data-slot="dash"><span class="hicon"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 6l6 6-6 6M12 6l6 6-6 6"/></svg></span><span class="hname">DASH</span><span class="hkey">L</span><i class="hcd"></i></div>
  <div class="hslot s-guard" data-slot="guard"><span class="hicon"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 3l7 3v5.2c0 4.3-2.9 7.9-7 9.8-4.1-1.9-7-5.5-7-9.8V6z"/></svg></span><span class="hname">BLOCK</span><span class="hkey">S</span><i class="hcd"></i></div>
  <div class="hslot s-awaken" data-slot="awaken"><span class="hicon"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 2.5c3 4.2 6.2 6.6 6.2 10.6a6.2 6.2 0 01-12.4 0c0-2.1 1-3.6 2.5-4.9.3 2.1 1 3.3 2.1 3.8.4-3.6 1-6.6 1.6-9.5z"/></svg></span><span class="hname">AWAKEN</span><span class="hkey">Q</span><i class="hcd"></i></div>
  <div class="hslot s-breaker" data-slot="breaker"><span class="hicon"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M13 2L4.5 13.5H10L9 22l8.5-11.5H12z"/></svg></span><span class="hname">BREAKER</span><span class="hkey">E</span><i class="hcd"></i></div>
</div>

<!-- ============ ROAM HUD ============ -->
<div class="roam-hud hidden" id="roam-hud">
  <div class="roam-top">
    <span class="roam-kicker">ROAM · PLAZA 09 · <b id="roam-fighter">ROOK</b></span>
    <i class="roam-net" id="roam-net">AI WALKERS</i>
    <span class="roam-tip"><span class="tip-long">Walk up + attack (<kbd>J</kbd> / <kbd>K</kbd>) to fight</span><span class="tip-short">Attack up close to fight</span></span>
  </div>
  <div class="roam-target hidden" id="roam-target"></div>
  <div class="roam-btns">
    <button class="btn primary" id="btn-roam-fight" data-sfx="confirm">FIGHT NOW <kbd>F</kbd></button>
    <button class="btn-small" id="btn-roam-emote" data-sfx="confirm">EMOTE <kbd>B</kbd></button>
    <button class="btn-small" id="btn-roam-cam">RESET CAM <kbd>R</kbd></button>
    <button class="btn-small" id="btn-roam-menu">MENU <kbd>ESC</kbd></button>
  </div>
  <div class="emote-panel hidden" id="emote-panel" role="group" aria-label="Emotes">
    <span class="emote-title">EMOTE</span>
    <button class="emote-btn" data-emote="wave" data-sfx="confirm"><b>1</b>WAVE</button>
    <button class="emote-btn" data-emote="taunt" data-sfx="confirm"><b>2</b>TAUNT</button>
    <button class="emote-btn" data-emote="sit" data-sfx="confirm"><b>3</b>SIT</button>
    <button class="emote-btn" data-emote="cheer" data-sfx="confirm"><b>4</b>CHEER</button>
    <button class="emote-close" id="emote-close">CLOSE <kbd>B</kbd></button>
  </div>
  <div class="roam-hint"><kbd>W</kbd><kbd>A</kbd><kbd>S</kbd><kbd>D</kbd> MOVE · DRAG TO LOOK · WHEEL / PINCH TO ZOOM (IN = FIRST PERSON) · <kbd>SHIFT</kbd> SPRINT · <kbd>R</kbd> RESET CAM</div>
</div>

<div class="combo p1" id="combo-p1"><span class="combo-hits" id="combo-hits-p1">2 HITS</span><span class="combo-dmg" id="combo-dmg-p1">0 DMG</span></div>
<div class="combo p2" id="combo-p2"><span class="combo-hits" id="combo-hits-p2">2 HITS</span><span class="combo-dmg" id="combo-dmg-p2">0 DMG</span></div>

<div class="announce" id="announce"><div class="ann-main" id="ann-main"></div><div class="ann-sub" id="ann-sub"></div></div>
<div class="toast" id="toast"></div>

<!-- ============ RESULT ============ -->
<div class="overlay hidden" id="result">
  <div class="panel result-card" role="dialog" aria-modal="true" aria-labelledby="result-title">
    <img class="result-seal" src="/leak-mark-mono.svg" alt="" width="40" height="40" />
    <div class="result-kicker" id="result-kicker">MATCH COMPLETE</div>
    <h2 class="result-title" id="result-title">ROOK WINS</h2>
    <p class="result-sub" id="result-sub">2 – 0 · PLAZA 09</p>
    <div class="result-btns">
      <button class="btn primary" id="btn-rematch" data-sfx="confirm">REMATCH</button>
      <button class="btn ghost" id="btn-result-menu">MAIN MENU</button>
    </div>
  </div>
</div>

<!-- ============ TOUCH CONTROLS ============ -->
<div class="touch-layer" id="touch">
  <div class="stick" id="stick" aria-label="Move joystick"><div class="stick-ring"></div><div class="stick-knob" id="stick-knob"></div><span class="stick-label">MOVE</span></div>
  <button class="roam-fight" id="tbtn-fight" aria-label="Start fight">FIGHT</button>
  <button class="roam-emote-btn" id="tbtn-emote" aria-label="Emotes">EMOTE</button>
  <button class="roam-cam" id="tbtn-cam" aria-label="Reset camera">CAM</button>
  <div class="pad">
    <button class="tbtn t-awaken" data-t="awaken" aria-label="Awakening">AWAKEN</button>
    <button class="tbtn t-dash" data-t="dash" aria-label="Dash">DASH</button>
    <button class="tbtn t-light" data-t="light" aria-label="Light attack">LIGHT</button>
    <button class="tbtn t-break" data-t="break" aria-label="Breaker">BREAKER</button>
    <button class="tbtn t-block" data-t="block" aria-label="Block and parry">BLOCK</button>
    <button class="tbtn t-heavy" data-t="heavy" aria-label="Heavy attack">HEAVY</button>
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
        this.root.querySelectorAll<HTMLElement>('#online-pick-row .pick-btn').forEach((x) => x.classList.toggle('on', x === b));
      });
    });
    this.codeInput.addEventListener('keydown', (e) => { e.stopPropagation(); if (e.key === 'Enter') this.submitJoin(); });
    this.codeInput.addEventListener('input', () => { this.codeInput.value = this.codeInput.value.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 5); });
    this.$('btn-copy-code').addEventListener('click', () => this.copyCode());
    this.$('hud-sound').addEventListener('click', () => this.actions.onToggleSound());
    this.$('menu-sound').addEventListener('click', () => this.actions.onToggleSound());
    this.$('hud-exit').addEventListener('click', () => this.actions.onMenu());
    this.$('btn-rematch').addEventListener('click', () => this.actions.onRematch());
    this.$('btn-result-menu').addEventListener('click', () => this.actions.onMenu());
    this.$('menu-arena').addEventListener('click', () => this.actions.onToggleArena());
    this.root.querySelectorAll<HTMLElement>('.hslot').forEach((el) => { this.hots[el.dataset.slot ?? ''] = { el, key: '' }; });
    // Keep the scrim from closing anything by accident, but let a click on it blur text input.
    this.codeInput.addEventListener('blur', () => { /* keep */ });
  }

  setArenaLabel(variant: string) {
    const el = this.$('menu-arena');
    const label = 'ARENA: ' + variant.toUpperCase();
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
    const mode = this.selectMode;
    const title = this.$('select-title'), lede = this.$('select-lede'), go = this.$('btn-select-go');
    const t0 = this.$('sel-title-0'), t1 = this.$('sel-title-1');
    if (mode === 'ai') { title.textContent = 'VS AI · CHOOSE FIGHTERS'; lede.textContent = 'Pick your fighter and the AI opponent.'; t0.textContent = 'YOUR FIGHTER'; t1.textContent = 'AI OPPONENT'; go.textContent = 'START FIGHT'; }
    else if (mode === 'local') { title.textContent = 'LOCAL 2P · CHOOSE FIGHTERS'; lede.textContent = 'Player 1 and Player 2 each pick a fighter. In a Blastforge mirror, Player 2 gets the blue core; in a Cipher mirror, Player 2 gets the magenta shards.'; t0.textContent = 'PLAYER 1'; t1.textContent = 'PLAYER 2'; go.textContent = 'START LOCAL 2P'; }
    else { title.textContent = 'ROAM · CHOOSE FIGHTER'; lede.textContent = 'Pick who you walk the Plaza as. Press F or Enter to start a fight.'; t0.textContent = 'YOUR FIGHTER'; t1.textContent = 'NEXT OPPONENT'; go.textContent = 'START ROAM'; }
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
      info.innerHTML = this.pickInfoHtml(c, side === 1 && c === 3 ? 'GLITCH // MAGENTA' : undefined) + (blue ? '<p class="pick-note">PLAYER 2 USES THE BLUE CORE</p>' : magenta ? '<p class="pick-note magenta">PLAYER 2 USES THE MAGENTA SHARDS</p>' : '');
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
    this.actions.onPreview(0, 1);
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
    if (navigator.clipboard?.writeText) navigator.clipboard.writeText(code).then(() => { this.waitText.textContent = 'CODE COPIED · WAITING FOR CHALLENGER'; }).catch(() => {});
  }

  showMenu() {
    this.menu.classList.remove('hidden');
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
  setTouchMode(roam: boolean) { this.touch.classList.toggle('roam', roam); }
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
      this.waitText.textContent = 'WAITING FOR CHALLENGER';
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
    this.$('menu-sound').textContent = muted ? 'SOUND: OFF' : 'SOUND: ON';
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
    title.textContent = winner === 0 ? names[0] + ' WINS' : names[1] + ' WINS';
    const wName = winner === 0 ? names[0] : names[1];
    title.className = 'result-title' + (wName === 'CABLE' ? ' cable-win' : wName === 'BLASTFORGE' ? ' forge-win' : wName === 'CIPHER' ? ' cipher-win' : '');
    this.$('result-kicker').textContent = lobbyBack ? (online ? 'ONLINE LOBBY DUEL COMPLETE' : 'PLAZA DUEL COMPLETE') : online ? 'ONLINE MATCH COMPLETE' : 'MATCH COMPLETE';
    this.$('result-sub').textContent = detail;
    const rematch = this.$('btn-rematch') as HTMLButtonElement;
    rematch.textContent = lobbyBack ? 'BACK TO PLAZA' : 'REMATCH';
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
        if (active) label = forge ? `CORE REMOVED ${secsLeft}s · -2 HP/S` : cipher ? `SHATTERED CODE ${secsLeft}s` : 'AWAKENED';
        else if (locked) label = 'AWAKENING LOCKED · HP < 15';
        else if (f.meter >= 100) label = 'AWAKENING READY';
        else label = `AWAKENING ${Math.floor(f.meter)}%`;
        const lbl = this.$('awlabel-' + p);
        if (lbl.textContent !== label) lbl.textContent = label;
      }
      // combo
      const showCombo = f.combo >= 2 && (f.state === 'hit' || f.state === 'ragdoll');
      if (this.last.combo[i] !== f.combo || this.last.comboDmg[i] !== f.comboDmg) {
        this.last.combo[i] = f.combo; this.last.comboDmg[i] = f.comboDmg;
        const el = this.$('combo-' + p);
        el.classList.toggle('show', showCombo);
        this.$('combo-hits-' + p).textContent = `${f.combo} HIT${f.combo === 1 ? '' : 'S'}`;
        this.$('combo-dmg-' + p).textContent = `${f.comboDmg} DMG`;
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
      this.$('round-num').textContent = `ROUND ${st.round}`;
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
        this.netPill.textContent = `ONLINE · ${info.online.status} · ${Math.round(info.online.ping)} MS`;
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
    this.$('tag-p2').textContent = c2 === 2 ? 'FORGE // ICE-BLUE' : c2 === 3 ? 'GLITCH // MAGENTA' : (CHAR_TAGS[c2] ?? CHAR_TAGS[1]);
    const p1 = this.$('hud-p1'), p2 = this.$('hud-p2');
    p1.classList.toggle('char2', c1 === 2);
    p2.classList.toggle('char2', c2 === 2);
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
  showLoader(tip: string, pct = 0, stage = 'LOADING ASSETS') {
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
