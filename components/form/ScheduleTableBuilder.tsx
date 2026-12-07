"use client";

import { useState } from "react";
import {
  DndContext,
  PointerSensor,
  closestCenter,
  useSensor,
  useSensors,
  type DragEndEvent,
} from "@dnd-kit/core";
import { SortableContext, arrayMove, useSortable, verticalListSortingStrategy } from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import type { JudgmentDocument } from "@/lib/schema";
import { Field, FormSection } from "./FormSection";

type Schedule = NonNullable<JudgmentDocument["scheduleA"]>;

export function ScheduleTableBuilder({
  title,
  note,
  value,
  onChange,
}: {
  title: string;
  note: string;
  value: Schedule;
  onChange: (next: Schedule) => void;
}) {
  const [paste, setPaste] = useState("");
  const [rowIds, setRowIds] = useState<string[]>(() => value.rows.map(() => crypto.randomUUID()));
  const sensors = useSensors(useSensor(PointerSensor, { activationConstraint: { distance: 6 } }));
  const ids = rowIds.length === value.rows.length ? rowIds : value.rows.map((_, index) => rowIds[index] ?? `row-${index}`);

  function commit(rows: string[][], nextIds = ids) {
    setRowIds(nextIds);
    onChange({ ...value, rows });
  }

  function setColumnCount(count: number) {
    const columns = value.columns.slice(0, count);
    while (columns.length < count) columns.push(`Column ${columns.length + 1}`);
    const rows = value.rows.map((row) => {
      const next = row.slice(0, count);
      while (next.length < count) next.push("");
      return next;
    });
    onChange({ ...value, columns, rows, showHeader: count > 1 ? value.showHeader : false });
  }

  function applyPaste(text: string) {
    const width = value.columns.length;
    const rows = text
      .split(/\r?\n/)
      .map((line) => line.trim())
      .filter(Boolean)
      .map((line) => {
        const cells = (line.includes("\t") ? line.split("\t") : splitCsv(line)).map((cell) => cell.trim());
        while (cells.length < width) cells.push("");
        return cells.slice(0, width);
      });
    commit(rows, rows.map(() => crypto.randomUUID()));
    setPaste("");
  }

  function onDragEnd(event: DragEndEvent) {
    if (!event.over || event.active.id === event.over.id) return;
    const from = ids.indexOf(String(event.active.id));
    const to = ids.indexOf(String(event.over.id));
    if (from < 0 || to < 0) return;
    commit(arrayMove(value.rows, from, to), arrayMove(ids, from, to));
  }

  return (
    <FormSection title={title} note={note}>
      <label className="flex items-center gap-2 text-sm">
        <input
          type="checkbox"
          checked={value.enabled}
          onChange={(event) => onChange({ ...value, enabled: event.target.checked })}
        />
        Include this schedule
      </label>
      <div className="grid grid-cols-2 gap-3">
        <Field label="Title">
          <Input value={value.title} onChange={(event) => onChange({ ...value, title: event.target.value })} />
        </Field>
        <Field label="Columns">
          <select
            className="h-8 rounded-lg border px-2 text-sm"
            value={value.columns.length}
            onChange={(event) => setColumnCount(Number(event.target.value))}
          >
            {[1, 2, 3, 4, 5].map((count) => (
              <option key={count} value={count}>
                {count}
              </option>
            ))}
          </select>
        </Field>
      </div>
      <Field label="Subtitle">
        <Textarea value={value.subtitle} onChange={(event) => onChange({ ...value, subtitle: event.target.value })} />
      </Field>
      <div className="grid grid-cols-2 gap-2">
        {value.columns.map((column, index) => (
          <Field key={index} label={`Column ${index + 1} header`}>
            <Input
              value={column}
              onChange={(event) => {
                const columns = value.columns.slice();
                columns[index] = event.target.value;
                onChange({ ...value, columns });
              }}
            />
          </Field>
        ))}
      </div>
      <DndContext sensors={sensors} collisionDetection={closestCenter} onDragEnd={onDragEnd}>
        <SortableContext items={ids} strategy={verticalListSortingStrategy}>
          <div className="flex max-h-80 flex-col gap-1 overflow-auto">
            {value.rows.map((row, rowIndex) => (
              <SortableRow
                key={ids[rowIndex]}
                id={ids[rowIndex]}
                row={row}
                onCell={(cellIndex, text) => {
                  const rows = value.rows.map((item) => item.slice());
                  rows[rowIndex][cellIndex] = text;
                  onChange({ ...value, rows });
                }}
                onRemove={() => {
                  const nextIds = ids.filter((_, index) => index !== rowIndex);
                  commit(
                    value.rows.filter((_, index) => index !== rowIndex),
                    nextIds,
                  );
                }}
              />
            ))}
          </div>
        </SortableContext>
      </DndContext>
      <Button
        type="button"
        variant="outline"
        size="sm"
        className="w-fit"
        onClick={() => commit([...value.rows, value.columns.map(() => "")], [...ids, crypto.randomUUID()])}
      >
        Add row
      </Button>
      <Field label="Bulk paste (tab- or comma-separated)">
        <Textarea value={paste} onChange={(event) => setPaste(event.target.value)} placeholder={"1\tfakeschanelshop.com"} />
      </Field>
      <div className="flex flex-wrap gap-2">
        <Button type="button" variant="outline" size="sm" onClick={() => applyPaste(paste)} disabled={!paste.trim()}>
          Apply paste
        </Button>
        <label className="inline-flex cursor-pointer items-center rounded-lg border px-2.5 py-1 text-sm">
          Import CSV
          <input
            type="file"
            accept=".csv,text/csv"
            className="hidden"
            onChange={async (event) => {
              const file = event.target.files?.[0];
              if (!file) return;
              applyPaste(await file.text());
              event.target.value = "";
            }}
          />
        </label>
      </div>
      <p className="text-xs text-zinc-500">{value.rows.length} rows</p>
    </FormSection>
  );
}

function SortableRow({
  id,
  row,
  onCell,
  onRemove,
}: {
  id: string;
  row: string[];
  onCell: (index: number, value: string) => void;
  onRemove: () => void;
}) {
  const { attributes, listeners, setNodeRef, transform, transition } = useSortable({ id });
  return (
    <div
      ref={setNodeRef}
      style={{ transform: CSS.Transform.toString(transform), transition }}
      className="flex items-center gap-1"
    >
      <button type="button" className="cursor-grab px-1 text-xs text-zinc-400" {...attributes} {...listeners}>
        ↕
      </button>
      {row.map((cell, index) => (
        <Input key={index} value={cell} onChange={(event) => onCell(index, event.target.value)} />
      ))}
      <Button type="button" variant="ghost" size="xs" onClick={onRemove}>
        ×
      </Button>
    </div>
  );
}

function splitCsv(line: string): string[] {
  const cells: string[] = [];
  let current = "";
  let quoted = false;
  for (const character of line) {
    if (character === '"') {
      quoted = !quoted;
      continue;
    }
    if (character === "," && !quoted) {
      cells.push(current);
      current = "";
      continue;
    }
    current += character;
  }
  cells.push(current);
  return cells;
}
