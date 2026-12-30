import { Token, TokenType, Lexer } from './lexer.js';
import type { Block, Statement, Expression, TableField } from './ast.js';

export class Parser {
  private tokens: Token[];
  private pos = 0;

  constructor(src: string) {
    this.tokens = new Lexer(src).tokenize();
  }

  private peek(offset = 0): Token {
    return this.tokens[this.pos + offset] ?? this.tokens[this.tokens.length - 1];
  }
  private advance(): Token { return this.tokens[this.pos++]; }
  private check(type: TokenType, value?: string): boolean {
    const t = this.peek();
    return t.type === type && (value === undefined || t.value === value);
  }
  private match(type: TokenType, value?: string): Token | null {
    if (this.check(type, value)) return this.advance();
    return null;
  }
  private expect(type: TokenType, value?: string): Token {
    const t = this.peek();
    if (!this.check(type, value)) {
      throw new Error(`Expected ${TokenType[type]}${value ? ` '${value}'` : ''} at line ${t.line}, got ${TokenType[t.type]} '${t.value}'`);
    }
    return this.advance();
  }

  parse(): Block {
    const body = this.parseBlock();
    this.expect(TokenType.EOF);
    return body;
  }

  private parseBlock(): Block {
    const body: Statement[] = [];
    while (!this.atBlockEnd()) {
      const stmt = this.parseStatement();
      if (stmt) body.push(stmt);
    }
    return { kind: 'Block', body };
  }

  private atBlockEnd(): boolean {
    const t = this.peek();
    if (t.type === TokenType.EOF) return true;
    if (t.type === TokenType.Keyword && ['end', 'else', 'elseif', 'until'].includes(t.value)) return true;
    return false;
  }

  private parseStatement(): Statement | null {
    const t = this.peek();

    if (t.type === TokenType.Semi) { this.advance(); return null; }

    if (t.type === TokenType.Keyword) {
      switch (t.value) {
        case 'local': return this.parseLocal();
        case 'function': return this.parseFuncDecl();
        case 'if': return this.parseIf();
        case 'while': return this.parseWhile();
        case 'repeat': return this.parseRepeat();
        case 'for': return this.parseFor();
        case 'return': return this.parseReturn();
        case 'break': this.advance(); return { kind: 'Break' };
        case 'do': {
          this.advance();
          const body = this.parseBlock();
          this.expect(TokenType.Keyword, 'end');
          return { kind: 'Do', body };
        }
      }
    }

    const expr = this.parseSuffixed();
    if (this.check(TokenType.Assign) || this.check(TokenType.Comma)) {
      const targets = [expr];
      while (this.match(TokenType.Comma)) targets.push(this.parseSuffixed());
      this.expect(TokenType.Assign);
      const values = this.parseExprList();
      return { kind: 'Assign', targets, values };
    }
    return { kind: 'CallStmt', expr };
  }

  private parseLocal(): Statement {
    this.expect(TokenType.Keyword, 'local');
    if (this.match(TokenType.Keyword, 'function')) {
      const name = this.expect(TokenType.Identifier).value;
      const { params, isVararg } = this.parseFuncParams();
      const body = this.parseBlock();
      this.expect(TokenType.Keyword, 'end');
      return { kind: 'LocalFunc', name, params, isVararg, body };
    }
    const names = [this.expect(TokenType.Identifier).value];
    while (this.match(TokenType.Comma)) names.push(this.expect(TokenType.Identifier).value);
    let values: Expression[] = [];
    if (this.match(TokenType.Assign)) values = this.parseExprList();
    return { kind: 'LocalAssign', names, values };
  }

  private parseFuncDecl(): Statement {
    this.expect(TokenType.Keyword, 'function');
    let name = this.expect(TokenType.Identifier).value;
    let isMethod = false;
    while (this.match(TokenType.Dot)) {
      name += '.' + this.expect(TokenType.Identifier).value;
    }
    if (this.match(TokenType.Colon)) {
      name += ':' + this.expect(TokenType.Identifier).value;
      isMethod = true;
    }
    const { params, isVararg } = this.parseFuncParams();
    const body = this.parseBlock();
    this.expect(TokenType.Keyword, 'end');
    return { kind: 'FuncDecl', name, isMethod, params, isVararg, body };
  }

  private parseFuncParams(): { params: string[]; isVararg: boolean } {
    this.expect(TokenType.LParen);
    const params: string[] = [];
    let isVararg = false;
    if (!this.check(TokenType.RParen)) {
      do {
        if (this.match(TokenType.Ellipsis)) { isVararg = true; break; }
        params.push(this.expect(TokenType.Identifier).value);
      } while (this.match(TokenType.Comma));
    }
    this.expect(TokenType.RParen);
    return { params, isVararg };
  }

  private parseIf(): Statement {
    this.expect(TokenType.Keyword, 'if');
    const clauses = [];
    const cond = this.parseExpr();
    this.expect(TokenType.Keyword, 'then');
    const body = this.parseBlock();
    clauses.push({ cond, body });
    while (this.match(TokenType.Keyword, 'elseif')) {
      const c = this.parseExpr();
      this.expect(TokenType.Keyword, 'then');
      const b = this.parseBlock();
      clauses.push({ cond: c, body: b });
    }
    let elseBody: Block | undefined;
    if (this.match(TokenType.Keyword, 'else')) elseBody = this.parseBlock();
    this.expect(TokenType.Keyword, 'end');
    return { kind: 'If', clauses, elseBody };
  }

  private parseWhile(): Statement {
    this.expect(TokenType.Keyword, 'while');
    const cond = this.parseExpr();
    this.expect(TokenType.Keyword, 'do');
    const body = this.parseBlock();
    this.expect(TokenType.Keyword, 'end');
    return { kind: 'While', cond, body };
  }

  private parseRepeat(): Statement {
    this.expect(TokenType.Keyword, 'repeat');
    const body = this.parseBlock();
    this.expect(TokenType.Keyword, 'until');
    const cond = this.parseExpr();
    return { kind: 'Repeat', body, cond };
  }

  private parseFor(): Statement {
    this.expect(TokenType.Keyword, 'for');
    const first = this.expect(TokenType.Identifier).value;
    if (this.match(TokenType.Assign)) {
      const start = this.parseExpr();
      this.expect(TokenType.Comma);
      const end = this.parseExpr();
      let step: Expression | undefined;
      if (this.match(TokenType.Comma)) step = this.parseExpr();
      this.expect(TokenType.Keyword, 'do');
      const body = this.parseBlock();
      this.expect(TokenType.Keyword, 'end');
      return { kind: 'ForNum', varName: first, start, end, step, body };
    }
    const names = [first];
    while (this.match(TokenType.Comma)) names.push(this.expect(TokenType.Identifier).value);
    this.expect(TokenType.Keyword, 'in');
    const exprs = this.parseExprList();
    this.expect(TokenType.Keyword, 'do');
    const body = this.parseBlock();
    this.expect(TokenType.Keyword, 'end');
    return { kind: 'ForIn', names, exprs, body };
  }

  private parseReturn(): Statement {
    this.expect(TokenType.Keyword, 'return');
    const values: Expression[] = [];
    if (!this.atBlockEnd() && !this.check(TokenType.Semi)) {
      values.push(...this.parseExprList());
    }
    this.match(TokenType.Semi);
    return { kind: 'Return', values };
  }

  private parseExprList(): Expression[] {
    const list = [this.parseExpr()];
    while (this.match(TokenType.Comma)) list.push(this.parseExpr());
    return list;
  }

  private parseExpr(): Expression {
    return this.parseOr();
  }

  private parseOr(): Expression {
    let left = this.parseAnd();
    while (this.match(TokenType.Keyword, 'or')) {
      const right = this.parseAnd();
      left = { kind: 'BinOp', op: 'or', left, right };
    }
    return left;
  }

  private parseAnd(): Expression {
    let left = this.parseCompare();
    while (this.match(TokenType.Keyword, 'and')) {
      const right = this.parseCompare();
      left = { kind: 'BinOp', op: 'and', left, right };
    }
    return left;
  }

  private parseCompare(): Expression {
    let left = this.parseConcat();
    while (true) {
      const ops: Record<number, string> = {
        [TokenType.Eq]: '==', [TokenType.Ne]: '~=', [TokenType.Le]: '<=',
        [TokenType.Ge]: '>=', [TokenType.Lt]: '<', [TokenType.Gt]: '>',
      };
      const t = this.peek();
      if (ops[t.type] !== undefined) {
        this.advance();
        left = { kind: 'BinOp', op: ops[t.type], left, right: this.parseConcat() };
      } else break;
    }
    return left;
  }

  private parseConcat(): Expression {
    let left = this.parseAdd();
    if (this.match(TokenType.Concat)) {
      const right = this.parseConcat();
      return { kind: 'BinOp', op: '..', left, right };
    }
    return left;
  }

  private parseAdd(): Expression {
    let left = this.parseMul();
    while (true) {
      if (this.match(TokenType.Plus)) {
        left = { kind: 'BinOp', op: '+', left, right: this.parseMul() };
      } else if (this.match(TokenType.Minus)) {
        left = { kind: 'BinOp', op: '-', left, right: this.parseMul() };
      } else break;
    }
    return left;
  }

  private parseMul(): Expression {
    let left = this.parseUnary();
    while (true) {
      if (this.match(TokenType.Star)) {
        left = { kind: 'BinOp', op: '*', left, right: this.parseUnary() };
      } else if (this.match(TokenType.Slash)) {
        left = { kind: 'BinOp', op: '/', left, right: this.parseUnary() };
      } else if (this.match(TokenType.Percent)) {
        left = { kind: 'BinOp', op: '%', left, right: this.parseUnary() };
      } else break;
    }
    return left;
  }

  private parseUnary(): Expression {
    const t = this.peek();
    if (t.type === TokenType.Minus) {
      this.advance();
      return { kind: 'UnOp', op: '-', operand: this.parseUnary() };
    }
    if (t.type === TokenType.Hash) {
      this.advance();
      return { kind: 'UnOp', op: '#', operand: this.parseUnary() };
    }
    if (t.type === TokenType.Keyword && t.value === 'not') {
      this.advance();
      return { kind: 'UnOp', op: 'not', operand: this.parseUnary() };
    }
    return this.parsePow();
  }

  private parsePow(): Expression {
    const base = this.parseSuffixed();
    if (this.match(TokenType.Caret)) {
      const exp = this.parseUnary();
      return { kind: 'BinOp', op: '^', left: base, right: exp };
    }
    return base;
  }

  private parseSuffixed(): Expression {
    let expr = this.parsePrimary();
    while (true) {
      if (this.match(TokenType.Dot)) {
        const name = this.expect(TokenType.Identifier).value;
        expr = { kind: 'Field', obj: expr, name };
      } else if (this.match(TokenType.LBracket)) {
        const key = this.parseExpr();
        this.expect(TokenType.RBracket);
        expr = { kind: 'Index', obj: expr, key };
      } else if (this.match(TokenType.Colon)) {
        const name = this.expect(TokenType.Identifier).value;
        const args = this.parseCallArgs();
        expr = { kind: 'MethodCall', obj: expr, name, args };
      } else if (this.check(TokenType.LParen) || this.check(TokenType.LBrace) ||
                 this.check(TokenType.String)) {
        const args = this.parseCallArgs();
        expr = { kind: 'Call', func: expr, args };
      } else break;
    }
    return expr;
  }

  private parseCallArgs(): Expression[] {
    if (this.check(TokenType.LParen)) {
      this.advance();
      const args: Expression[] = [];
      if (!this.check(TokenType.RParen)) {
        args.push(...this.parseExprList());
      }
      this.expect(TokenType.RParen);
      return args;
    }
    if (this.check(TokenType.LBrace)) return [this.parseTable()];
    if (this.check(TokenType.String)) {
      const t = this.advance();
      return [{ kind: 'String', value: t.value, quote: '"', raw: t.raw }];
    }
    throw new Error(`Expected function arguments at line ${this.peek().line}`);
  }

  private parsePrimary(): Expression {
    const t = this.peek();
    switch (t.type) {
      case TokenType.Keyword:
        switch (t.value) {
          case 'nil': this.advance(); return { kind: 'Nil' };
          case 'true': this.advance(); return { kind: 'True' };
          case 'false': this.advance(); return { kind: 'False' };
          case 'function': {
            this.advance();
            const { params, isVararg } = this.parseFuncParams();
            const body = this.parseBlock();
            this.expect(TokenType.Keyword, 'end');
            return { kind: 'Func', params, isVararg, body };
          }
        }
        break;
      case TokenType.Number:
        this.advance();
        return { kind: 'Number', value: t.value };
      case TokenType.String:
        this.advance();
        return { kind: 'String', value: t.value, quote: '"', raw: t.raw };
      case TokenType.Identifier:
        this.advance();
        return { kind: 'Ident', name: t.value };
      case TokenType.Ellipsis:
        this.advance();
        return { kind: 'Vararg' };
      case TokenType.LBrace:
        return this.parseTable();
      case TokenType.LParen: {
        this.advance();
        const e = this.parseExpr();
        this.expect(TokenType.RParen);
        return { kind: 'Paren', expr: e };
      }
    }
    throw new Error(`Unexpected token ${TokenType[t.type]} '${t.value}' at line ${t.line}`);
  }

  private parseTable(): Expression {
    this.expect(TokenType.LBrace);
    const fields: TableField[] = [];
    while (!this.check(TokenType.RBrace)) {
      if (this.match(TokenType.LBracket)) {
        const key = this.parseExpr();
        this.expect(TokenType.RBracket);
        this.expect(TokenType.Assign);
        fields.push({ kind: 'keyed', key, value: this.parseExpr() });
      } else if (this.check(TokenType.Identifier) && this.peek(1).type === TokenType.Assign) {
        const name = this.advance().value;
        this.advance();
        fields.push({ kind: 'named', name, value: this.parseExpr() });
      } else {
        fields.push({ kind: 'array', value: this.parseExpr() });
      }
      if (!this.match(TokenType.Comma) && !this.match(TokenType.Semi)) break;
    }
    this.expect(TokenType.RBrace);
    return { kind: 'Table', fields };
  }
}
