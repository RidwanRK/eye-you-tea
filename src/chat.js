// The chat box, top left: what people in this copy of the campus said, and a line to type in. Enter or / opens it,
// Enter sends, Esc closes. While it is open the keys type and do not move you (the input keeps them to itself).
// The log fades after a quiet spell and comes back with the next line. Others' lines also show as speech bubbles
// over their heads (others.js). Lines come from strangers: they are only ever put on the page as text.
import { settings } from './settings.js';
import { shirtColor } from './others.js';

const QUIET = 8000, KEEP = 60;

export class Chat {
  constructor({ net, others, player, $ }) {
    Object.assign(this, { net, others, player });
    this.box = $('chat'); this.log = $('chatLog'); this.form = $('chatForm'); this.input = $('chatInput');
    this.typing = false; this.lastAt = -Infinity; this.closedAt = -Infinity;
    this.form.onsubmit = e => { e.preventDefault(); this.send(); };
    this.input.addEventListener('keydown', e => {
      e.stopPropagation(); // the game's keys (move, E, L, N, Esc for the menu) stay out of it
      if (e.code === 'Escape') this.close();
    });
    this.input.addEventListener('blur', () => this.close());
    net.onChat = l => this.add(l, true);
    net.onHistory = list => { this.log.replaceChildren(); for (const l of list) this.add(l, false); };
    net.onChatNo = why => {
      [...this.log.querySelectorAll('.pending')].at(-1)?.remove();
      this.system(why === 'muted' ? 'A moderator has muted you.' : 'Slow down a little: one line every second and a half.');
    };
    this.apply();
  }

  apply() { this.box.classList.toggle('hidden', !settings.chat); this.others.bubbles = settings.bubbles; if (!settings.chat) this.close(); }

  open() {
    if (!settings.chat || this.typing) return;
    const can = this.net.canChat;
    this.input.disabled = !can;
    this.input.placeholder = can ? 'Say something: Enter to send, Esc to close' : 'Chat needs the game server, which is not reachable now';
    this.typing = this.player.typing = true; this.player.keys.clear();
    this.form.classList.remove('hidden'); this.box.classList.add('active');
    this.input.focus();
    if (!can) setTimeout(() => this.close(), 2500);
  }
  close() {
    if (!this.typing) return;
    this.typing = this.player.typing = false; this.player.keys.clear(); this.closedAt = performance.now();
    this.form.classList.add('hidden'); this.box.classList.remove('active');
    this.input.value = ''; this.input.blur();
    this.lastAt = performance.now(); this.log.scrollTop = this.log.scrollHeight;
  }
  send() {
    const text = this.input.value.trim();
    if (text && this.net.canChat) { this.net.chat(text); this.player.char.face.say(text); this.line(settings.name, settings.shirt, text, 'pending'); }
    this.close();
  }

  // A line from the server. Mine replaces the copy shown when I sent it.
  add(l, live) {
    if (l.id === 0) { this.system(l.text); return; }
    if (l.mine) {
      const p = [...this.log.querySelectorAll('.pending')].find(el => el.dataset.text === l.text);
      if (p) { p.classList.remove('pending'); return; }
      this.line(l.name, settings.shirt, l.text); return;
    }
    const peer = this.net.peers.get(l.id);
    this.line(l.name || 'Student', peer?.shirt ?? 0, l.text);
    if (live) this.others.say(l.id, l.text);
  }
  system(text) { this.line('', 0, text, 'sys'); }
  line(name, shirt, text, kind = '') {
    const el = document.createElement('div'); el.className = `cl ${kind}`; el.dataset.text = text;
    if (name) { const b = document.createElement('b'); b.textContent = name; b.style.setProperty('--c', shirtColor(shirt ?? 0)); el.append(b); }
    el.append(text);
    this.log.append(el);
    while (this.log.childElementCount > KEEP) this.log.firstElementChild.remove();
    this.log.scrollTop = this.log.scrollHeight;
    this.lastAt = performance.now();
  }

  update() { this.log.classList.toggle('recent', this.typing || performance.now() - this.lastAt < QUIET); }
}
