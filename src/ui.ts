// Plain DOM/CSS menus, HUD, announcements and touch controls. No framework.
import { MatchState, BREAK_COST, awakenMaxTicks, dashCooldown } from './sim';
import { CHAR_DESCS, CHAR_NAMES, CHAR_STATS, CHAR_TAGS, MOVES, moveTotal } from './game/moves';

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
  onPreview(p1: number, p2: number): void;
}

export interface HudInfo { online?: { ping: number; status: string } | null; me?: number; }

const TEMPLATE = `
<div class="fight-fx" id="fight-fx"></div>

<!-- ============ MAIN MENU ============ -->
<section class="screen menu" id="menu">
  <div class="menu-top">
    <span class="brandmark">LEAK <em>//</em> BATTLEGROUNDS PROTOCOL</span>
          <span class="meta">PLAZA 09 · 14:20 PM · CLEAR SKIES · BUILD 0.7 · BLASTFORGE</span>
  </div>
  <div class="menu-main">
    <div class="hero">
      <div class="kicker">DAYLIGHT CITY BATTLEGROUNDS</div>
      <div class="logo-wrap"><h1 class="logo" data-text="LEAK">LEAK</h1></div>
      <div class="logo-slash"></div>
      <p class="tagline">Two fighters. One city plaza. <b>No safe ground.</b></p>
      <div class="mode-row">
        <button class="btn-mode primary" id="btn-ai"><span class="big">PLAY // VS AI</span><small>ONE PLAYER · NORMAL AI</small></button>
        <button class="btn-mode roam" id="btn-roam"><span class="big">ROAM // FREE WALK</span><small>EXPLORE · DRAG TO LOOK · START A FIGHT</small></button>
        <button class="btn-mode secondary" id="btn-local"><span class="big">LOCAL // 2P</span><small>ONE KEYBOARD · NO MERCY</small></button>
        <button class="btn-mode online" id="btn-online"><span class="big">ONLINE // 1V1</span><small>ROOM CODES · REFEREE</small><span class="tag">LIVE</span></button>
      </div>
    </div>
    <div class="fighters">
      <article class="fc rook">
        <div class="emblem rook-e"></div>
        <div class="fc-head"><span class="fc-num">01</span><span class="fc-name">ROOK</span><span class="fc-tag">SHADOW // VIOLET</span></div>
        <p class="fc-desc">Lean hooded street fighter in dark techwear. Fast light chains, shadow-step dash, tendril launcher. His Awakening turns the arena violet with living shadow arms.</p>
        <div class="fc-stats">
          <span class="stat-label">SPEED</span><span class="stat-bar"><i style="width:92%"></i></span>
          <span class="stat-label">POWER</span><span class="stat-bar"><i style="width:62%"></i></span>
          <span class="stat-label">REACH</span><span class="stat-bar"><i style="width:86%"></i></span>
          <span class="stat-label">WEIGHT</span><span class="stat-bar"><i style="width:40%"></i></span>
        </div>
      </article>
      <div class="vs">VS</div>
      <article class="fc cable">
        <div class="emblem cable-e"></div>
        <div class="fc-head"><span class="fc-num">02</span><span class="fc-name">CABLE</span><span class="fc-tag">STORM // WHITE-BLUE</span></div>
        <p class="fc-desc">Stocky hi-vis brawler with a coil of cable over one shoulder. Heavy hooks, a slow earth-shaking slam, and white-blue lightning that never stands still.</p>
        <div class="fc-stats">
          <span class="stat-label">SPEED</span><span class="stat-bar"><i style="width:52%"></i></span>
          <span class="stat-label">POWER</span><span class="stat-bar"><i style="width:96%"></i></span>
          <span class="stat-label">REACH</span><span class="stat-bar"><i style="width:58%"></i></span>
          <span class="stat-label">WEIGHT</span><span class="stat-bar"><i style="width:88%"></i></span>
        </div>
      </article>
      <article class="fc blastforge">
        <div class="emblem blastforge-e"></div>
        <div class="fc-head"><span class="fc-num">03</span><span class="fc-name">BLASTFORGE</span><span class="fc-tag">FORGE // MOLTEN</span></div>
        <p class="fc-desc">Combustion-powered armored fighter. Flame punch chain, a molten slam that leaves a burning patch, rocket dash and a core shockwave. His Awakening removes his own core for 8 seconds of power that drains his HP.</p>
        <div class="fc-stats">
          <span class="stat-label">SPEED</span><span class="stat-bar"><i style="width:44%"></i></span>
          <span class="stat-label">POWER</span><span class="stat-bar"><i style="width:86%"></i></span>
          <span class="stat-label">REACH</span><span class="stat-bar"><i style="width:62%"></i></span>
          <span class="stat-label">WEIGHT</span><span class="stat-bar"><i style="width:90%"></i></span>
        </div>
      </article>
    </div>
  </div>
  <div class="menu-foot">
    <div class="keyrow">
      <span class="keygroup"><b>P1</b><kbd>A</kbd><kbd>D</kbd> MOVE <kbd>SPACE</kbd> JUMP <kbd>J</kbd> LIGHT <kbd>K</kbd> HEAVY <kbd>L</kbd> DASH <kbd>SHIFT</kbd> AIR-DASH <kbd>S</kbd> BLOCK/PARRY <kbd>Q</kbd> AWAKEN <kbd>E</kbd> BREAKER</span>
      <span class="keygroup tc"><b>P2</b><kbd>←</kbd><kbd>→</kbd> MOVE <kbd>↑</kbd> JUMP <kbd>1</kbd> LIGHT <kbd>2</kbd> HEAVY <kbd>3</kbd> DASH/AIR <kbd>↓</kbd> BLOCK <kbd>4</kbd> AWAKEN <kbd>5</kbd> BREAKER</span>
    </div>
    <div class="foot-right"><button class="btn-mini" id="menu-arena">ARENA: PLAZA</button><button class="btn-mini" id="menu-sound">SOUND: ON</button><span>REAL CC0 MODELS · FREE CAMERA · DRAG TO LOOK</span></div>
  </div>
</section>

<!-- ============ ONLINE PANEL ============ -->
<div class="overlay hidden" id="online-panel">
  <div class="panel">
    <button class="panel-close" id="online-close" aria-label="Close">ESC / CLOSE ✕</button>
    <h2>ONLINE // 1V1</h2>
    <p class="lede">Pick your fighter, then open a room and send the 5-character code to a friend. The LEAK referee runs the fight on the server and decides every hit. Each player picks their own fighter when they create or join; the challenger is shown with the P2 palette.</p>
    <div class="online-pick"><span>YOUR FIGHTER</span><div class="pick-row" id="online-pick-row"><button class="pick-btn on" data-ochar="0">ROOK</button><button class="pick-btn" data-ochar="1">CABLE</button><button class="pick-btn" data-ochar="2">BLASTFORGE</button></div></div>
    <div class="online-grid">
      <div class="online-box">
        <h3>CREATE ROOM</h3>
        <p>Host a private arena. You fight as P1 with the fighter picked above.</p>
        <button class="btn-main" id="btn-create-room">OPEN ROOM</button>
      </div>
      <div class="online-box">
        <h3>JOIN ROOM</h3>
        <p>Enter a friend's code. You fight as P2 with the fighter picked above.</p>
        <input class="code-input" id="room-code-input" maxlength="5" placeholder="CODE" autocapitalize="characters" autocomplete="off" spellcheck="false" inputmode="text" />
        <button class="btn-main alt" id="btn-join-room">JOIN ROOM</button>
      </div>
    </div>
    <div class="online-status" id="online-status">Create a room or enter a code to connect.</div>
    <div class="wait-box hidden" id="wait-box">
      <div class="room-code-big" id="room-code-big">-----</div>
      <button class="btn-mini" id="btn-copy-code">COPY ROOM CODE</button>
      <p id="wait-text">WAITING FOR CHALLENGER…</p>
    </div>
  </div>
</div>

<!-- ============ CHARACTER SELECT ============ -->
<div class="overlay hidden" id="select-panel">
  <div class="panel select-card">
    <button class="panel-close" id="select-close">ESC / CLOSE ✕</button>
    <h2 id="select-title">VS AI // CHOOSE FIGHTERS</h2>
    <p class="lede" id="select-lede">Pick your fighter and your opponent.</p>
    <div class="select-cols">
      <div class="select-col" id="sel-col-0">
        <h3 id="sel-title-0">PLAYER 1</h3>
        <div class="pick-row" id="sel-row-0"><button class="pick-btn on" data-side="0" data-char="0">ROOK</button><button class="pick-btn" data-side="0" data-char="1">CABLE</button><button class="pick-btn" data-side="0" data-char="2">BLASTFORGE</button></div>
        <div class="pick-info" id="sel-info-0"></div>
      </div>
      <div class="select-col" id="sel-col-1">
        <h3 id="sel-title-1">OPPONENT</h3>
        <div class="pick-row" id="sel-row-1"><button class="pick-btn" data-side="1" data-char="0">ROOK</button><button class="pick-btn on" data-side="1" data-char="1">CABLE</button><button class="pick-btn" data-side="1" data-char="2">BLASTFORGE</button></div>
        <div class="pick-info" id="sel-info-1"></div>
      </div>
    </div>
    <div class="select-actions"><button class="btn-main" id="btn-select-go">START FIGHT</button></div>
  </div>
</div>

<!-- ============ FIGHT HUD ============ -->
<div class="hud hidden" id="hud">
  <div class="fpanel p1" id="hud-p1">
    <div class="fpanel-top">
      <span class="fname" id="name-p1">ROOK</span><span class="ftag" id="tag-p1">SHADOW // VIOLET</span>
      <span class="pips" id="pips-p1"><i class="pip"></i><i class="pip"></i></span>
    </div>
    <div class="hp-track"><div class="hp-lag" id="lag-p1"></div><div class="hp-fill" id="hp-p1"></div><div class="hp-shine"></div><span class="hp-num" id="hpnum-p1">100</span></div>
    <div class="aw-row"><span class="aw-label" id="awlabel-p1">AWAKENING 0%</span><div class="aw-track" id="awtrack-p1"><div class="aw-fill" id="aw-p1"></div></div></div>
  </div>
  <div class="center-hud">
    <div class="timer" id="timer">60</div>
    <div class="round-label" id="round-label">ROUND 1 // FIRST TO 2</div>
    <div class="hud-tools"><button id="hud-sound" aria-label="Toggle sound">♪ ON</button><button id="hud-exit" aria-label="Exit to menu">EXIT</button></div>
  </div>
  <div class="fpanel p2" id="hud-p2">
    <div class="fpanel-top">
      <span class="fname" id="name-p2">CABLE</span><span class="ftag" id="tag-p2">STORM // WHITE-BLUE</span>
      <span class="pips" id="pips-p2"><i class="pip"></i><i class="pip"></i></span>
    </div>
    <div class="hp-track"><div class="hp-lag" id="lag-p2"></div><div class="hp-fill" id="hp-p2"></div><div class="hp-shine"></div><span class="hp-num" id="hpnum-p2">100</span></div>
    <div class="aw-row"><span class="aw-label" id="awlabel-p2">AWAKENING 0%</span><div class="aw-track" id="awtrack-p2"><div class="aw-fill" id="aw-p2"></div></div></div>
  </div>
  <div class="net-pill hidden" id="net-pill">ONLINE</div>
</div>

<!-- ============ BOTTOM SKILL HOTBAR ============ -->
<div class="hotbar hidden" id="hotbar">
  <div class="hslot s-light" data-slot="light"><span class="hnum">1</span><span class="hicon"><svg viewBox="0 0 24 24"><path d="M5 19L19 5M13 5h6v6M4 12c2.5 4.5 5.5 7 10 8"/></svg></span><span class="hname">LIGHT</span><span class="hkey">J</span><i class="hcd"></i></div>
  <div class="hslot s-heavy" data-slot="heavy"><span class="hnum">2</span><span class="hicon"><svg viewBox="0 0 24 24"><path d="M12 2.5l2.5 5.6 6 .7-4.5 4 1.3 6-5.3-3.2L6.7 18.8l1.3-6-4.5-4 6-.7z"/></svg></span><span class="hname">HEAVY</span><span class="hkey">K</span><i class="hcd"></i></div>
  <div class="hslot s-dash" data-slot="dash"><span class="hnum">3</span><span class="hicon"><svg viewBox="0 0 24 24"><path d="M4 6l6 6-6 6M12 6l6 6-6 6"/></svg></span><span class="hname">DASH</span><span class="hkey">L</span><i class="hcd"></i></div>
  <div class="hslot s-guard" data-slot="guard"><span class="hnum">4</span><span class="hicon"><svg viewBox="0 0 24 24"><path d="M12 3l7 3v5.2c0 4.3-2.9 7.9-7 9.8-4.1-1.9-7-5.5-7-9.8V6z"/></svg></span><span class="hname">GUARD</span><span class="hkey">S</span><i class="hcd"></i></div>
  <div class="hslot s-awaken" data-slot="awaken"><span class="hnum">5</span><span class="hicon"><svg viewBox="0 0 24 24"><path d="M12 2.5c3 4.2 6.2 6.6 6.2 10.6a6.2 6.2 0 01-12.4 0c0-2.1 1-3.6 2.5-4.9.3 2.1 1 3.3 2.1 3.8.4-3.6 1-6.6 1.6-9.5z"/></svg></span><span class="hname">AWAKEN</span><span class="hkey">Q</span><i class="hcd"></i></div>
  <div class="hslot s-breaker" data-slot="breaker"><span class="hnum">6</span><span class="hicon"><svg viewBox="0 0 24 24"><path d="M13 2L4.5 13.5H10L9 22l8.5-11.5H12z"/></svg></span><span class="hname">BREAKER</span><span class="hkey">E</span><i class="hcd"></i></div>
</div>

<!-- ============ ROAM HUD ============ -->
<div class="roam-hud hidden" id="roam-hud">
  <div class="roam-top">
    <span class="roam-kicker">ROAM MODE <em>//</em> PLAZA 09 <em>//</em> <b id="roam-fighter">ROOK</b></span>
    <span class="roam-tip">WALK INTO THE GLOWING RING OR PRESS <kbd>F</kbd> TO START THE FIGHT</span>
  </div>
  <div class="roam-btns">
    <button class="btn-main" id="btn-roam-fight">FIGHT NOW <kbd>F</kbd></button>
    <button class="btn-mini" id="btn-roam-menu">MENU <kbd>ESC</kbd></button>
  </div>
  <div class="roam-hint"><kbd>W</kbd><kbd>A</kbd><kbd>S</kbd><kbd>D</kbd> MOVE · DRAG ORBIT · WHEEL ZOOM · <kbd>SHIFT</kbd> SPRINT</div>
</div>

<div class="combo p1" id="combo-p1"><span class="combo-hits" id="combo-hits-p1">2 HITS</span><span class="combo-dmg" id="combo-dmg-p1">0 DMG</span></div>
<div class="combo p2" id="combo-p2"><span class="combo-hits" id="combo-hits-p2">2 HITS</span><span class="combo-dmg" id="combo-dmg-p2">0 DMG</span></div>

<div class="announce" id="announce"><div class="ann-main" id="ann-main"></div><div class="ann-sub" id="ann-sub"></div></div>
<div class="toast" id="toast"></div>

<!-- ============ RESULT ============ -->
<div class="overlay hidden" id="result">
  <div class="panel result-card">
    <div class="result-kicker" id="result-kicker">MATCH COMPLETE</div>
    <h2 class="result-title" id="result-title">ROOK WINS</h2>
    <p class="result-sub" id="result-sub">2 – 0 · ROOFTOP 07</p>
    <div class="result-btns">
      <button class="btn-main" id="btn-rematch">REMATCH</button>
      <button class="btn-main ghost" id="btn-result-menu">MAIN MENU</button>
    </div>
  </div>
</div>

<!-- ============ TOUCH CONTROLS ============ -->
<div class="touch-layer" id="touch">
  <div class="stick" id="stick" aria-label="Move joystick"><div class="stick-ring"></div><div class="stick-knob" id="stick-knob"></div><span class="stick-label">MOVE</span></div>
  <button class="roam-fight" id="tbtn-fight" aria-label="Start fight">FIGHT</button>
  <div class="pad">
    <button class="tbtn t-awaken" data-t="awaken" aria-label="Awakening">AWAKEN</button>
    <button class="tbtn t-dash" data-t="dash" aria-label="Dash">DASH</button>
    <button class="tbtn t-light" data-t="light" aria-label="Light attack">LIGHT</button>
    <button class="tbtn t-break" data-t="break" aria-label="Combo breaker">BREAK</button>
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
  private selectPanel!: HTMLElement;
  private selectMode: 'ai' | 'local' | 'roam' | null = null;
  private selectPick: [number, number] = [0, 1];
  private roomPick: [number, number] = [0, 1];
  private onlinePick = 0;
  selectOpen = false;
  onlineOpen = false;

  constructor(root: HTMLElement, actions: UIActions) {
    this.root = root; this.actions = actions;
    root.innerHTML = TEMPLATE;
    this.menu = this.$('menu'); this.hud = this.$('hud'); this.fightFx = this.$('fight-fx');
    this.onlinePanel = this.$('online-panel'); this.result = this.$('result'); this.selectPanel = this.$('select-panel');
    this.announceEl = this.$('announce'); this.annMain = this.$('ann-main'); this.annSub = this.$('ann-sub');
    this.toastEl = this.$('toast'); this.netPill = this.$('net-pill'); this.touch = this.$('touch'); this.roamHud = this.$('roam-hud');
    this.onlineStatus = this.$('online-status'); this.waitBox = this.$('wait-box'); this.roomCodeBig = this.$('room-code-big');
    this.waitText = this.$('wait-text'); this.btnCreate = this.$('btn-create-room') as HTMLButtonElement; this.btnJoin = this.$('btn-join-room') as HTMLButtonElement;
    this.codeInput = this.$('room-code-input') as HTMLInputElement;
    this.$('btn-ai').addEventListener('click', () => this.openSelect('ai'));
    this.$('btn-roam').addEventListener('click', () => this.openSelect('roam'));
    this.$('btn-roam-fight').addEventListener('click', () => this.actions.onRoamFight());
    this.$('btn-roam-menu').addEventListener('click', () => this.actions.onMenu());
    this.$('tbtn-fight').addEventListener('click', () => this.actions.onRoamFight());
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
    this.$('online-panel').addEventListener('pointerdown', (e) => { e.stopPropagation(); });
    this.root.querySelectorAll<HTMLElement>('.hslot').forEach((el) => { this.hots[el.dataset.slot ?? ''] = { el, key: '' }; });
  }

  setArenaLabel(variant: string) {
    const el = this.$('menu-arena');
    const label = 'ARENA: ' + variant.toUpperCase();
    if (el.textContent !== label) el.textContent = label;
  }

  private submitJoin() {
    const code = this.codeInput.value.trim().toUpperCase();
    if (code.length < 4) { this.setOnlineStatus('Enter a 4–5 character room code.', 'err'); return; }
    this.actions.onJoinRoom(code, this.onlinePick);
  }

  private pickInfoHtml(c: number): string {
    const s = CHAR_STATS[c] ?? CHAR_STATS[0];
    const rows: [string, number][] = [['POWER', s.power], ['SPEED', s.speed], ['REACH', s.reach], ['WEIGHT', s.weight]];
    return `<div class="pick-name"><b>${CHAR_NAMES[c]}</b><span>${CHAR_TAGS[c]}</span></div><p class="pick-desc">${CHAR_DESCS[c]}</p><div class="pick-stats">${rows.map(([n, v]) => `<span class="stat-label">${n}</span><span class="stat-bar"><i style="width:${v}%"></i></span>`).join('')}</div>`;
  }

  private refreshSelect() {
    if (!this.selectMode) return;
    const mode = this.selectMode;
    const title = this.$('select-title'), lede = this.$('select-lede'), go = this.$('btn-select-go');
    const t0 = this.$('sel-title-0'), t1 = this.$('sel-title-1');
    if (mode === 'ai') { title.textContent = 'VS AI // CHOOSE FIGHTERS'; lede.textContent = 'Pick your fighter and the AI opponent. Every fighter uses the same controls.'; t0.textContent = 'YOUR FIGHTER'; t1.textContent = 'AI OPPONENT'; go.textContent = 'START FIGHT'; }
    else if (mode === 'local') { title.textContent = 'LOCAL 2P // CHOOSE FIGHTERS'; lede.textContent = 'Player 1 and Player 2 each pick a fighter. A Blastforge mirror gives P2 a blue core.'; t0.textContent = 'PLAYER 1'; t1.textContent = 'PLAYER 2'; go.textContent = 'START LOCAL 2P'; }
    else { title.textContent = 'ROAM // CHOOSE FIGHTER'; lede.textContent = 'Walk the Plaza as your fighter, then press F or Enter to start a fight.'; t0.textContent = 'YOUR FIGHTER'; t1.textContent = 'NEXT OPPONENT'; go.textContent = 'START ROAM'; }
    const col1 = this.$('sel-col-1');
    col1.style.display = mode === 'roam' ? 'none' : '';
    const p2 = mode === 'roam' ? 1 : this.selectPick[1];
    for (const side of [0, 1] as const) {
      const c = side === 0 ? this.selectPick[0] : p2;
      this.root.querySelectorAll<HTMLElement>(`#sel-row-${side} .pick-btn`).forEach((b) => b.classList.toggle('on', Number(b.dataset.char) === c));
      const info = this.$('sel-info-' + side);
      const blue = side === 1 && c === 2;
      info.innerHTML = this.pickInfoHtml(c) + (blue ? '<p class="pick-note">P2 MIRROR PALETTE · ICE-BLUE CORE</p>' : '');
      info.className = 'pick-info c' + c;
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
    if (navigator.clipboard?.writeText) navigator.clipboard.writeText(code).then(() => { this.waitText.textContent = 'CODE COPIED · WAITING FOR CHALLENGER…'; }).catch(() => {});
  }

  showMenu() {
    this.menu.classList.remove('hidden');
    this.selectPanel.classList.add('hidden'); this.selectOpen = false; this.selectMode = null;
    this.hud.classList.add('hidden');
    this.roamHud.classList.add('hidden');
    this.$('hotbar').classList.add('hidden');
    this.fightFx.classList.remove('on');
    this.result.classList.add('hidden');
    this.touch.classList.remove('on', 'roam');
    this.hideAnnounce(); this.hideCombos();
  }
  showFight() {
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
    this.hideAnnounce(); this.hideCombos();
  }
  setTouchMode(roam: boolean) { this.touch.classList.toggle('roam', roam); }
  openOnlinePanel() {
    this.onlineOpen = true;
    this.onlinePanel.classList.remove('hidden');
    this.waitBox.classList.add('hidden');
    this.btnCreate.disabled = false; this.btnJoin.disabled = false;
    this.setOnlineStatus('Create a room or enter a code to connect.', '');
    setTimeout(() => { if (this.onlineOpen) this.codeInput.focus(); }, 100);
  }
  closeOnlinePanel() { this.onlineOpen = false; this.onlinePanel.classList.add('hidden'); }
  setOnlineStatus(text: string, cls: 'ok' | 'err' | '' = '', waitingCode?: string) {
    this.onlineStatus.textContent = text;
    this.onlineStatus.className = 'online-status ' + cls;
    if (waitingCode) {
      this.waitBox.classList.remove('hidden');
      this.roomCodeBig.textContent = waitingCode;
      this.waitText.textContent = 'WAITING FOR CHALLENGER…';
      this.btnCreate.disabled = true;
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
  setTouchVisible(on: boolean) { this.touch.classList.toggle('on', on); }
  bumpOnline() {}

  setSound(muted: boolean) {
    this.soundMuted = muted;
    this.$('menu-sound').textContent = muted ? 'SOUND: OFF' : 'SOUND: ON';
    this.$('hud-sound').textContent = muted ? '♪ OFF' : '♪ ON';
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
  showResult(winner: number, names: [string, string], online: boolean, detail: string) {
    const title = this.$('result-title');
    title.textContent = winner === 0 ? names[0] + ' WINS' : names[1] + ' WINS';
    const wName = winner === 0 ? names[0] : names[1];
    title.className = 'result-title' + (wName === 'CABLE' ? ' cable-win' : wName === 'BLASTFORGE' ? ' forge-win' : '');
    this.$('result-kicker').textContent = online ? 'ONLINE MATCH COMPLETE' : 'MATCH COMPLETE';
    this.$('result-sub').textContent = detail;
    const rematch = this.$('btn-rematch') as HTMLButtonElement;
    rematch.style.display = online ? 'none' : '';
    this.hideAnnounce();
    this.result.classList.remove('hidden');
    this.touch.classList.remove('on');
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
      if (this.last.aw[i] !== awRound || this.last.awake[i] !== awMode || (active && forge)) {
        this.last.aw[i] = awRound; this.last.awake[i] = awMode;
        this.$('aw-' + p).style.width = Math.max(0, Math.min(100, awVal)).toFixed(1) + '%';
        const track = this.$('awtrack-' + p);
        track.classList.toggle('full', !active && f.meter >= 100 && !locked);
        track.classList.toggle('active', active);
        let label: string;
        if (active) label = forge ? `CORE OUT ${secsLeft}s · -2 HP/S` : 'AWAKENED';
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
      this.$('round-label').textContent = `ROUND ${st.round} // FIRST TO 2`;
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
    const id = (n: string) => n === 'ROOK' ? 0 : n === 'CABLE' ? 1 : 2;
    this.setHudFighters(id(p1), id(p2));
  }
  setHudFighters(c1: number, c2: number) {
    const key = `${c1}|${c2}`;
    if (this.last.chars === key) return;
    this.last.chars = key;
    this.$('name-p1').textContent = CHAR_NAMES[c1] ?? 'ROOK'; this.$('tag-p1').textContent = CHAR_TAGS[c1] ?? CHAR_TAGS[0];
    this.$('name-p2').textContent = CHAR_NAMES[c2] ?? 'CABLE';
    this.$('tag-p2').textContent = c2 === 2 ? 'FORGE // ICE-BLUE' : (CHAR_TAGS[c2] ?? CHAR_TAGS[1]);
    const p1 = this.$('hud-p1'), p2 = this.$('hud-p2');
    p1.classList.toggle('char2', c1 === 2);
    p2.classList.toggle('char2', c2 === 2);
    p2.classList.toggle('forge-blue', c2 === 2);
  }
  resetHudCache() {
    this.last.hp = [-1, -1]; this.last.aw = [-1, -1]; this.last.timer = -1; this.last.round = -1; this.last.combo = [-1, -1]; this.last.awake = [-1, -1]; this.last.pips = [-1, -1]; this.last.hpnum = [-1, -1]; this.last.online = ''; this.last.drain = [-1, -1]; this.last.chars = '';
    this.lag = [100, 100]; this.lagHold = [0, 0]; this.lastFrame = performance.now();
    this.last.comboDmg = [-1, -1];
    for (const k of Object.keys(this.hots)) this.hots[k].key = '';
  }
  sfxButton() { return this.soundMuted; }
  hideResult() { this.result.classList.add('hidden'); }
}
