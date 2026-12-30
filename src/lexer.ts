export enum TokenType {
  Number, String, Identifier, Keyword,
  Plus, Minus, Star, Slash, Percent, Caret,
  Hash, Tilde,
  Eq, Ne, Le, Ge, Lt, Gt, Assign,
  LParen, RParen, LBrace, RBrace, LBracket, RBracket,
  Semi, Colon, DoubleColon, Comma, Dot, Concat, Ellipsis,
  EOF,
}

export interface Token {
  type: TokenType;
  value: string;
  line: number;
  raw?: boolean;
}

const KEYWORDS = new Set([
  'and','break','do','else','elseif','end','false','for','function',
  'if','in','local','nil','not','or','repeat','return','then',
  'true','until','while',
]);

const MULTI_CHAR: [string, TokenType][] = [
  ['...', TokenType.Ellipsis], ['..', TokenType.Concat],
  ['==', TokenType.Eq], ['~=', TokenType.Ne], ['<=', TokenType.Le], ['>=', TokenType.Ge],
];

const SINGLE_CHAR: Record<string, TokenType> = {
  '+': TokenType.Plus, '-': TokenType.Minus, '*': TokenType.Star,
  '/': TokenType.Slash, '%': TokenType.Percent, '^': TokenType.Caret,
  '#': TokenType.Hash, '~': TokenType.Tilde,
  '<': TokenType.Lt, '>': TokenType.Gt, '=': TokenType.Assign,
  '(': TokenType.LParen, ')': TokenType.RParen, '{': TokenType.LBrace, '}': TokenType.RBrace,
  '[': TokenType.LBracket, ']': TokenType.RBracket, ';': TokenType.Semi,
  ':': TokenType.Colon, ',': TokenType.Comma, '.': TokenType.Dot,
};

export class Lexer {
  private pos = 0;
  private line = 1;
  private src: string;

  constructor(src: string) { this.src = src; }

  private peek(o = 0): string { return this.src[this.pos + o] ?? ''; }
  private advance(): string {
    const ch = this.src[this.pos++] ?? '';
    if (ch === '\n') this.line++;
    return ch;
  }

  private skipTrivia(): void {
    while (this.pos < this.src.length) {
      const ch = this.peek();
      if (/\s/.test(ch)) { this.advance(); continue; }
      if (ch === '-' && this.peek(1) === '-') {
        this.advance(); this.advance();
        if (this.peek() === '[') {
          const eq = this.peekLongBracketLevel();
          if (eq >= 0) { this.consumeLongBracket(eq); continue; }
        }
        while (this.pos < this.src.length && this.peek() !== '\n') this.advance();
        continue;
      }
      break;
    }
  }

  private peekLongBracketLevel(): number {
    if (this.peek() !== '[') return -1;
    let i = 1;
    while (this.peek(i) === '=') i++;
    return this.peek(i) === '[' ? i - 1 : -1;
  }

  private consumeLongBracket(level: number): void {
    this.advance();
    for (let i = 0; i < level; i++) this.advance();
    this.advance();
    const close = ']' + '='.repeat(level) + ']';
    while (this.pos < this.src.length) {
      if (this.src.startsWith(close, this.pos)) {
        for (let i = 0; i < close.length; i++) this.advance();
        return;
      }
      this.advance();
    }
    throw new Error(`Unterminated long bracket at line ${this.line}`);
  }

  private readString(quote: string): Token {
    const startLine = this.line;
    let value = '';
    this.advance();
    while (this.pos < this.src.length) {
      const ch = this.advance();
      if (ch === quote) return { type: TokenType.String, value, line: startLine };
      if (ch === '\\') {
        const esc = this.advance();
        value += '\\' + esc;
      } else if (ch === '\n') {
        throw new Error(`Unterminated string at line ${startLine}`);
      } else value += ch;
    }
    throw new Error(`Unterminated string at line ${startLine}`);
  }

  next(): Token {
    this.skipTrivia();
    if (this.pos >= this.src.length) return { type: TokenType.EOF, value: '', line: this.line };

    const startLine = this.line;
    const ch = this.peek();

    if (ch === '[') {
      const level = this.peekLongBracketLevel();
      if (level >= 0) {
        const start = this.pos;
        this.consumeLongBracket(level);
        const raw = this.src.slice(start, this.pos);
        const inner = raw.slice(level + 2, raw.length - (level + 2));
        const cleaned = inner.startsWith('\n') ? inner.slice(1) : inner;
        return { type: TokenType.String, value: cleaned, line: startLine, raw: true };
      }
    }
    if (ch === '"' || ch === "'") return this.readString(ch);

    if (/[0-9]/.test(ch) || (ch === '.' && /[0-9]/.test(this.peek(1)))) {
      let num = '';
      if (ch === '0' && (this.peek(1) === 'x' || this.peek(1) === 'X')) {
        num += this.advance() + this.advance();
        while (/[0-9a-fA-F]/.test(this.peek())) num += this.advance();
      } else {
        while (/[0-9]/.test(this.peek())) num += this.advance();
        if (this.peek() === '.') {
          num += this.advance();
          while (/[0-9]/.test(this.peek())) num += this.advance();
        }
        if (this.peek() === 'e' || this.peek() === 'E') {
          num += this.advance();
          if (this.peek() === '+' || this.peek() === '-') num += this.advance();
          while (/[0-9]/.test(this.peek())) num += this.advance();
        }
      }
      return { type: TokenType.Number, value: num, line: startLine };
    }

    if (/[a-zA-Z_]/.test(ch)) {
      let id = '';
      while (/[a-zA-Z0-9_]/.test(this.peek())) id += this.advance();
      return { type: KEYWORDS.has(id) ? TokenType.Keyword : TokenType.Identifier, value: id, line: startLine };
    }

    for (const [str, type] of MULTI_CHAR) {
      if (this.src.startsWith(str, this.pos)) {
        for (let i = 0; i < str.length; i++) this.advance();
        return { type, value: str, line: startLine };
      }
    }

    const single = SINGLE_CHAR[ch];
    if (single !== undefined) {
      this.advance();
      return { type: single, value: ch, line: startLine };
    }
    throw new Error(`Unexpected character '${ch}' at line ${this.line}`);
  }

  tokenize(): Token[] {
    const tokens: Token[] = [];
    while (true) {
      const t = this.next();
      tokens.push(t);
      if (t.type === TokenType.EOF) break;
    }
    return tokens;
  }
}
