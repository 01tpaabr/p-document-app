export type Proc = 'Check' | 'Target' | 'probAtLeastOneTarget' | 'Pairs' | 'PairsDifferent' | 'probAtLeastOnePair';

export interface Line {
  key: string;
  indent: number;
  text: string;
}

export interface Procedure {
  head: string;
  lines: Line[];
}

const L = (key: string, indent: number, text: string): Line => ({ key, indent, text });
const r = String.raw;

const dataCase = (key: string, name: string, sign: string, pairs: string): Line[] => [
  L(key, 0, r`if $\varphi$ is a data ${name} $\langle\alpha ${sign}_{e} \beta\rangle_{q}$ then`),
  L(`${key}.pairs`, 1, r`pairs $\leftarrow$ ${pairs}($\alpha$, $\beta$, $e$, $x$)`),
  L(`${key}.init`, 1, r`pairTrees $\leftarrow$ $\varnothing$`),
  L(`${key}.for`, 1, r`for each $(y, z) \in$ pairs do`),
  L(`${key}.tree`, 2, r`tree $\leftarrow$ PairTree($y$, $z$)`),
  L(`${key}.if`, 2, r`if $(y, z)$ is not separated by a mux node then`),
  L(`${key}.add`, 3, r`pairTrees $\leftarrow$ pairTrees $\cup$ $\{$tree$\}$`),
  L(`${key}.r`, 1, r`return (probAtLeastOnePair(pairTrees) $\ge q$)`),
];

const pairs = (name: string, sign: string): Procedure => ({
  head: r`${name}($\alpha$, $\beta$, $e$, $x$) $\to$ a set of pairs of ordinary nodes`,
  lines: [
    L('init', 0, r`result $\leftarrow$ $\varnothing$`),
    L('for.y', 0, r`for each $y \in$ Target($\alpha$, $x$) do`),
    L('for.z', 1, r`for each $z \in$ Target($\beta$, $x$) do`),
    L('if', 2, r`if $\mathit{data}(e, y) ${sign} \mathit{data}(e, z)$ then`),
    L('add', 3, r`result $\leftarrow$ result $\cup$ $\{(y, z)\}$`),
    L('r', 0, 'return result'),
  ],
});

export const PSEUDOCODE: Record<Proc, Procedure> = {
  Check: {
    head: r`Check($x$, $\varphi$) $\to$ true or false`,
    lines: [
      L('atom', 0, r`if $\varphi$ is an atom $p$ then`),
      L('atom.r', 1, r`return ($p \in V(x)$)`),
      L('not', 0, r`if $\varphi$ is a negation $\lnot\psi$ then`),
      L('not.r', 1, r`return not Check($x$, $\psi$)`),
      L('and', 0, r`if $\varphi$ is a conjunction $\psi \wedge \theta$ then`),
      L('and.r', 1, r`return Check($x$, $\psi$) and Check($x$, $\theta$)`),
      L('dia', 0, r`if $\varphi$ is a threshold $\langle\alpha\rangle_{q}$ then`),
      L('dia.none', 1, r`if Target($\alpha$, $x$) $= \varnothing$ then`),
      L('dia.none.r', 2, r`return ($0 \ge q$)`),
      L('dia.r', 1, r`return (probAtLeastOneTarget($\alpha$, $x$, $r$) $\ge q$)`),
      ...dataCase('eq', 'equality', '=', 'Pairs'),
      ...dataCase('neq', 'difference', r`\neq`, 'PairsDifferent'),
    ],
  },
  Target: {
    head: r`Target($\alpha$, $x$) $\to$ a set of ordinary nodes`,
    lines: [
      L('down', 0, r`if $\alpha$ is the step $\downarrow$ then`),
      L('down.r', 1, r`return OrdinaryChildren($x$)`),
      L('seq', 0, r`if $\alpha$ is a composition $\beta\gamma$ then`),
      L('seq.init', 1, r`result $\leftarrow$ $\varnothing$`),
      L('seq.for', 1, r`for each $y \in$ Target($\beta$, $x$) do`),
      L('seq.body', 2, r`result $\leftarrow$ result $\cup$ Target($\gamma$, $y$)`),
      L('seq.r', 1, 'return result'),
      L('union', 0, r`if $\alpha$ is a union $\beta \cup \gamma$ then`),
      L('union.r', 1, r`return Target($\beta$, $x$) $\cup$ Target($\gamma$, $x$)`),
      L('test', 0, r`if $\alpha$ is a test $[\psi]$ then`),
      L('test.if', 1, r`if Check($x$, $\psi$) then return $\{x\}$`),
      L('test.else', 1, r`else return $\varnothing$`),
    ],
  },
  probAtLeastOneTarget: {
    head: r`probAtLeastOneTarget($\alpha$, $x$, $v$) $\to$ a number between 0 and 1`,
    lines: [
      L('tgt', 0, r`if $v \in$ Target($\alpha$, $x$) then`),
      L('tgt.r', 1, r`return $1$`),
      L('mux', 0, r`if $v$ is a mux node then`),
      L('mux.init', 1, r`total $\leftarrow$ $0$`),
      L('mux.for', 1, r`for each $c \in$ Choices($\alpha$, $x$, $v$) do`),
      L('mux.body', 2, r`total $\leftarrow$ total $+$ $p_v(c)\ \cdot$ probAtLeastOneTarget($\alpha$, $x$, $c$)`),
      L('mux.r', 1, 'return total'),
      L('ind', 0, r`if $v$ is an ind node then`),
      L('ind.init', 1, r`none $\leftarrow$ $1$`),
      L('ind.for', 1, r`for each $c \in$ Choices($\alpha$, $x$, $v$) do`),
      L('ind.body', 2, r`none $\leftarrow$ none $\cdot\ (1 - p_v(c)\ \cdot$ probAtLeastOneTarget($\alpha$, $x$, $c$)$)$`),
      L('ind.r', 1, r`return $1 -$ none`),
      L('ord', 0, r`if $v$ is an ordinary node then`),
      L('ord.init', 1, r`none $\leftarrow$ $1$`),
      L('ord.for', 1, r`for each $c \in \mathrm{ch}(v)$ $\cap$ Reach($\alpha$, $x$) do`),
      L('ord.body', 2, r`none $\leftarrow$ none $\cdot\ (1 -$ probAtLeastOneTarget($\alpha$, $x$, $c$)$)$`),
      L('ord.r', 1, r`return $1 -$ none`),
    ],
  },
  Pairs: pairs('Pairs', '='),
  PairsDifferent: pairs('PairsDifferent', r`\neq`),
  probAtLeastOnePair: {
    head: r`probAtLeastOnePair(trees) $\to$ a number between 0 and 1`,
    lines: [
      L('empty', 0, r`if some tree in trees is $\varnothing$ then`),
      L('empty.r', 1, r`return $1$`),
      L('none', 0, r`if trees $= \varnothing$ then`),
      L('none.r', 1, r`return $0$`),
      L('pick', 0, r`$c \leftarrow$ a choice of some tree in trees`),
      L('pick.u', 0, r`$u \leftarrow$ the parent of $c$ in $\mathcal{E}$`),
      L('ind', 0, r`if $u$ is an ind node then`),
      L('ind.h', 1, r`happens $\leftarrow$ Settle(trees, $\{c\}$, $\varnothing$)`),
      L('ind.f', 1, r`fails $\leftarrow$ Settle(trees, $\varnothing$, $\{c\}$)`),
      L('ind.r', 1, r`return $p_u(c)\ \cdot$ probAtLeastOnePair(happens)`),
      L('ind.r2', 3, r`$+\ (1 - p_u(c))\ \cdot$ probAtLeastOnePair(fails)`),
      L('mux', 0, r`if $u$ is a mux node then`),
      L('mux.init', 1, r`total $\leftarrow$ $0$`),
      L('mux.rest', 1, r`rest $\leftarrow$ $1$`),
      L('mux.for', 1, r`for each $w \in \mathrm{ch}(u)$ do`),
      L('mux.case', 2, r`case $\leftarrow$ Settle(trees, $\{w\}$, $\mathrm{ch}(u) \setminus \{w\}$)`),
      L('mux.total', 2, r`total $\leftarrow$ total $+$ $p_u(w)\ \cdot$ probAtLeastOnePair(case)`),
      L('mux.sub', 2, r`rest $\leftarrow$ rest $-$ $p_u(w)$`),
      L('mux.last', 1, r`case $\leftarrow$ Settle(trees, $\varnothing$, $\mathrm{ch}(u)$)`),
      L('mux.r', 1, r`return total $+$ rest $\cdot$ probAtLeastOnePair(case)`),
    ],
  },
};
