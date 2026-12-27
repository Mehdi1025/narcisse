"use client";

import { useCallback, useEffect, useState } from "react";
import { Button, Card, Empty, Field, Icon } from "../ui";

type Todo = { id: string; title: string; done: boolean };

const STORAGE_KEY = "narcisse-admin-todos";

function loadTodos(): Todo[] {
  if (typeof window === "undefined") return [];
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw) return JSON.parse(raw) as Todo[];
  } catch {}
  return [];
}

export default function AdminTasks() {
  const [items, setItems] = useState<Todo[]>([]);
  const [title, setTitle] = useState("");

  useEffect(() => {
    setItems(loadTodos());
  }, []);

  const persist = useCallback((next: Todo[]) => {
    setItems(next);
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
    } catch {}
  }, []);

  const add = (e: React.FormEvent) => {
    e.preventDefault();
    const t = title.trim();
    if (!t) return;
    persist([{ id: `t-${Date.now()}`, title: t, done: false }, ...items]);
    setTitle("");
  };

  const toggle = (id: string) => {
    persist(items.map((x) => (x.id === id ? { ...x, done: !x.done } : x)));
  };

  const remove = (id: string) => {
    persist(items.filter((x) => x.id !== id));
  };

  const open = items.filter((x) => !x.done);
  const done = items.filter((x) => x.done);

  return (
    <div className="space-y-6">
      <Card eyebrow="Organisation" title="To-do administrateur">
        <p className="text-[13.5px] text-encre/60">Liste locale de rappels (non visible par les prestataires).</p>
        <form onSubmit={add} className="mt-4 flex flex-wrap gap-3">
          <div className="min-w-[220px] flex-1">
            <Field label="Nouvelle tâche">
              <input className="app-input" value={title} onChange={(e) => setTitle(e.target.value)} placeholder="Ex. commander les cartouches…" />
            </Field>
          </div>
          <div className="flex items-end">
            <Button type="submit">
              <Icon name="plus" size={16} /> Ajouter
            </Button>
          </div>
        </form>
      </Card>

      <div className="grid gap-6 lg:grid-cols-2">
        <Card title={`À faire (${open.length})`}>
          {open.length === 0 ? (
            <Empty>Rien à faire</Empty>
          ) : (
            <ul className="space-y-2">
              {open.map((t) => (
                <li key={t.id} className="flex items-center gap-3 rounded-xl bg-encre/[0.03] px-3 py-2 text-[13px]">
                  <button type="button" onClick={() => toggle(t.id)} className="h-5 w-5 rounded border border-encre/20" aria-label="Terminer" />
                  <span className="flex-1">{t.title}</span>
                  <button type="button" onClick={() => remove(t.id)} className="text-encre/40 hover:text-bordeaux">
                    Retirer
                  </button>
                </li>
              ))}
            </ul>
          )}
        </Card>
        <Card title={`Terminées (${done.length})`}>
          {done.length === 0 ? (
            <Empty>—</Empty>
          ) : (
            <ul className="space-y-2 text-[13px] text-encre/55">
              {done.map((t) => (
                <li key={t.id} className="flex items-center gap-3 line-through">
                  <button type="button" onClick={() => toggle(t.id)} className="h-5 w-5 rounded border border-sauge bg-sauge/20" aria-label="Rouvrir" />
                  <span className="flex-1">{t.title}</span>
                  <button type="button" onClick={() => remove(t.id)} className="text-encre/40 hover:text-bordeaux">
                    Retirer
                  </button>
                </li>
              ))}
            </ul>
          )}
        </Card>
      </div>
    </div>
  );
}
