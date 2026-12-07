import type { Clause } from "./schema";

const LEVELS = ["1", "a", "i", "A"] as const;

export function childLevel(level: Clause["level"]): Clause["level"] {
  const index = LEVELS.indexOf(level);
  return LEVELS[Math.min(index + 1, LEVELS.length - 1)];
}

export function newClause(level: Clause["level"]): Clause {
  return {
    id: crypto.randomUUID(),
    level,
    content: "",
    isUnderlined: false,
  };
}

export function ensureIds(clauses: Clause[]): Clause[] {
  return clauses.map((clause) => ({
    ...clause,
    id: clause.id || crypto.randomUUID(),
    children: clause.children ? ensureIds(clause.children) : clause.children,
  }));
}

export function updateClause(clauses: Clause[], id: string, patch: Partial<Clause>): Clause[] {
  return clauses.map((clause) => {
    if (clause.id === id) return { ...clause, ...patch, id: clause.id };
    if (!clause.children?.length) return clause;
    return { ...clause, children: updateClause(clause.children, id, patch) };
  });
}

export function removeClause(clauses: Clause[], id: string): Clause[] {
  return clauses
    .filter((clause) => clause.id !== id)
    .map((clause) =>
      clause.children ? { ...clause, children: removeClause(clause.children, id) } : clause,
    );
}

export function addChild(clauses: Clause[], id: string): Clause[] {
  return clauses.map((clause) => {
    if (clause.id === id) {
      return {
        ...clause,
        children: [...(clause.children ?? []), newClause(childLevel(clause.level))],
      };
    }
    if (!clause.children?.length) return clause;
    return { ...clause, children: addChild(clause.children, id) };
  });
}

export function indentClause(clauses: Clause[], id: string): Clause[] {
  const index = clauses.findIndex((clause) => clause.id === id);
  if (index > 0) {
    const previous = clauses[index - 1];
    const item = { ...clauses[index], level: childLevel(previous.level) };
    const next = clauses.slice();
    next.splice(index, 1);
    next[index - 1] = { ...previous, children: [...(previous.children ?? []), item] };
    return next;
  }
  return clauses.map((clause) =>
    clause.children?.length ? { ...clause, children: indentClause(clause.children, id) } : clause,
  );
}

export function outdentClause(clauses: Clause[], id: string): Clause[] {
  if (clauses.some((clause) => clause.id === id)) return clauses;
  const result = promote(clauses, id);
  return result.list;
}

function promote(list: Clause[], id: string): { list: Clause[]; promoted?: Clause } {
  const index = list.findIndex((clause) => clause.id === id);
  if (index >= 0) {
    return { list: list.filter((clause) => clause.id !== id), promoted: list[index] };
  }
  for (let index = 0; index < list.length; index += 1) {
    const children = list[index].children ?? [];
    if (!children.length) continue;
    const result = promote(children, id);
    if (result.promoted) {
      const item = { ...result.promoted, level: list[index].level };
      const updated = {
        ...list[index],
        children: result.list.length ? result.list : undefined,
      };
      const copy = list.slice();
      copy[index] = updated;
      copy.splice(index + 1, 0, item);
      return { list: copy };
    }
    if (result.list !== children) {
      const copy = list.slice();
      copy[index] = { ...list[index], children: result.list.length ? result.list : undefined };
      return { list: copy };
    }
  }
  return { list };
}

export function reorderClauses(clauses: Clause[], activeId: string, overId: string): Clause[] {
  const reordered = reorderLevel(clauses, activeId, overId);
  return reordered ?? clauses;
}

function reorderLevel(list: Clause[], activeId: string, overId: string): Clause[] | null {
  const from = list.findIndex((clause) => clause.id === activeId);
  const to = list.findIndex((clause) => clause.id === overId);
  if (from >= 0 && to >= 0) {
    const copy = list.slice();
    const [item] = copy.splice(from, 1);
    copy.splice(to, 0, item);
    return copy;
  }
  if (from >= 0 || to >= 0) return null;
  for (let index = 0; index < list.length; index += 1) {
    const children = list[index].children;
    if (!children?.length) continue;
    const next = reorderLevel(children, activeId, overId);
    if (!next) continue;
    const copy = list.slice();
    copy[index] = { ...list[index], children: next };
    return copy;
  }
  return null;
}

export function numberLabel(index: number, depth: number): string {
  const number = index + 1;
  if (depth <= 0) return `${number}.`;
  if (depth === 1) return `${toAlpha(number)}.`;
  if (depth === 2) return `${toRoman(number)}.`;
  return `(${toAlpha(number).toUpperCase()})`;
}

function toAlpha(number: number): string {
  return String.fromCharCode(96 + ((number - 1) % 26) + 1);
}

function toRoman(number: number): string {
  const pairs: Array<[number, string]> = [
    [10, "x"],
    [9, "ix"],
    [5, "v"],
    [4, "iv"],
    [1, "i"],
  ];
  let rest = number;
  let result = "";
  for (const [value, glyph] of pairs) {
    while (rest >= value) {
      result += glyph;
      rest -= value;
    }
  }
  return result;
}
