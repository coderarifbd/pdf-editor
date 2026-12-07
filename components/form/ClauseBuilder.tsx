"use client";

import {
  DndContext,
  PointerSensor,
  closestCenter,
  useSensor,
  useSensors,
  type DragEndEvent,
} from "@dnd-kit/core";
import {
  SortableContext,
  useSortable,
  verticalListSortingStrategy,
} from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import {
  addChild,
  indentClause,
  newClause,
  numberLabel,
  outdentClause,
  removeClause,
  reorderClauses,
  updateClause,
} from "@/lib/clauses";
import type { Clause } from "@/lib/schema";
import { FormSection } from "./FormSection";

const note =
  "Ordered Clauses — The operative rulings of the order. These use hierarchical numbering: 1. → a. → i. Reference structure: 1. The R&R is ACCEPTED and ADOPTED. 2. The Motion is GRANTED as follows: a. Permanent Injunctive Relief. b. Additional Equitable Relief. c. Statutory Damages. 3. This case shall remain CLOSED. Bold action words: ACCEPTED, ADOPTED, GRANTED, DENIED, CLOSED, TERMINATED.";

export function ClauseBuilder({
  clauses,
  onChange,
}: {
  clauses: Clause[];
  onChange: (next: Clause[]) => void;
}) {
  return (
    <FormSection title="PART 05-C — Ordered Clauses" note={note}>
      <p className="text-xs text-zinc-500">
        Numbers update when you drag, indent, or delete. GRANTED, DENIED, CLOSED, TERMINATED, ACCEPTED, ADOPTED, and
        ORDERED are bold in the PDF.
      </p>
      <ClauseList clauses={clauses} depth={0} onChange={onChange} />
      <Button type="button" variant="outline" size="sm" className="w-fit" onClick={() => onChange([...clauses, newClause("1")])}>
        Add clause
      </Button>
    </FormSection>
  );
}

function ClauseList({
  clauses,
  depth,
  onChange,
}: {
  clauses: Clause[];
  depth: number;
  onChange: (next: Clause[]) => void;
}) {
  const sensors = useSensors(useSensor(PointerSensor, { activationConstraint: { distance: 6 } }));
  const ids = clauses.map((clause) => clause.id ?? "");

  function onDragEnd(event: DragEndEvent) {
    if (!event.over || event.active.id === event.over.id) return;
    onChange(reorderClauses(clauses, String(event.active.id), String(event.over.id)));
  }

  return (
    <DndContext sensors={sensors} collisionDetection={closestCenter} onDragEnd={onDragEnd}>
      <SortableContext items={ids} strategy={verticalListSortingStrategy}>
        <div className="flex flex-col gap-2">
          {clauses.map((clause, index) => (
            <ClauseCard
              key={clause.id}
              clause={clause}
              label={numberLabel(index, depth)}
              depth={depth}
              onPatch={(patch) => onChange(updateClause(clauses, clause.id ?? "", patch))}
              onRemove={() => onChange(removeClause(clauses, clause.id ?? ""))}
              onIndent={() => onChange(indentClause(clauses, clause.id ?? ""))}
              onOutdent={() => onChange(outdentClause(clauses, clause.id ?? ""))}
              onAddChild={() => onChange(addChild(clauses, clause.id ?? ""))}
              onChildren={(children) => onChange(updateClause(clauses, clause.id ?? "", { children }))}
            />
          ))}
        </div>
      </SortableContext>
    </DndContext>
  );
}

function ClauseCard({
  clause,
  label,
  depth,
  onPatch,
  onRemove,
  onIndent,
  onOutdent,
  onAddChild,
  onChildren,
}: {
  clause: Clause;
  label: string;
  depth: number;
  onPatch: (patch: Partial<Clause>) => void;
  onRemove: () => void;
  onIndent: () => void;
  onOutdent: () => void;
  onAddChild: () => void;
  onChildren: (children: Clause[]) => void;
}) {
  const { attributes, listeners, setNodeRef, transform, transition } = useSortable({
    id: clause.id ?? label,
  });

  return (
    <div
      ref={setNodeRef}
      style={{ transform: CSS.Transform.toString(transform), transition }}
      className="rounded-md border bg-white p-2"
    >
      <div className="mb-2 flex flex-wrap items-center gap-1">
        <button
          type="button"
          className="cursor-grab rounded border px-1.5 py-0.5 text-xs text-zinc-500"
          {...attributes}
          {...listeners}
        >
          Drag
        </button>
        <span className="w-10 font-mono text-xs text-zinc-700">{label}</span>
        <Button type="button" variant="ghost" size="xs" onClick={onOutdent} disabled={depth === 0}>
          Outdent
        </Button>
        <Button type="button" variant="ghost" size="xs" onClick={onIndent}>
          Indent
        </Button>
        <Button type="button" variant="ghost" size="xs" onClick={onAddChild}>
          Add subclause
        </Button>
        <Button type="button" variant="ghost" size="xs" onClick={onRemove}>
          Remove
        </Button>
      </div>
      <div className="mb-2 grid grid-cols-[1fr_auto] gap-2">
        <Input
          value={clause.subHeading ?? ""}
          placeholder="Optional underlined subheading"
          onChange={(event) =>
            onPatch({
              subHeading: event.target.value || undefined,
              isUnderlined: event.target.value.length > 0,
            })
          }
        />
        <label className="flex items-center gap-1 text-xs text-zinc-600">
          <input
            type="checkbox"
            checked={Boolean(clause.spread)}
            onChange={(event) => onPatch({ spread: event.target.checked })}
          />
          Double space
        </label>
      </div>
      <Textarea value={clause.content} onChange={(event) => onPatch({ content: event.target.value })} />
      {clause.children?.length ? (
        <div className="mt-2 border-l pl-2">
          <ClauseList clauses={clause.children} depth={depth + 1} onChange={onChildren} />
        </div>
      ) : null}
    </div>
  );
}
