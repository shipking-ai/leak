// Downtown's on-screen layer: what there is to do, a tag over each thing, the score, the clock and the needle.
import { DRIPS_ALL, GATES, GOALS, type Plaza, RUN_PAR, START, type Who } from './plaza';
import { MACHINE } from './game/cityMap';

const clock = (t: number) => `${t.toFixed(1)}s`;
export class PlazaHud {
  private el: HTMLElement; private c = new Map<string, HTMLElement>(); private bigT = 0;
  constructor(root: HTMLElement, private project: (x: number, y: number, z: number) => [number, number, boolean]) {
    this.el = document.createElement('div'); this.el.className = 'sq'; this.el.innerHTML = `<details class="sq-list" data-e="list"><summary>Things to do</summary><ul>${[['ball', 'Ball, first to three'], ['punch', 'Punch machine'], ['run', 'Courier run'], ['drips', 'Hidden drips'], ['streak', 'Duels in a row']].map(([k, n]) => `<li><span>${n}</span><b data-e="l-${k}"></b></li>`).join('')}</ul></details>
      ${['ball', 'punch', 'run', 'gate'].map((k) => `<div class="sq-tag" data-e="t-${k}" hidden><b></b><span></span></div>`).join('')}
      <div class="sq-score" data-e="score" hidden></div><div class="sq-big" data-e="big" hidden><b></b><span></span></div><div class="sq-needle" data-e="needle" hidden><i></i><em></em></div>`;
    root.appendChild(this.el); this.el.querySelectorAll<HTMLElement>('[data-e]').forEach((e) => this.c.set(e.dataset.e!, e)); if (innerWidth > 900 && innerHeight > 560) (this.c.get('list') as HTMLDetailsElement).open = true;
  }
  private txt(k: string, v: string) { const e = this.c.get(k)!; if (e.textContent !== v) e.textContent = v; }
  private tag(k: string, name: string, sub: string, at: [number, number, number] | null) {
    const e = this.c.get('t-' + k)!; let show = !!at; if (at) { let [x, y, ok] = this.project(...at); const m = 64, top = 84, foot = innerHeight - 130; if (k === 'gate') { if (!ok) { x = innerWidth - x; y = foot; } x = Math.max(m, Math.min(innerWidth - m, x)); y = Math.max(top, Math.min(foot, y)); } else show = ok && x > 20 && x < innerWidth - 20 && y > 60 && !(x > innerWidth - 340 && y < 250 && (this.c.get('list') as HTMLDetailsElement).open); if (show) e.style.transform = `translate(${x.toFixed(1)}px,${y.toFixed(1)}px) translate(-50%,-100%)`; }
    if (e.hidden === show) e.hidden = !show; if (!show) return; const [b, s] = e.children as unknown as HTMLElement[]; if (b.textContent !== name) b.textContent = name; if (s.textContent !== sub) s.textContent = sub;
  }
  big(a: string, b = '', s = 1.8, low = false) { const e = this.c.get('big')!; e.children[0].textContent = a; e.children[1].textContent = b; e.hidden = false; e.classList.toggle('low', low); e.classList.remove('in'); void e.offsetWidth; e.classList.add('in'); this.bigT = s; }
  hide() { this.el.hidden = true; }
  frame(p: Plaza, me: Who, dt: number) {
    this.el.hidden = false; const S = p.save, far = p.closest(me), g = p.game, hit = p.offer(me); if (this.bigT > 0 && (this.bigT -= dt) <= 0) this.c.get('big')!.hidden = true;
    this.txt('l-ball', S.games ? `${S.games} won` : 'Not won yet'); this.txt('l-punch', S.punch ? String(S.punch) : 'Not tried'); this.txt('l-run', S.run ? clock(S.run) + (S.run > RUN_PAR ? `, beat ${RUN_PAR}s` : '') : `Beat ${RUN_PAR}s`); this.txt('l-drips', `${S.drips.length} of ${DRIPS_ALL}` + (far !== null && S.drips.length + 1 < 99 ? `, ${Math.round(far)} m away` : '')); this.txt('l-streak', p.streak ? `${p.streak}, best ${S.streak}` : S.streak ? `Best ${S.streak}` : 'None yet');
    const near = (x: number, z: number, d = 17) => Math.hypot(me.x - x, me.z - z) < d, free = !p.run && !g;
    this.tag('ball', 'Ball', hit === 'ball' ? 'Hit to kick it' : 'First to three', free && near(p.ball.x, p.ball.z) ? [p.ball.x, p.ball.y + 0.75, p.ball.z] : null);
    this.tag('punch', 'Punch machine', hit === 'punch' ? 'Hit to start' : S.punch ? `Best ${S.punch}` : 'How hard can you hit?', !p.punch && free && near(MACHINE.x, MACHINE.z) ? [MACHINE.x, 2.75, MACHINE.z] : null);
    this.tag('run', 'Courier run', hit === 'run' ? 'Hit to start' : S.run ? `Best ${clock(S.run)}` : 'Once round the block', free && near(START.x, START.z) ? [START.x, 1.9, START.z] : null);
    const r = p.run, q = r ? GATES[r.gate] : null; this.tag('gate', q ? `${Math.round(Math.hypot(me.x - q[0], me.z - q[1]))} m` : '', r ? `Gate ${r.gate + 1} of ${GATES.length}` : '', q ? [q[0], 2.6, q[1]] : null);
    const sc = this.c.get('score')!, line = r ? clock(r.t) : g ? `You ${g.me} – ${g.them} ${g.name}` : ''; if (sc.hidden !== !line) sc.hidden = !line; if (line && sc.textContent !== line) sc.textContent = line;
    if (g && g.me + g.them === 0) sc.title = `First to ${GOALS}`; const n = this.c.get('needle')!, aim = p.punch?.phase === 'aim'; if (aim && this.bigT > 0) this.bigT = 0.001; if (n.hidden === aim) n.hidden = !aim; if (aim) (n.children[1] as HTMLElement).style.left = `${50 + p.needle() * 48}%`;
  }
}
