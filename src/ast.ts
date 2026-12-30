export type Node = Block | Statement | Expression;

export interface Block {
  kind: 'Block';
  body: Statement[];
}

export type Statement =
  | { kind: 'LocalAssign'; names: string[]; values: Expression[] }
  | { kind: 'Assign'; targets: Expression[]; values: Expression[] }
  | { kind: 'CallStmt'; expr: Expression }
  | { kind: 'If'; clauses: { cond: Expression; body: Block }[]; elseBody?: Block }
  | { kind: 'While'; cond: Expression; body: Block }
  | { kind: 'Repeat'; body: Block; cond: Expression }
  | { kind: 'ForNum'; varName: string; start: Expression; end: Expression; step?: Expression; body: Block }
  | { kind: 'ForIn'; names: string[]; exprs: Expression[]; body: Block }
  | { kind: 'FuncDecl'; name: string; isMethod: boolean; params: string[]; isVararg: boolean; body: Block }
  | { kind: 'LocalFunc'; name: string; params: string[]; isVararg: boolean; body: Block }
  | { kind: 'Return'; values: Expression[] }
  | { kind: 'Break' }
  | { kind: 'Do'; body: Block };

export type Expression =
  | { kind: 'Nil' }
  | { kind: 'True' }
  | { kind: 'False' }
  | { kind: 'Number'; value: string }
  | { kind: 'String'; value: string; quote: string; raw?: boolean; encrypted?: { isLZW: boolean; value: string } }
  | { kind: 'Vararg' }
  | { kind: 'Ident'; name: string }
  | { kind: 'Index'; obj: Expression; key: Expression }
  | { kind: 'Field'; obj: Expression; name: string }
  | { kind: 'Call'; func: Expression; args: Expression[] }
  | { kind: 'MethodCall'; obj: Expression; name: string; args: Expression[] }
  | { kind: 'Func'; params: string[]; isVararg: boolean; body: Block }
  | { kind: 'Table'; fields: TableField[] }
  | { kind: 'BinOp'; op: string; left: Expression; right: Expression }
  | { kind: 'UnOp'; op: string; operand: Expression }
  | { kind: 'Paren'; expr: Expression };

export interface TableField {
  kind: 'array' | 'named' | 'keyed';
  key?: Expression;
  name?: string;
  value: Expression;
}
