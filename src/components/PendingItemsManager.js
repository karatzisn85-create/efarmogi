import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import styled, { keyframes } from 'styled-components';
import { useToast } from './ToastProvider';
import { showConfirm } from '../utils/confirmModal';
import pendingItems from '../../app/core/pendingItems';

const ipcRenderer = window.electronAPI;

const Overlay = styled.div`
  position: fixed;
  inset: 0;
  z-index: 9999;
  background:
    radial-gradient(900px 280px at 8% -10%, rgba(99, 102, 241, 0.18), transparent 60%),
    radial-gradient(700px 320px at 100% 0%, rgba(129, 140, 248, 0.16), transparent 55%),
    linear-gradient(180deg, #f5f3ff 0%, #eef2ff 38%, #f8fafc 100%);
  display: flex;
  flex-direction: column;
`;

const Top = styled.div`
  flex-shrink: 0;
  padding: 0.95rem 1.35rem 1rem;
  border-bottom: 1px solid rgba(199, 210, 254, 0.9);
  background: linear-gradient(180deg, rgba(255, 255, 255, 0.72) 0%, rgba(245, 243, 255, 0.88) 100%);
  box-shadow: 0 10px 28px rgba(49, 46, 129, 0.06);
  backdrop-filter: blur(8px);
`;

const Header = styled.div`
  display: flex;
  justify-content: space-between;
  align-items: center;
  gap: 1rem;
`;

const Title = styled.h2`
  margin: 0;
  font-size: 1.38rem;
  color: #0f172a;
  font-weight: 700;
  display: flex;
  align-items: center;
  gap: 0.5rem;
  &::before {
    content: '';
    width: 4px;
    height: 1.35rem;
    border-radius: 4px;
    background: linear-gradient(180deg, #6366f1, #4f46e5);
  }
`;

const HeaderActions = styled.div`
  display: flex;
  gap: 0.5rem;
  align-items: center;
`;

const CloseBtn = styled.button`
  background: #fff;
  border: 1px solid #e2e8f0;
  padding: 0.5rem 1rem;
  border-radius: 10px;
  cursor: pointer;
  font-size: 0.88rem;
  font-weight: 700;
  font-family: inherit;
  color: #334155;
  min-height: 46px;
  &:hover { background: #f8fafc; border-color: #94a3b8; }
`;

const PrimaryBtn = styled.button`
  padding: 0.5rem 1.05rem;
  border-radius: 10px;
  border: none;
  background: linear-gradient(135deg, #6366f1, #4f46e5);
  color: #fff;
  font-weight: 700;
  font-size: 0.93rem;
  cursor: pointer;
  font-family: inherit;
  min-height: 46px;
  box-shadow: 0 8px 18px rgba(79, 70, 229, 0.28);
  transition: transform 0.15s ease, box-shadow 0.15s ease;
  &:hover:not(:disabled) { transform: translateY(-1px); box-shadow: 0 10px 22px rgba(79, 70, 229, 0.34); }
  &:disabled { opacity: 0.55; cursor: default; box-shadow: none; }
`;

const GhostBtn = styled.button`
  background: #fff;
  border: 1px solid #e2e8f0;
  color: #334155;
  border-radius: 10px;
  min-height: 40px;
  padding: 0.35rem 0.8rem;
  font-weight: 700;
  font-family: inherit;
  cursor: pointer;
  &:hover { background: #f8fafc; }
  &:disabled { opacity: 0.55; cursor: default; }
`;

const DangerBtn = styled(GhostBtn)`
  color: #b91c1c;
  border-color: #fecaca;
  &:hover { background: #fef2f2; }
`;

const Toolbar = styled.div`
  display: flex;
  flex-wrap: wrap;
  gap: 0.5rem;
  align-items: center;
  margin-top: 0.85rem;
`;

const SearchInput = styled.input`
  padding: 0.52rem 0.85rem;
  border: 1px solid #e0e7ff;
  border-radius: 12px;
  font-size: 0.98rem;
  min-width: 220px;
  min-height: 46px;
  font-family: inherit;
  background: rgba(255, 255, 255, 0.92);
  box-shadow: 0 1px 2px rgba(49, 46, 129, 0.05);
  &:focus { outline: none; border-color: #818cf8; box-shadow: 0 0 0 3px rgba(99, 102, 241, 0.18); }
`;

const Chip = styled.button`
  border-radius: 999px;
  border: 1px solid ${(p) => (p.$on ? '#6366f1' : '#e2e8f0')};
  background: ${(p) => (p.$on ? '#eef2ff' : '#fff')};
  color: ${(p) => (p.$on ? '#3730a3' : '#475569')};
  font-weight: 700;
  font-size: 0.8rem;
  padding: 0.35rem 0.75rem;
  cursor: pointer;
  font-family: inherit;
`;

const Body = styled.div`
  flex: 1;
  min-height: 0;
  display: grid;
  grid-template-columns: minmax(280px, 380px) 1fr;
  @media (max-width: 860px) {
    grid-template-columns: 1fr;
  }
`;

const ListPane = styled.div`
  overflow: auto;
  border-right: 1px solid rgba(199, 210, 254, 0.85);
  background:
    linear-gradient(180deg, rgba(255, 255, 255, 0.55), rgba(238, 242, 255, 0.4));
  padding: 0.85rem;
`;

const DetailPane = styled.div`
  min-height: 0;
  display: flex;
  flex-direction: column;
  background-color: #ebe6f8;
  background-image:
    radial-gradient(circle at 12% 8%, rgba(255, 255, 255, 0.7), transparent 36%),
    radial-gradient(circle at 92% 88%, rgba(109, 94, 245, 0.16), transparent 42%),
    radial-gradient(rgba(99, 102, 241, 0.16) 1.1px, transparent 1.1px);
  background-size: auto, auto, 22px 22px;
`;

const Card = styled.button`
  width: 100%;
  text-align: left;
  border: 1px solid ${(p) => (p.$on ? '#a5b4fc' : 'rgba(255, 255, 255, 0.8)')};
  background: ${(p) => (p.$on
    ? 'linear-gradient(180deg, #ffffff 0%, #eef2ff 100%)'
    : 'rgba(255, 255, 255, 0.88)')};
  border-radius: 14px;
  padding: 0.8rem 0.9rem;
  margin-bottom: 0.55rem;
  cursor: pointer;
  font-family: inherit;
  box-shadow: ${(p) => (p.$on
    ? '0 10px 24px rgba(79, 70, 229, 0.14), inset 3px 0 0 #6366f1'
    : '0 4px 14px rgba(49, 46, 129, 0.06)')};
  transition: transform 0.15s ease, box-shadow 0.15s ease;
  &:hover {
    transform: translateY(-1px);
    box-shadow: 0 12px 26px rgba(79, 70, 229, 0.14), inset 3px 0 0 #818cf8;
  }
`;

const CardTop = styled.div`
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 0.6rem;
`;

const CardTitle = styled.div`
  font-weight: 700;
  color: #0f172a;
  font-size: 0.98rem;
  line-height: 1.35;
`;

const CardMeta = styled.div`
  margin-top: 0.3rem;
  color: #64748b;
  font-size: 0.78rem;
  line-height: 1.4;
`;

const CardPreview = styled.div`
  margin-top: 0.35rem;
  color: #475569;
  font-size: 0.8rem;
  line-height: 1.35;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
`;

const Due = styled.span`
  display: inline-block;
  flex-shrink: 0;
  border-radius: 999px;
  padding: 0.12rem 0.5rem;
  font-size: 0.72rem;
  font-weight: 700;
  color: ${(p) => ({ overdue: '#b91c1c', soon: '#b45309', ok: '#047857', done: '#4338ca', none: '#64748b' }[p.$tone] || '#64748b')};
  background: ${(p) => ({ overdue: '#fef2f2', soon: '#fffbeb', ok: '#ecfdf5', done: '#eef2ff', none: '#f1f5f9' }[p.$tone] || '#f1f5f9')};
`;

const Empty = styled.p`
  color: #64748b;
  font-size: 0.9rem;
  padding: 0.5rem;
`;

const ChatShell = styled.div`
  flex: 1;
  min-height: 0;
  display: flex;
  flex-direction: column;
`;

const ChatHead = styled.div`
  flex-shrink: 0;
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 1rem;
  padding: 0.85rem 1.1rem 0.75rem;
  background: linear-gradient(180deg, rgba(255, 255, 255, 0.96) 0%, rgba(245, 243, 255, 0.92) 100%);
  border-bottom: 1px solid rgba(199, 210, 254, 0.9);
  box-shadow: 0 8px 20px rgba(49, 46, 129, 0.05);
`;

const DetailTitle = styled.h3`
  margin: 0;
  color: #0f172a;
  font-size: 1.05rem;
  font-weight: 700;
  line-height: 1.35;
`;

const HeadMeta = styled.div`
  margin-top: 0.28rem;
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 0.4rem;
  color: #64748b;
  font-size: 0.78rem;
`;

const HeadActions = styled.div`
  display: flex;
  align-items: center;
  flex-shrink: 0;
  gap: 0.15rem;
`;

const QuietAction = styled.button`
  border: none;
  background: transparent;
  color: #64748b;
  font-size: 0.8rem;
  font-weight: 600;
  font-family: inherit;
  padding: 0.25rem 0.4rem;
  border-radius: 8px;
  cursor: pointer;
  &:hover { color: #4f46e5; background: #f4f2fb; }
`;

const QuietDanger = styled(QuietAction)`
  &:hover { color: #b91c1c; background: #fef2f2; }
`;

const Pin = styled.div`
  margin: 0.75rem 1rem 0;
  padding: 0.6rem 0.8rem 0.6rem 0.85rem;
  background: rgba(255, 255, 255, 0.92);
  border-radius: 14px;
  border-left: 3px solid #818cf8;
  color: #334155;
  font-size: 0.86rem;
  line-height: 1.45;
  white-space: pre-wrap;
  box-shadow: 0 8px 20px rgba(49, 46, 129, 0.08);
`;

const Thread = styled.div`
  flex: 1;
  min-height: 0;
  overflow: auto;
  display: flex;
  flex-direction: column;
  gap: 0.28rem;
  padding: 0.85rem 0.9rem 0.5rem;
`;

const ThreadEmpty = styled.div`
  margin: auto;
  max-width: 18rem;
  padding: 1.5rem 1rem;
  text-align: center;
  color: #4f46e5;
  font-size: 0.92rem;
  font-weight: 600;
  line-height: 1.45;
`;

const Bubble = styled.div`
  align-self: ${(p) => (p.$mine ? 'flex-end' : 'flex-start')};
  max-width: min(28rem, 78%);
  background: ${(p) => (p.$mine ? 'linear-gradient(145deg, #7c6df6 0%, #5b4de0 100%)' : 'rgba(255, 255, 255, 0.96)')};
  color: ${(p) => (p.$mine ? '#fff' : '#0f172a')};
  border: ${(p) => (p.$mine ? 'none' : '1px solid rgba(255, 255, 255, 0.9)')};
  border-radius: ${(p) => (p.$mine ? '18px 18px 6px 18px' : '18px 18px 18px 6px')};
  padding: 0.45rem 0.75rem 0.3rem;
  box-shadow: ${(p) => (p.$mine
    ? '0 8px 18px rgba(91, 77, 224, 0.28)'
    : '0 6px 16px rgba(49, 46, 129, 0.08)')};
`;

const BubbleWho = styled.div`
  font-size: 0.74rem;
  font-weight: 700;
  color: #6d5ef5;
  margin-bottom: 0.08rem;
`;

const BubbleText = styled.div`
  white-space: pre-wrap;
  line-height: 1.4;
  font-size: 0.95rem;
  overflow-wrap: anywhere;
`;

const BubbleTime = styled.div`
  text-align: right;
  font-size: 0.68rem;
  margin-top: 0.12rem;
  color: ${(p) => (p.$mine ? 'rgba(255,255,255,0.78)' : '#94a3b8')};
`;

const Dock = styled.div`
  flex-shrink: 0;
  background: linear-gradient(180deg, rgba(255, 255, 255, 0.9) 0%, #ffffff 100%);
  border-top: 1px solid rgba(199, 210, 254, 0.95);
  box-shadow: 0 -10px 24px rgba(49, 46, 129, 0.06);
  padding: 0.55rem 0.75rem 0.65rem;
`;

const Composer = styled.div`
  display: flex;
  gap: 0.35rem;
  align-items: flex-end;
`;

const TextArea = styled.textarea`
  flex: 1;
  min-height: 44px;
  max-height: 120px;
  border: none;
  background: #f4f2fb;
  border-radius: 22px;
  box-shadow: inset 0 1px 2px rgba(49, 46, 129, 0.06);
  padding: 0.68rem 0.95rem;
  font-family: inherit;
  font-size: 0.95rem;
  line-height: 1.4;
  resize: none;
  &:focus { outline: none; }
`;

const SendBtn = styled.button`
  height: 44px;
  flex-shrink: 0;
  border: none;
  border-radius: 22px;
  padding: 0 0.95rem;
  background: linear-gradient(145deg, #7c6df6, #5b4de0);
  color: #fff;
  font-size: 0.86rem;
  font-weight: 700;
  line-height: 1;
  cursor: pointer;
  font-family: inherit;
  box-shadow: 0 8px 16px rgba(91, 77, 224, 0.35);
  &:disabled { opacity: ${(p) => (p.$waiting ? 1 : 0.4)}; cursor: default; box-shadow: none; }
  &:hover:not(:disabled) { transform: translateY(-1px); }
`;

const AttachWrap = styled.div`
  position: relative;
  flex-shrink: 0;
`;

const ClipBtn = styled.button`
  height: 44px;
  border: 1px solid #c7d2fe;
  background: #fff;
  color: #4338ca;
  border-radius: 22px;
  font-size: 0.82rem;
  font-weight: 700;
  padding: 0 0.85rem;
  cursor: pointer;
  font-family: inherit;
  &:hover:not(:disabled) { background: #eef2ff; }
  &:disabled { opacity: 0.5; cursor: default; }
`;

const AttachMenu = styled.div`
  position: absolute;
  bottom: calc(100% + 8px);
  left: 0;
  z-index: 20;
  min-width: 210px;
  padding: 0.35rem;
  background: #fff;
  border: 1px solid #e2e8f0;
  border-radius: 10px;
  box-shadow: 0 8px 28px rgba(15, 23, 42, 0.14);
`;

const AttachItem = styled.button`
  display: block;
  width: 100%;
  text-align: left;
  padding: 0.55rem 0.7rem;
  border: none;
  border-radius: 8px;
  background: transparent;
  color: #1e293b;
  font-size: 0.86rem;
  font-weight: 600;
  font-family: inherit;
  cursor: pointer;
  &:hover { background: #eef2ff; color: #3730a3; }
`;

const Hint = styled.div`
  margin: 0.28rem 0.3rem 0 2.6rem;
  color: #94a3b8;
  font-size: 0.74rem;
  line-height: 1.35;
`;

const waitPulse = keyframes`
  0%, 100% { opacity: 0.35; }
  50% { opacity: 1; }
`;

const WaitNote = styled.div`
  display: flex;
  align-items: center;
  gap: 0.5rem;
  margin: 0 0 0.45rem;
  padding: 0.5rem 0.75rem;
  border-radius: 10px;
  background: #eef2ff;
  color: #312e81;
  font-size: 0.84rem;
  font-weight: 700;
  line-height: 1.4;
`;

const WaitDot = styled.span`
  width: 8px;
  height: 8px;
  flex-shrink: 0;
  border-radius: 50%;
  background: #4f46e5;
  animation: ${waitPulse} 0.9s ease-in-out infinite;
`;

const FileLink = styled.button`
  display: block;
  margin-top: 0.2rem;
  padding: 0;
  border: none;
  background: none;
  color: ${(p) => (p.$mine ? '#fff' : '#4f46e5')};
  font-weight: 700;
  cursor: pointer;
  font-family: inherit;
  font-size: 0.84rem;
  text-align: left;
  text-decoration: underline;
`;

const FormOverlay = styled.div`
  position: fixed;
  inset: 0;
  background: linear-gradient(145deg, rgba(15, 23, 42, 0.82) 0%, rgba(49, 46, 129, 0.65) 45%, rgba(15, 23, 42, 0.78) 100%);
  display: flex;
  justify-content: center;
  align-items: flex-start;
  z-index: 10050;
  padding: 1.75rem 1rem 2rem;
  overflow-y: auto;
`;

const FormShell = styled.div`
  width: 100%;
  max-width: min(760px, calc(100vw - 2rem));
  border-radius: 18px;
  overflow: hidden;
  box-shadow:
    0 4px 6px rgba(15, 23, 42, 0.06),
    0 24px 48px rgba(30, 27, 75, 0.35),
    0 0 0 1px rgba(255, 255, 255, 0.06) inset;
`;

const FormHero = styled.div`
  padding: 1.35rem 1.65rem 1.5rem;
  background: linear-gradient(135deg, #6366f1 0%, #4f46e5 42%, #4338ca 100%);
  color: #fff;
  position: relative;
  &::after {
    content: '';
    position: absolute;
    inset: 0;
    background: radial-gradient(ellipse 80% 70% at 85% 0%, rgba(255, 255, 255, 0.22), transparent 55%);
    pointer-events: none;
  }
`;

const HeroEyebrow = styled.div`
  font-size: 0.72rem;
  font-weight: 800;
  letter-spacing: 0.12em;
  text-transform: uppercase;
  opacity: 0.88;
  margin-bottom: 0.35rem;
  position: relative;
  z-index: 1;
`;

const HeroTitle = styled.h3`
  margin: 0;
  font-size: 1.42rem;
  font-weight: 800;
  letter-spacing: -0.02em;
  line-height: 1.25;
  position: relative;
  z-index: 1;
`;

const HeroSubtitle = styled.p`
  margin: 0.55rem 0 0;
  font-size: 0.88rem;
  font-weight: 500;
  line-height: 1.45;
  opacity: 0.92;
  position: relative;
  z-index: 1;
`;

const FormBody = styled.div`
  padding: 1.35rem 1.65rem 1.65rem;
  background: linear-gradient(180deg, #fafbff 0%, #ffffff 28%);
`;

const Section = styled.section`
  margin-bottom: 1.35rem;
`;

const SectionHead = styled.div`
  display: flex;
  align-items: baseline;
  gap: 0.5rem;
  margin-bottom: 0.5rem;
`;

const SectionTitle = styled.span`
  font-size: 0.82rem;
  font-weight: 800;
  color: #312e81;
  letter-spacing: 0.03em;
`;

const SectionHint = styled.span`
  font-size: 0.76rem;
  font-weight: 600;
  color: #94a3b8;
`;

const FormInput = styled.input`
  width: 100%;
  box-sizing: border-box;
  padding: 0.62rem 0.88rem;
  border: 1px solid #e2e8f0;
  border-radius: 11px;
  font-size: 0.98rem;
  font-family: inherit;
  min-height: 46px;
  background: #fff;
  color: #0f172a;
  &:focus {
    outline: none;
    border-color: #818cf8;
    box-shadow: 0 0 0 3px rgba(99, 102, 241, 0.18);
  }
`;

const FormText = styled.textarea`
  width: 100%;
  box-sizing: border-box;
  min-height: 110px;
  padding: 0.68rem 0.9rem;
  border: 1px solid #e2e8f0;
  border-radius: 11px;
  font-size: 0.96rem;
  resize: vertical;
  font-family: inherit;
  line-height: 1.52;
  background: #fff;
  color: #0f172a;
  &:focus {
    outline: none;
    border-color: #818cf8;
    box-shadow: 0 0 0 3px rgba(99, 102, 241, 0.18);
  }
`;

const PeopleBox = styled.div`
  display: flex;
  flex-direction: column;
  gap: 0.45rem;
  max-height: 240px;
  overflow-y: auto;
  padding: 0.55rem 0.65rem;
  border-radius: 12px;
  border: 1px solid #e8eef7;
  background: #fff;
  box-shadow: inset 0 1px 2px rgba(15, 23, 42, 0.04);
`;

const PersonRow = styled.label`
  display: flex;
  align-items: center;
  gap: 0.65rem;
  padding: 0.42rem 0.55rem;
  border-radius: 10px;
  cursor: pointer;
  font-size: 0.92rem;
  font-weight: 700;
  color: #0f172a;
  border: 1px solid transparent;
  &:hover {
    background: #f8fafc;
    border-color: #e2e8f0;
  }
`;

const PersonCheck = styled.input`
  width: 17px;
  height: 17px;
  accent-color: #4f46e5;
  flex-shrink: 0;
`;

const RowActions = styled.div`
  display: flex;
  flex-wrap: wrap;
  gap: 0.45rem;
  margin-top: 0.4rem;
`;

const SaveBtn = styled(PrimaryBtn)`
  box-shadow: 0 4px 14px rgba(79, 70, 229, 0.35);
  &:disabled { box-shadow: none; }
`;

const Notice = styled.div`
  margin-top: 0.75rem;
  padding: 0.85rem 1rem;
  border-radius: 12px;
  border: 1px solid #c7d2fe;
  background: linear-gradient(135deg, #eef2ff 0%, #f8fafc 100%);
  color: #312e81;
  font-size: 0.86rem;
  font-weight: 600;
  line-height: 1.45;
`;

const NoticeWarn = styled.div`
  margin-top: 0.4rem;
  color: #b45309;
  font-weight: 700;
`;

const DetailEmpty = styled.div`
  height: 100%;
  min-height: 16rem;
  display: flex;
  align-items: center;
  justify-content: center;
  color: #6366f1;
  font-size: 0.95rem;
  font-weight: 600;
  text-align: center;
  padding: 2rem;
`;

function emailProblemText(email, savedWord) {
  if (!email || email.success !== false || email.skipped) return '';
  if (/κωδικό|διαβαστεί/i.test(email.error || '')) {
    return `${savedWord}, αλλά το email δεν έφυγε. Ο αποθηκευμένος κωδικός δεν ανοίγει σε αυτόν τον υπολογιστή. Βάλτε τον ξανά στις Ρυθμίσεις Email.`;
  }
  return `${savedWord}, αλλά το email δεν έφυγε.`;
}

function oneLine(text) {
  return String(text || '').replace(/\s+/g, ' ').trim();
}

function listPreview(item) {
  const rows = [];
  (item.comments || []).forEach((comment) => {
    const text = oneLine(comment && comment.text);
    if (text) rows.push({ at: comment.createdAt || '', text });
  });
  (item.files || []).forEach((file) => {
    if (!file || file.commentId || !file.name) return;
    rows.push({ at: file.uploadedAt || '', text: `Αρχείο: ${file.name}` });
  });
  rows.sort((a, b) => String(a.at).localeCompare(String(b.at)));
  if (rows.length) return rows[rows.length - 1].text;
  return oneLine(item && item.note);
}

function formatWhen(iso) {
  if (!iso) return '';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  return d.toLocaleString('el-GR', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' });
}

function PendingItemsManager({ isOpen, onClose, currentUser, onChanged }) {
  const { showToast } = useToast();
  const actingUsername = currentUser?.username || '';
  const [items, setItems] = useState([]);
  const [canCreate, setCanCreate] = useState(false);
  const [isManager, setIsManager] = useState(false);
  const [filter, setFilter] = useState('open');
  const [search, setSearch] = useState('');
  const [selectedId, setSelectedId] = useState('');
  const [colleagues, setColleagues] = useState([]);
  const [editing, setEditing] = useState(null);
  const [draft, setDraft] = useState('');
  const [busy, setBusy] = useState(false);
  const [attachOpen, setAttachOpen] = useState(false);
  const [waitNote, setWaitNote] = useState('');
  const attachRef = useRef(null);

  useEffect(() => {
    if (!attachOpen) return undefined;
    const close = (event) => {
      if (attachRef.current && !attachRef.current.contains(event.target)) setAttachOpen(false);
    };
    window.addEventListener('mousedown', close);
    return () => window.removeEventListener('mousedown', close);
  }, [attachOpen]);
  const [emailOn, setEmailOn] = useState(false);
  const [emailBlocked, setEmailBlocked] = useState(false);
  const [personQuery, setPersonQuery] = useState('');
  const threadRef = useRef(null);

  const load = useCallback(async () => {
    if (!actingUsername) return;
    const res = await ipcRenderer.invoke('load-pending-items', { actingUsername });
    if (!res?.success) {
      showToast(res?.error || 'Δεν φορτώθηκαν οι εκκρεμότητες', 'error');
      return;
    }
    setItems(res.items || []);
    setCanCreate(!!res.canCreate);
    setIsManager(!!res.isManager);
  }, [actingUsername, showToast]);

  useEffect(() => {
    if (!isOpen) return undefined;
    load();
    ipcRenderer.invoke('list-pending-colleagues', { actingUsername }).then((res) => {
      if (res?.success) setColleagues(res.users || []);
    }).catch(() => {});
    ipcRenderer.invoke('is-email-configured', { actingUsername }).then((res) => {
      setEmailOn(!!res?.configured);
      setEmailBlocked(!!res?.decryptFailed);
    }).catch(() => {});
    const unsub = ipcRenderer.on('pending-items-changed', () => { load(); });
    return () => { if (typeof unsub === 'function') unsub(); };
  }, [isOpen, load, actingUsername]);

  const visible = useMemo(
    () => pendingItems.filterPendingItems(items, { filter, search }),
    [items, filter, search]
  );

  useEffect(() => {
    if (!selectedId || editing) return;
    if (!items.some((item) => item.id === selectedId)) return;
    if (!visible.some((item) => item.id === selectedId)) setSelectedId('');
  }, [items, visible, selectedId, editing]);

  const selected = items.find((item) => item.id === selectedId) || null;

  useEffect(() => {
    const el = threadRef.current;
    if (el) el.scrollTop = el.scrollHeight;
  }, [selectedId, selected?.comments?.length, selected?.files?.length]);

  const openForm = (item) => {
    setPersonQuery('');
    setEditing({
      id: item?.id || null,
      title: item?.title || '',
      note: item?.note || '',
      dueDate: item?.dueDate || '',
      participants: item?.participants ? [...item.participants] : [],
      emailNotifications: item ? !!item.emailNotifications : true
    });
  };

  const saveForm = async () => {
    if (!editing || busy) return;
    setBusy(true);
    try {
      const payload = {
        title: editing.title,
        note: editing.note,
        dueDate: editing.dueDate || null,
        participants: editing.participants,
        emailNotifications: emailOn && editing.participants.length > 0
      };
      const res = editing.id
        ? await ipcRenderer.invoke('update-pending-item', { actingUsername, itemId: editing.id, payload })
        : await ipcRenderer.invoke('create-pending-item', { actingUsername, payload });
      if (!res?.success) {
        showToast(res?.error || 'Δεν αποθηκεύτηκε', 'error');
        return;
      }
      setEditing(null);
      if (res.item.status !== 'done') setFilter('open');
      setSelectedId(res.item.id);
      await load();
      if (typeof onChanged === 'function') onChanged();
      const missingEmail = emailOn
        ? pendingItems.namesWithoutEmail(editing.participants, colleagues)
        : [];
      const mailProblem = emailProblemText(res.email, 'Η εκκρεμότητα αποθηκεύτηκε');
      if (mailProblem) {
        showToast(mailProblem, 'warning');
      } else if (missingEmail.length) {
        showToast(`Η εκκρεμότητα αποθηκεύτηκε. Δεν ειδοποιήθηκαν με email: ${missingEmail.join(', ')}.`, 'warning');
      } else if (emailOn && editing.participants.length && res.email && res.email.skipped) {
        showToast('Η εκκρεμότητα αποθηκεύτηκε. Δεν στάλθηκε email στους συναδέλφους.', 'warning');
      } else if (res.email && res.email.success) {
        showToast(editing.id ? 'Η εκκρεμότητα ενημερώθηκε και στάλθηκε email.' : 'Η εκκρεμότητα καταγράφηκε και στάλθηκε email.', 'success');
      } else {
        showToast(editing.id ? 'Η εκκρεμότητα ενημερώθηκε' : 'Η εκκρεμότητα καταγράφηκε', 'success');
      }
    } finally {
      setBusy(false);
    }
  };

  const sendComment = async () => {
    if (!selected || !draft.trim() || busy) return;
    const willEmail = emailOn && !emailBlocked && (selected.participants || []).length > 0;
    setBusy(true);
    setWaitNote(willEmail
      ? 'Στέλνεται το μήνυμα και το email. Περίμενε λίγο, δεν έχει κολλήσει.'
      : 'Στέλνεται το μήνυμα…');
    try {
      const res = await ipcRenderer.invoke('add-pending-item-comment', {
        actingUsername,
        itemId: selected.id,
        text: draft.trim()
      });
      if (!res?.success) {
        showToast(res?.error || 'Δεν στάλθηκε', 'error');
        return;
      }
      setDraft('');
      await load();
      const mailProblem = emailProblemText(res.email, 'Το μήνυμα γράφτηκε');
      if (mailProblem) showToast(mailProblem, 'warning');
    } finally {
      setBusy(false);
      setWaitNote('');
    }
  };

  const FILE_PICKS = [
    { id: 'all', label: 'Όλα τα είδη', title: 'Αρχεία όλων των ειδών', filters: [{ name: 'Όλα τα αρχεία', extensions: ['*'] }] },
    { id: 'pdf', label: 'PDF', title: 'Αρχεία PDF', filters: [{ name: 'PDF', extensions: ['pdf'] }, { name: 'Όλα τα αρχεία', extensions: ['*'] }] },
    { id: 'word', label: 'Word', title: 'Αρχεία Word', filters: [{ name: 'Word', extensions: ['doc', 'docx'] }, { name: 'Όλα τα αρχεία', extensions: ['*'] }] },
    { id: 'excel', label: 'Excel', title: 'Αρχεία Excel', filters: [{ name: 'Excel', extensions: ['xls', 'xlsx'] }, { name: 'Όλα τα αρχεία', extensions: ['*'] }] },
    { id: 'image', label: 'Εικόνες', title: 'Εικόνες', filters: [{ name: 'Εικόνες', extensions: ['jpg', 'jpeg', 'png', 'webp', 'gif'] }, { name: 'Όλα τα αρχεία', extensions: ['*'] }] }
  ];

  const storePickedFiles = async (picked) => {
    if (!picked?.success || !picked.files?.length) {
      if (picked?.error) showToast(picked.error, 'error');
      return;
    }
    const willEmail = emailOn && !emailBlocked && (selected.participants || []).length > 0;
    setBusy(true);
    setWaitNote(willEmail
      ? 'Μπαίνει το αρχείο και στέλνεται το email. Περίμενε λίγο, δεν έχει κολλήσει.'
      : 'Μπαίνει το αρχείο…');
    try {
      const res = await ipcRenderer.invoke('add-pending-item-files', {
        actingUsername,
        itemId: selected.id,
        newFiles: picked.files
      });
      if (!res?.success) {
        showToast(res?.error || 'Δεν προστέθηκαν αρχεία', 'error');
        return;
      }
      if (Array.isArray(res.failed) && res.failed.length) {
        showToast(`Δεν μπήκαν όλα τα αρχεία: ${res.failed.join(', ')}`, 'warning');
      }
      const mailProblem = emailProblemText(res.email, 'Το αρχείο μπήκε');
      if (mailProblem) showToast(mailProblem, 'warning');
      await load();
    } finally {
      setBusy(false);
      setWaitNote('');
    }
  };

  const addFiles = async (pick) => {
    setAttachOpen(false);
    if (!selected || busy) return;
    const picked = await ipcRenderer.invoke('select-multiple-files', {
      title: pick.title,
      allFileTypes: true,
      filters: pick.filters
    });
    await storePickedFiles(picked);
  };

  const addFolder = async () => {
    setAttachOpen(false);
    if (!selected || busy) return;
    const picked = await ipcRenderer.invoke('select-folder-files-flat', {
      title: 'Φάκελος με αρχεία',
      skipTempCopy: true
    });
    await storePickedFiles(picked);
  };

  const changeStatus = async (status) => {
    if (!selected || busy) return;
    const itemId = selected.id;
    setBusy(true);
    try {
      const res = await ipcRenderer.invoke('set-pending-item-status', {
        actingUsername,
        itemId,
        status
      });
      if (!res?.success) {
        showToast(res?.error || 'Δεν άλλαξε η κατάσταση', 'error');
        return;
      }
      if (status === 'open') setFilter('open');
      await load();
      if (status === 'open') setSelectedId(itemId);
      if (status === 'done') showToast('Ολοκληρώθηκε και πέρασε στις ολοκληρωμένες.', 'success');
      if (typeof onChanged === 'function') onChanged();
    } finally {
      setBusy(false);
    }
  };

  const removeItem = async () => {
    if (!selected) return;
    const ok = await showConfirm({
      title: 'Διαγραφή',
      message: 'Να διαγραφεί αυτή η εκκρεμότητα μαζί με τη συνομιλία της;',
      confirmLabel: 'Διαγραφή'
    });
    if (!ok) return;
    const res = await ipcRenderer.invoke('delete-pending-item', {
      actingUsername,
      itemId: selected.id
    });
    if (!res?.success) {
      showToast(res?.error || 'Δεν διαγράφηκε', 'error');
      return;
    }
    setEditing(null);
    setSelectedId('');
    await load();
    if (typeof onChanged === 'function') onChanged();
  };

  const openFile = async (fileId) => {
    const res = await ipcRenderer.invoke('open-pending-item-file', {
      actingUsername,
      itemId: selected.id,
      fileId
    });
    if (!res?.success) showToast(res?.error || 'Δεν άνοιξε το αρχείο', 'error');
  };

  if (!isOpen) return null;

  const peopleForForm = (() => {
    if (!editing) return colleagues;
    const known = new Set(colleagues.map((person) => String(person.username || '').toLowerCase()));
    const savedNames = {};
    if (selected && selected.id === editing.id) {
      (selected.participants || []).forEach((username, index) => {
        savedNames[String(username).toLowerCase()] = (selected.participantNames || [])[index] || username;
      });
    }
    const alreadyThere = (editing.participants || [])
      .filter((username) => !known.has(String(username).toLowerCase()))
      .map((username) => ({
        username,
        fullName: savedNames[String(username).toLowerCase()] || username,
        hasEmail: true
      }));
    return alreadyThere.concat(colleagues);
  })();

  const mineName = actingUsername;
  const canManage = selected ? pendingItems.canManagePending(
    selected,
    { username: actingUsername, role: isManager ? 'ADMIN' : (currentUser?.role || 'USER'), active: true, approved: true }
  ) : false;
  const canTalk = selected ? pendingItems.canCommentPending(
    selected,
    { username: actingUsername, role: isManager ? 'ADMIN' : (currentUser?.role || 'USER'), active: true, approved: true }
  ) : false;

  return (
    <Overlay data-testid="pending-items">
      <Top>
        <Header>
          <Title>Εκκρεμότητες</Title>
          <HeaderActions>
            {canCreate ? (
              <PrimaryBtn type="button" data-testid="pending-create" onClick={() => openForm(null)}>
                Νέα εκκρεμότητα
              </PrimaryBtn>
            ) : null}
            <CloseBtn type="button" onClick={onClose}>Κλείσιμο</CloseBtn>
          </HeaderActions>
        </Header>
        <Toolbar>
          <SearchInput
            data-testid="pending-search"
            placeholder="Αναζήτηση"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
          <Chip
            type="button"
            $on={filter === 'done'}
            data-testid="pending-filter-done"
            onClick={() => {
              setFilter(filter === 'done' ? 'open' : 'done');
              setSelectedId('');
              setEditing(null);
            }}
          >
            Ολοκληρωμένες
          </Chip>
        </Toolbar>
      </Top>
      <Body>
        <ListPane data-testid="pending-list">
          {visible.length === 0 ? (
            <Empty>{filter === 'done' ? 'Καμία ολοκληρωμένη.' : 'Καμία ανοιχτή εκκρεμότητα.'}</Empty>
          ) : null}
          {visible.map((item) => {
            const chip = pendingItems.deadlineChip(item);
            const showDue = chip.tone === 'overdue' || chip.tone === 'soon' || chip.tone === 'ok';
            const people = (item.participantNames || []).join(', ');
            const preview = listPreview(item);
            return (
              <Card
                key={item.id}
                type="button"
                $on={item.id === selectedId}
                data-testid={`pending-card-${item.id}`}
                onClick={() => { setSelectedId(item.id); setEditing(null); }}
              >
                <CardTop>
                  <CardTitle>{item.title}</CardTitle>
                  {showDue ? <Due $tone={chip.tone}>{chip.label}</Due> : null}
                </CardTop>
                {people ? <CardMeta>{people}</CardMeta> : null}
                {preview ? <CardPreview>{preview}</CardPreview> : null}
                {isManager && item.createdBy !== actingUsername ? (
                  <CardMeta>Την κατέγραψε ο {item.creatorName}</CardMeta>
                ) : null}
              </Card>
            );
          })}
        </ListPane>
        <DetailPane>
          {selected && !editing ? (
            <ChatShell data-testid="pending-detail">
              <ChatHead>
                <div>
                  <DetailTitle>{selected.title}</DetailTitle>
                  <HeadMeta>
                    {(() => {
                      const chip = pendingItems.deadlineChip(selected);
                      const showDue = chip.tone === 'overdue' || chip.tone === 'soon' || chip.tone === 'ok' || chip.tone === 'done';
                      return showDue ? <Due $tone={chip.tone}>{chip.label}</Due> : null;
                    })()}
                    {(selected.participantNames || []).length ? (
                      <span>{selected.participantNames.join(', ')}</span>
                    ) : (
                      <span>Μόνο για εσένα</span>
                    )}
                  </HeadMeta>
                </div>
                {canManage ? (
                  <HeadActions>
                    {selected.status !== 'done' ? (
                      <QuietAction type="button" data-testid="pending-complete" onClick={() => changeStatus('done')}>
                        Ολοκλήρωση
                      </QuietAction>
                    ) : (
                      <QuietAction type="button" data-testid="pending-reopen" onClick={() => changeStatus('open')}>
                        Άνοιγμα ξανά
                      </QuietAction>
                    )}
                    <QuietAction type="button" data-testid="pending-edit" onClick={() => openForm(selected)}>
                      Επεξεργασία
                    </QuietAction>
                    <QuietDanger type="button" data-testid="pending-delete" onClick={removeItem}>
                      Διαγραφή
                    </QuietDanger>
                  </HeadActions>
                ) : null}
              </ChatHead>
              {selected.note ? <Pin>{selected.note}</Pin> : null}
              <Thread ref={threadRef} data-testid="pending-thread">
                {(() => {
                  const rows = [];
                  (selected.comments || []).forEach((c) => {
                    rows.push({
                      key: `c-${c.id}`,
                      at: c.createdAt || '',
                      mine: String(c.author).toLowerCase() === String(mineName).toLowerCase(),
                      who: c.authorName || c.author,
                      via: c.via === 'email' ? 'από email' : '',
                      text: c.text || '',
                      files: c.files || []
                    });
                  });
                  const personName = (username) => {
                    const key = String(username || '').toLowerCase();
                    if (!key) return '';
                    if (key === String(selected.createdBy || '').toLowerCase()) return selected.creatorName || username;
                    const idx = (selected.participants || []).findIndex((name) => String(name).toLowerCase() === key);
                    if (idx >= 0) return (selected.participantNames || [])[idx] || username;
                    return username;
                  };
                  (selected.files || []).forEach((f) => {
                    if (!f || f.commentId) return;
                    rows.push({
                      key: `f-${f.id}`,
                      at: f.uploadedAt || '',
                      mine: String(f.uploadedBy || '').toLowerCase() === String(mineName).toLowerCase(),
                      who: personName(f.uploadedBy),
                      via: '',
                      text: '',
                      files: [f]
                    });
                  });
                  rows.sort((a, b) => String(a.at).localeCompare(String(b.at)));
                  if (!rows.length) {
                    const canReplyByEmail = canTalk && emailOn && !emailBlocked && (selected.participants || []).length > 0;
                    return (
                      <ThreadEmpty>
                        {!canTalk
                          ? 'Δεν γράφτηκε μήνυμα.'
                          : canReplyByEmail
                            ? 'Δεν έχει γραφτεί μήνυμα. Γράψε από κάτω ή απάντησε στο email.'
                            : 'Δεν έχει γραφτεί μήνυμα. Γράψε το από κάτω.'}
                      </ThreadEmpty>
                    );
                  }
                  return rows.map((row) => (
                    <Bubble key={row.key} $mine={row.mine}>
                      {!row.mine && row.who ? <BubbleWho>{row.who}</BubbleWho> : null}
                      {row.text ? <BubbleText>{row.text}</BubbleText> : null}
                      {row.files.map((f) => (
                        <FileLink key={f.id} type="button" $mine={row.mine} onClick={() => openFile(f.id)}>
                          {f.name}
                        </FileLink>
                      ))}
                      <BubbleTime $mine={row.mine}>
                        {[row.via, formatWhen(row.at)].filter(Boolean).join(' · ')}
                      </BubbleTime>
                    </Bubble>
                  ));
                })()}
              </Thread>
              {canTalk ? (
                <Dock>
                  {waitNote ? (
                    <WaitNote data-testid="pending-sending">
                      <WaitDot />
                      {waitNote}
                    </WaitNote>
                  ) : null}
                  <Composer>
                    <AttachWrap ref={attachRef}>
                      <ClipBtn
                        type="button"
                        data-testid="pending-add-files"
                        disabled={busy}
                        onClick={() => setAttachOpen((open) => !open)}
                      >
                        Αρχεία
                      </ClipBtn>
                      {attachOpen ? (
                        <AttachMenu>
                          {FILE_PICKS.map((pick) => (
                            <AttachItem
                              key={pick.id}
                              type="button"
                              data-testid={`pending-file-${pick.id}`}
                              onClick={() => addFiles(pick)}
                            >
                              {pick.label}
                            </AttachItem>
                          ))}
                          <AttachItem type="button" data-testid="pending-file-folder" onClick={addFolder}>
                            Φάκελος
                          </AttachItem>
                        </AttachMenu>
                      ) : null}
                    </AttachWrap>
                    <TextArea
                      data-testid="pending-comment"
                      value={draft}
                      placeholder="Μήνυμα"
                      rows={1}
                      disabled={!!waitNote}
                      onChange={(e) => setDraft(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter' && !e.shiftKey) {
                          e.preventDefault();
                          sendComment();
                        }
                      }}
                    />
                    <SendBtn type="button" data-testid="pending-send" $waiting={!!waitNote} disabled={busy || !draft.trim()} onClick={sendComment}>
                      {waitNote ? 'Στέλνεται…' : 'Αποστολή ➤'}
                    </SendBtn>
                  </Composer>
                  {emailBlocked && (selected.participants || []).length ? (
                    <Hint>Το email δεν φεύγει. Ο αποθηκευμένος κωδικός δεν ανοίγει σε αυτόν τον υπολογιστή. Βάλτε τον ξανά στις Ρυθμίσεις Email.</Hint>
                  ) : emailOn && (selected.participants || []).length ? (
                    <Hint>Με την αποστολή, οι υπόλοιποι παίρνουν email με όλη τη συνομιλία. Η απάντησή τους από το email φαίνεται εδώ.</Hint>
                  ) : null}
                </Dock>
              ) : null}
            </ChatShell>
          ) : null}
          {!selected && !editing ? (
            <DetailEmpty>Επίλεξε μια εκκρεμότητα από τη λίστα.</DetailEmpty>
          ) : null}
        </DetailPane>
        {editing ? (
          <FormOverlay onClick={(e) => { if (e.target === e.currentTarget) setEditing(null); }}>
            <FormShell data-testid="pending-form" onClick={(e) => e.stopPropagation()}>
              <FormHero>
                <HeroEyebrow>Εκκρεμότητες</HeroEyebrow>
                <HeroTitle>{editing.id ? 'Επεξεργασία εκκρεμότητας' : 'Νέα εκκρεμότητα'}</HeroTitle>
                <HeroSubtitle>
                  {editing.id
                    ? 'Διόρθωσε ό,τι χρειάζεται. Οι συνάδελφοι που προσθέτεις παίρνουν email με όλη τη συνομιλία.'
                    : 'Γράψε τι πρέπει να θυμάσαι. Αν διαλέξεις συνάδελφο, του στέλνεται email.'}
                </HeroSubtitle>
              </FormHero>
              <FormBody>
                <Section>
                  <SectionHead>
                    <SectionTitle>Τι να θυμάμαι</SectionTitle>
                    <SectionHint>*</SectionHint>
                  </SectionHead>
                  <FormInput
                    data-testid="pending-title"
                    value={editing.title}
                    placeholder="Σύντομος τίτλος"
                    onChange={(e) => setEditing({ ...editing, title: e.target.value })}
                  />
                </Section>
                <Section>
                  <SectionHead>
                    <SectionTitle>Σημείωση</SectionTitle>
                    <SectionHint>προαιρετικά</SectionHint>
                  </SectionHead>
                  <FormText
                    data-testid="pending-note"
                    value={editing.note}
                    placeholder="Λεπτομέρεια, αν χρειάζεται"
                    onChange={(e) => setEditing({ ...editing, note: e.target.value })}
                  />
                </Section>
                <Section>
                  <SectionHead>
                    <SectionTitle>Προθεσμία</SectionTitle>
                    <SectionHint>προαιρετικά</SectionHint>
                  </SectionHead>
                  <FormInput
                    type="date"
                    data-testid="pending-due"
                    value={editing.dueDate || ''}
                    onChange={(e) => setEditing({ ...editing, dueDate: e.target.value })}
                  />
                </Section>
                <Section>
                  <SectionHead>
                    <SectionTitle>Συνάδελφοι</SectionTitle>
                    <SectionHint>προαιρετικά</SectionHint>
                  </SectionHead>
                  {peopleForForm.length > 8 ? (
                    <FormInput
                      placeholder="Όνομα"
                      value={personQuery}
                      onChange={(e) => setPersonQuery(e.target.value)}
                      style={{ marginBottom: '0.55rem' }}
                    />
                  ) : null}
                  <PeopleBox>
                    {peopleForForm.length === 0 ? <CardMeta>Δεν υπάρχουν άλλοι χρήστες.</CardMeta> : null}
                    {peopleForForm.filter((person) => {
                      const q = pendingItems.foldSearchText(personQuery.trim());
                      if (!q) return true;
                      return pendingItems.foldSearchText(person.fullName || person.username).includes(q);
                    }).map((person) => {
                      const on = editing.participants.some((p) => p.toLowerCase() === person.username.toLowerCase());
                      return (
                        <PersonRow key={person.username}>
                          <PersonCheck
                            type="checkbox"
                            data-testid={`pending-person-${person.username}`}
                            checked={on}
                            onChange={() => {
                              const next = on
                                ? editing.participants.filter((p) => p.toLowerCase() !== person.username.toLowerCase())
                                : [...editing.participants, person.username];
                              setEditing({ ...editing, participants: next });
                            }}
                          />
                          {person.fullName}
                        </PersonRow>
                      );
                    })}
                  </PeopleBox>
                  {(() => {
                    const picked = peopleForForm.filter((person) => editing.participants.some(
                      (name) => String(name).toLowerCase() === String(person.username).toLowerCase()
                    ));
                    const missing = pendingItems.namesWithoutEmail(editing.participants, peopleForForm);
                    if (emailBlocked) {
                      return (
                        <Notice>
                          Ο αποθηκευμένος κωδικός του email δεν ανοίγει σε αυτόν τον υπολογιστή. Μέχρι να τον βάλετε ξανά στις Ρυθμίσεις Email, δεν φεύγει κανένα μήνυμα.
                        </Notice>
                      );
                    }
                    if (!picked.length) {
                      return (
                        <Notice>
                          Αν επιλέξεις συνάδελφο, θα του σταλεί email με την εκκρεμότητα. Μπορεί να απαντήσει από το email και η απάντηση, μαζί με συνημμένα, εμφανίζεται εδώ.
                        </Notice>
                      );
                    }
                    if (!emailOn) {
                      return (
                        <Notice>
                          Το email δεν είναι ρυθμισμένο. Οι συνάδελφοι θα τη δουν μόνο μέσα στην εφαρμογή.
                        </Notice>
                      );
                    }
                    const names = picked
                      .filter((person) => person.hasEmail)
                      .map((person) => person.fullName || person.username);
                    return (
                      <Notice>
                        {names.length
                          ? `Θα σταλεί email σε ${names.join(', ')}. Κάθε νέο μήνυμα στέλνεται ξανά και περιέχει όλη τη συνομιλία. Η απάντηση από το email μπαίνει εδώ.`
                          : 'Οι συνάδελφοι που διάλεξες δεν έχουν email. Θα τη δουν μόνο μέσα στην εφαρμογή.'}
                        {missing.length ? <NoticeWarn>{missing.join(', ')} δεν έχει email και δεν θα ειδοποιηθεί.</NoticeWarn> : null}
                      </Notice>
                    );
                  })()}
                </Section>
                <RowActions>
                  <SaveBtn type="button" data-testid="pending-save" disabled={busy} onClick={saveForm}>Αποθήκευση</SaveBtn>
                  <GhostBtn type="button" onClick={() => setEditing(null)}>Άκυρο</GhostBtn>
                  {editing.id && canManage ? (
                    <DangerBtn type="button" data-testid="pending-delete" onClick={removeItem}>Διαγραφή</DangerBtn>
                  ) : null}
                </RowActions>
              </FormBody>
            </FormShell>
          </FormOverlay>
        ) : null}
      </Body>
    </Overlay>
  );
}

export default PendingItemsManager;
