import { useCallback, useEffect, useMemo, useState } from 'react';
import type React from 'react';

const STORAGE_PREFIX = 'financeai_card_order_v1_';

function readStoredOrder(storageKey: string): string[] {
  try {
    const raw = localStorage.getItem(storageKey);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.filter((x): x is string => typeof x === 'string') : [];
  } catch {
    return [];
  }
}

function writeStoredOrder(storageKey: string, order: string[]) {
  try {
    if (order.length === 0) {
      localStorage.removeItem(storageKey);
    } else {
      localStorage.setItem(storageKey, JSON.stringify(order));
    }
  } catch {
    // Ignore storage quota errors
  }
}

function isInteractiveElement(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  return Boolean(target.closest('button, input, select, textarea, a, [data-no-drag="true"]'));
}

export interface DragProps {
  draggable: boolean;
  onDragStart: (e: React.DragEvent) => void;
  onDragOver: (e: React.DragEvent) => void;
  onDragLeave: (e: React.DragEvent) => void;
  onDrop: (e: React.DragEvent) => void;
  onDragEnd: () => void;
  'data-dragging'?: string;
  'data-drag-over'?: string;
}

/**
 * Reusable drag-and-drop ordering hook for cards/boxes.
 * Persists custom order per user & section in localStorage.
 */
export function useCardOrder<T>(
  sectionKey: string,
  items: T[],
  getId: (item: T) => string,
  userId?: string | null
) {
  const storageKey = `${STORAGE_PREFIX}${userId || 'guest'}_${sectionKey}`;
  const [savedOrder, setSavedOrder] = useState<string[]>(() => readStoredOrder(storageKey));
  const [draggedId, setDraggedId] = useState<string | null>(null);
  const [dragOverId, setDragOverId] = useState<string | null>(null);

  // Reload order when user or section changes
  useEffect(() => {
    setSavedOrder(readStoredOrder(storageKey));
  }, [storageKey]);

  const orderedItems = useMemo(() => {
    if (savedOrder.length === 0 || items.length <= 1) return items;
    const byId = new Map<string, T>();
    items.forEach((item) => byId.set(getId(item), item));

    const result: T[] = [];
    const seen = new Set<string>();

    for (const id of savedOrder) {
      const found = byId.get(id);
      if (found && !seen.has(id)) {
        result.push(found);
        seen.add(id);
      }
    }
    for (const item of items) {
      const id = getId(item);
      if (!seen.has(id)) {
        result.push(item);
        seen.add(id);
      }
    }
    return result;
  }, [items, savedOrder, getId]);

  const isCustomOrder = useMemo(() => {
    if (savedOrder.length === 0 || items.length <= 1) return false;
    const defaultIds = items.map(getId);
    const currentIds = orderedItems.map(getId);
    return defaultIds.some((id, idx) => currentIds[idx] !== id);
  }, [items, orderedItems, savedOrder, getId]);

  const reorder = useCallback(
    (fromId: string, toId: string) => {
      if (!fromId || !toId || fromId === toId) return;
      const currentIds = orderedItems.map(getId);
      const fromIdx = currentIds.indexOf(fromId);
      const toIdx = currentIds.indexOf(toId);
      if (fromIdx === -1 || toIdx === -1) return;

      const nextIds = [...currentIds];
      const [moved] = nextIds.splice(fromIdx, 1);
      nextIds.splice(toIdx, 0, moved);

      setSavedOrder(nextIds);
      writeStoredOrder(storageKey, nextIds);
    },
    [orderedItems, getId, storageKey]
  );

  const resetOrder = useCallback(() => {
    setSavedOrder([]);
    writeStoredOrder(storageKey, []);
  }, [storageKey]);

  const getDragProps = useCallback(
    (id: string): DragProps => ({
      draggable: items.length > 1,
      onDragStart: (e: React.DragEvent) => {
        if (isInteractiveElement(e.target)) {
          e.preventDefault();
          return;
        }
        setDraggedId(id);
        e.dataTransfer.effectAllowed = 'move';
        e.dataTransfer.setData('text/plain', id);
      },
      onDragOver: (e: React.DragEvent) => {
        if (!draggedId || draggedId === id) return;
        e.preventDefault();
        e.dataTransfer.dropEffect = 'move';
        if (dragOverId !== id) {
          setDragOverId(id);
        }
      },
      onDragLeave: (e: React.DragEvent) => {
        if (e.currentTarget.contains(e.relatedTarget as Node | null)) return;
        if (dragOverId === id) {
          setDragOverId(null);
        }
      },
      onDrop: (e: React.DragEvent) => {
        e.preventDefault();
        const sourceId = draggedId || e.dataTransfer.getData('text/plain');
        if (sourceId && sourceId !== id) {
          reorder(sourceId, id);
        }
        setDraggedId(null);
        setDragOverId(null);
      },
      onDragEnd: () => {
        setDraggedId(null);
        setDragOverId(null);
      },
      'data-dragging': draggedId === id ? 'true' : undefined,
      'data-drag-over': dragOverId === id ? 'true' : undefined,
    }),
    [items.length, draggedId, dragOverId, reorder]
  );

  const getDragClassName = useCallback(
    (id: string) => {
      const base = items.length > 1 ? 'transition-all duration-150' : '';
      if (draggedId === id) {
        return `${base} opacity-50 scale-[0.985]`;
      }
      if (dragOverId === id) {
        return `${base} ring-2 ring-[#7C4DFF] ring-offset-2 ring-offset-[#ECEEF2] dark:ring-offset-[#0B0E14]`;
      }
      return base;
    },
    [items.length, draggedId, dragOverId]
  );

  return {
    orderedItems,
    draggedId,
    dragOverId,
    isCustomOrder,
    resetOrder,
    getDragProps,
    getDragClassName,
  };
}
