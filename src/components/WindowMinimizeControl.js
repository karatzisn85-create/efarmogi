import React, { useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import styled from 'styled-components';
import { _confirmNo } from '../utils/confirmModal';
import { _savePdfDialogPause, _savePdfDialogResume } from '../utils/savePdfDialog';
import { _fileConflictPause, _fileConflictResume } from '../utils/fileConflictDialog';

const Slot = styled.span`
  visibility: hidden;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  height: 36px;
  padding: 0 0.85rem;
  border-radius: 10px;
  border: 1.5px solid transparent;
  font-size: 0.78rem;
  font-weight: 700;
  font-family: inherit;
  white-space: nowrap;
  pointer-events: none;
`;

const Btn = styled.button`
  position: fixed;
  z-index: 210000;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  height: 36px;
  padding: 0 0.85rem;
  border-radius: 10px;
  border: 1.5px solid #c7d2fe;
  background: #ffffff;
  color: #4338ca;
  font-size: 0.78rem;
  font-weight: 700;
  font-family: inherit;
  letter-spacing: 0.01em;
  cursor: pointer;
  box-shadow: 0 8px 22px rgba(15, 23, 42, 0.28);
  white-space: nowrap;

  &:hover {
    background: #eef2ff;
    border-color: #818cf8;
  }
`;

function dismissOpenConfirm() {
  if (document.querySelector('[data-testid="confirm-yes"]')) {
    _confirmNo();
  }
}

const CLEAR_GAP = 8;

function windowOf(el) {
  return el?.closest?.('[data-testid$="-window"]') || null;
}

function layoutBox(el) {
  if (!el) return null;
  const style = window.getComputedStyle(el);
  if (style.display === 'none') return null;
  const rect = el.getBoundingClientRect();
  if (rect.width < 8 || rect.height < 8) return null;
  return rect;
}

function shownBox(el) {
  if (!el) return null;
  const style = window.getComputedStyle(el);
  if (style.visibility === 'hidden') return null;
  return layoutBox(el);
}

function intersects(a, b) {
  return a.left < b.right && a.right > b.left && a.top < b.bottom && a.bottom > b.top;
}

/** Η θέση στο παράθυρο από κάτω σκεπάζεται από άλλο παράθυρο. */
function slotIsCovered(slot, ownTestId) {
  const rect = layoutBox(slot);
  if (!rect) return false;
  const owner = windowOf(slot);
  const stack = document.elementsFromPoint(rect.left + rect.width / 2, rect.top + rect.height / 2);
  for (const node of stack) {
    if (!(node instanceof Element) || node === slot) continue;
    if (node === document.body || node === document.documentElement) continue;
    if (node.getAttribute('data-testid') === ownTestId) continue;
    if (owner && (node === owner || owner.contains(node))) continue;
    const otherWindow = windowOf(node);
    if (otherWindow && otherWindow !== owner) return true;
    const testId = node.getAttribute('data-testid') || '';
    if (testId.endsWith('-window-minimize') && testId !== ownTestId) return true;
  }
  return false;
}

/**
 * Όταν το παράθυρο είναι από κάτω, η σύμπτυξη μένει ορατή αλλά φεύγει
 * αριστερά από το κλείσιμο και τη σύμπτυξη του παραθύρου που είναι μπροστά.
 */
function placeClearOfFrontWindow(rect, ownTestId) {
  const slots = Array.from(document.querySelectorAll('[data-minimize-slot]'));
  const covered = slots
    .filter((slot) => slotIsCovered(slot, slot.getAttribute('data-minimize-slot')))
    .sort((a, b) => String(a.getAttribute('data-minimize-slot')).localeCompare(
      String(b.getAttribute('data-minimize-slot'))
    ));
  const index = Math.max(0, covered.findIndex(
    (slot) => slot.getAttribute('data-minimize-slot') === ownTestId
  ));
  const obstacles = [];
  document.querySelectorAll(
    '[data-testid$="-window-close"], [data-testid="orimanthi-close"], [data-testid$="-window-minimize"]'
  ).forEach((el) => {
    const id = el.getAttribute('data-testid') || '';
    if (id === ownTestId) return;
    if (id.endsWith('-window-minimize')) {
      const slot = document.querySelector(`[data-minimize-slot="${id}"]`);
      if (slot && slotIsCovered(slot, id)) return;
    }
    const box = shownBox(el);
    if (box) obstacles.push(box);
  });

  let left = rect.left;
  let top = rect.top;
  for (let step = 0; step < 8; step += 1) {
    const mine = { left, top, right: left + rect.width, bottom: top + rect.height };
    const hit = obstacles.find((box) => intersects(mine, box));
    if (!hit) break;
    const nextLeft = hit.left - rect.width - CLEAR_GAP;
    if (nextLeft >= 8) {
      left = nextLeft;
      continue;
    }
    const nextTop = hit.top - rect.height - CLEAR_GAP;
    if (nextTop >= 8) {
      top = nextTop;
      left = rect.left;
      continue;
    }
    left = 8;
    break;
  }
  left -= index * (rect.width + CLEAR_GAP);
  if (left < 8) left = 8;
  return { top, left };
}

export default function WindowMinimizeControl({ testId, onClick, owner }) {
  const slotRef = useRef(null);
  const [box, setBox] = useState(null);

  useLayoutEffect(() => {
    _savePdfDialogResume(owner);
    _fileConflictResume(owner);
  }, [owner]);

  useLayoutEffect(() => {
    let raf = 0;
    let alive = true;
    const place = () => {
      const el = slotRef.current;
      if (!el) return;
      const rect = el.getBoundingClientRect();
      if (rect.width < 8 || rect.height < 8) return;
      const next = slotIsCovered(el, testId)
        ? placeClearOfFrontWindow(rect, testId)
        : { top: rect.top, left: rect.left };
      setBox((prev) => {
        if (
          prev
          && Math.abs(prev.top - next.top) < 0.5
          && Math.abs(prev.left - next.left) < 0.5
        ) return prev;
        return next;
      });
    };
    const tick = () => {
      if (!alive) return;
      place();
      raf = window.requestAnimationFrame(tick);
    };
    tick();
    return () => {
      alive = false;
      window.cancelAnimationFrame(raf);
    };
  }, [testId]);

  return (
    <>
      <Slot ref={slotRef} data-minimize-slot={testId} aria-hidden="true">Σύμπτυξη</Slot>
      {box ? createPortal(
        <Btn
          type="button"
          data-testid={testId}
          style={{ top: `${box.top}px`, left: `${box.left}px` }}
          onClick={() => {
            if (onClick?.() === false) return;
            dismissOpenConfirm();
            _savePdfDialogPause(owner);
            _fileConflictPause(owner);
          }}
        >
          Σύμπτυξη
        </Btn>,
        document.body
      ) : null}
    </>
  );
}
