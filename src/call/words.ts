// What's said in a call, as short lines that drift up behind the phone: the
// newest nearly sharp, older ones more and more blurred.

export type Speaker = 'karl' | 'visitor';
export interface Line {
  who: Speaker;
  text: string;
  /** Of what's still being said, the words after text that may yet change. */
  rest?: string;
}

export const MAX_LINES = 6;
const MAX_CHARS = 32;
/** About how fast speech goes. Text arrives sooner than it's said. */
const CHARS_PER_SECOND = 17;

/** The lines so far. Karl's words come out at the pace of speech. */
export class Transcript {
  readonly lines: Line[] = [];
  /** What the visitor is saying, before it's heard. */
  private draft: Line[] = [];
  private pending = '';
  private credit = 0;
  private fresh = true; // the next words start a new line

  /** What a speaker said, or more of what Karl is saying. */
  add(who: Speaker, text: string): void {
    if (who === 'karl') {
      // It comes a sentence or a few at a time, without the space between.
      if (text.trim()) this.pending += `${text.trim().replace(/\s+/g, ' ')} `;
      return;
    }
    this.draft = [];
    this.fresh = true;
    for (const word of text.trim().split(/\s+/)) this.write(who, `${word} `);
    this.fresh = true;
  }

  /** What the visitor is saying so far, in place of what they were. */
  partial(firm: string, rest: string): void {
    const words = [...split(firm).map((w) => ({ w, firm: true })), ...split(rest).map((w) => ({ w, firm: false }))];
    const lines: { text: string[]; rest: string[] }[] = [];
    let length = MAX_CHARS + 1;
    for (const { w, firm } of words) {
      if (length + 1 + w.length > MAX_CHARS) {
        lines.push({ text: [], rest: [] });
        length = -1;
      }
      length += 1 + w.length;
      lines.at(-1)![firm ? 'text' : 'rest'].push(w);
    }
    // The same lines, changed, so they don't fade in again.
    this.draft = lines.slice(-MAX_LINES).map((l, i) => {
      const line: Line = this.draft[i] ?? { who: 'visitor', text: '' };
      line.text = l.text.join(' ');
      line.rest = (l.text.length && l.rest.length ? ' ' : '') + l.rest.join(' ');
      return line;
    });
  }

  /** The lines to show: those so far, then what's being said. */
  shown(): Line[] {
    return [...this.lines, ...this.draft].slice(-MAX_LINES);
  }

  /** Karl stopped talking: what wasn't said isn't shown. */
  interrupt(): void {
    this.pending = '';
    this.fresh = true;
  }

  /** Karl said all of it: show any words the pace was behind on. */
  finish(): void {
    while (this.pending) this.next();
    this.credit = 0;
    this.fresh = true;
  }

  /** Show what's said by now. Returns whether the lines changed. */
  tick(seconds: number, talking: boolean): boolean {
    if (!this.pending || !talking) return false;
    this.credit += seconds * CHARS_PER_SECOND;
    let changed = false;
    while (this.pending && this.credit >= this.wordEnd()) {
      this.credit -= this.next();
      changed = true;
    }
    if (!this.pending) this.credit = 0;
    return changed;
  }

  /** Where the next word ends: whole words, so a line never breaks inside one. */
  private wordEnd(): number {
    return this.pending.search(/\S\s/) + 1 || this.pending.length;
  }

  /** Show the next word. Returns its length. */
  private next(): number {
    const end = this.wordEnd();
    this.write('karl', this.pending.slice(0, end + 1));
    this.pending = this.pending.slice(end + 1);
    return end;
  }

  private write(who: Speaker, word: string): void {
    const last = this.lines.at(-1);
    if (last && !this.fresh && last.who === who && last.text.length + word.trimEnd().length <= MAX_CHARS) {
      last.text += word;
    } else if (word.trim()) {
      this.lines.push({ who, text: word.trimStart() });
      if (this.lines.length > MAX_LINES) this.lines.shift();
    }
    this.fresh = false;
  }
}

function split(text: string): string[] {
  return text.split(/\s+/).filter(Boolean);
}

/** Shows a transcript's lines, each blurred by its age (style.css). */
export class WordsView {
  readonly el = document.createElement('div');
  private readonly shown = new Map<Line, HTMLElement>();
  /** What each line shows: its firm words, then the rest. */
  private readonly drawn = new WeakMap<HTMLElement, string>();

  constructor() {
    this.el.className = 'call-words';
  }

  show(lines: readonly Line[]): void {
    for (const [line, p] of this.shown) {
      if (lines.includes(line)) continue;
      p.remove();
      this.shown.delete(line);
    }
    lines.forEach((line, i) => {
      let p = this.shown.get(line);
      if (!p) {
        p = document.createElement('p');
        p.dataset['who'] = line.who;
        this.shown.set(line, p);
      }
      // A line pushed out by what's being said comes back in its place.
      if (this.el.children[i] !== p) this.el.insertBefore(p, this.el.children[i] ?? null);
      const rest = line.rest ?? '';
      if (this.drawn.get(p) !== `${line.text}\n${rest}`) {
        this.drawn.set(p, `${line.text}\n${rest}`);
        p.textContent = line.text;
        if (rest) p.append(Object.assign(document.createElement('span'), { className: 'rest', textContent: rest }));
      }
      p.dataset['age'] = String(lines.length - 1 - i);
    });
  }
}
