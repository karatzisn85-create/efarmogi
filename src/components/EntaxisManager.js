import React, { useState, useEffect, useCallback, useRef, useLayoutEffect } from 'react';
import { createPortal } from 'react-dom';
import { lockBodyScroll, unlockBodyScroll } from '../utils/bodyScrollLock';
import { safeConfirm, safeAlert } from '../utils/safeDialogs';
import { useToast } from './ToastProvider';
import { showConfirm } from '../utils/confirmModal';
import styled from 'styled-components';
import EntaxisForm from './EntaxisForm';
import { formatDateEl } from '../utils/dateFormat';
import ModificationForm from './ModificationForm';
import EntaxisExportDialog from './EntaxisExportDialog';
import EntaxisFileViewer from './EntaxisFileViewer';
import EntaxiDetailModal from './EntaxiDetailModal';
import EntaxiAcceptanceSearchModal from './EntaxiAcceptanceSearchModal';
import WindowMinimizeControl from './WindowMinimizeControl';
import { containsSearchTerm } from '../utils/searchUtils';
import LinkedNoteSticker, { getEntityLinkedNotes } from './LinkedNoteSticker';
import {
  formatEntaxiAmount,
  formatEntaxiAmountDelta,
  getEntaxiCurrentTotal,
  getModificationAmountFlowEntry
} from '../utils/entaxiAmountUtils';
import { parseGreekAmountString } from '../utils/khmdhsFields';
import entaxiCatalog from '../../app/core/entaxiCatalog';
import { exportEntaxiDetailReport } from '../utils/entaxiDetailReportExport';
import persistAcceptance from '../../app/core/entaxiAcceptancePersist';
import {
  entaxiHasStoredAcceptance,
  entaxiReadyForSubproject,
  entaxiHasModificationWithoutAcceptance,
} from '../utils/entaxiProjectDraft';

const ipcRenderer = window.electronAPI;
const path = require('path-browserify');

const truncateText = (text, maxLen = 100) => {
  const s = String(text || '').trim();
  if (s.length <= maxLen) return s;
  return `${s.slice(0, maxLen).trim()}…`;
};

const defaultModsExpanded = () => false;

const MENU_WIDTH = 210;
const MENU_EST_HEIGHT = 168;

function resolveEntaxiFileName(fileRef) {
  if (!fileRef) return '';
  if (typeof fileRef === 'string') return fileRef;
  return fileRef.fileName || fileRef.name || path.basename(fileRef.filePath || '') || '';
}

function computeMenuPosition(buttonEl, preferDropUp = false) {
  const rect = buttonEl.getBoundingClientRect();
  let dropUp = preferDropUp;
  if (!dropUp && rect.bottom + MENU_EST_HEIGHT > window.innerHeight - 12) {
    dropUp = true;
  }
  let top = dropUp ? rect.top - MENU_EST_HEIGHT - 6 : rect.bottom + 6;
  let left = rect.right - MENU_WIDTH;
  if (left < 8) left = 8;
  if (left + MENU_WIDTH > window.innerWidth - 8) {
    left = window.innerWidth - MENU_WIDTH - 8;
  }
  if (top < 8) top = 8;
  return { top, left };
}

const EntaxisOverlay = styled.div`
  position: fixed;
  top: 0;
  left: 0;
  right: 0;
  bottom: 0;
  background: rgba(15, 23, 42, 0.55);
  backdrop-filter: blur(6px);
  display: flex;
  justify-content: center;
  align-items: flex-start;
  z-index: 9999;
  padding: 0.65rem 1cm;
  overflow-y: auto;
  box-sizing: border-box;

  @media (min-width: 900px) {
    padding: 0.85rem 1cm;
  }
`;

const EntaxisContainer = styled.div`
  background: rgba(255, 255, 255, 0.98);
  backdrop-filter: blur(12px);
  border-radius: 16px;
  padding: 0;
  width: 100%;
  max-width: 1920px;
  max-height: 94vh;
  ${({ $fill }) => $fill && `
    height: calc(100vh - 2.2rem);
    max-height: calc(100vh - 2.2rem);
  `}
  display: flex;
  flex-direction: column;
  overflow: hidden;
  position: relative;
  box-shadow: 0 25px 50px -12px rgba(15, 23, 42, 0.28), 0 0 0 1px rgba(226, 232, 240, 0.8);
  border: 1px solid rgba(226, 232, 240, 0.95);
  margin-top: 0.35rem;
  font-family: 'Segoe UI', 'Roboto', 'Helvetica Neue', Arial, sans-serif;
`;

const EntaxisTopSection = styled.div`
  flex-shrink: 0;
  padding: 0.85rem 1.25rem 0.55rem;
  background: rgba(255, 255, 255, 0.98);
`;

const Header = styled.div`
  display: flex;
  justify-content: space-between;
  align-items: center;
  margin-bottom: 0.55rem;
  padding-bottom: 0.55rem;
  border-bottom: 1px solid #e2e8f0;
`;

const Title = styled.h2`
  color: #0f172a;
  font-size: 1.15rem;
  font-weight: 800;
  margin: 0;
  display: flex;
  align-items: center;
  gap: 0.5rem;
  letter-spacing: -0.01em;
  line-height: 1.2;

  &::before {
    content: '';
    width: 3px;
    height: 1.15rem;
    border-radius: 3px;
    background: linear-gradient(180deg, #6366f1 0%, #4f46e5 100%);
    flex-shrink: 0;
  }
`;

const HeaderActions = styled.div`
  display: flex;
  align-items: center;
  gap: 0.4rem;
`;

const CloseButton = styled.button`
  background: #ffffff;
  color: #475569;
  border: 1.5px solid #d1d5db;
  padding: 0.45rem 0.9rem;
  border-radius: 8px;
  font-size: 0.78rem;
  font-weight: 650;
  cursor: pointer;
  letter-spacing: 0.01em;
  transition: background 0.2s ease, border-color 0.2s ease, color 0.2s ease;

  &:hover {
    background: #f8fafc;
    color: #0f172a;
    border-color: #94a3b8;
  }

  &:focus-visible {
    outline: 2px solid #2563eb;
    outline-offset: 2px;
  }
`;

const ActionsBar = styled.div`
  display: flex;
  gap: 0.5rem;
  margin-bottom: 0.45rem;
  padding: 0.45rem 0.55rem;
  background: linear-gradient(135deg, rgba(99, 102, 241, 0.06) 0%, rgba(148, 163, 184, 0.08) 100%);
  border-radius: 10px;
  border: 1px solid rgba(99, 102, 241, 0.14);
  flex-wrap: wrap;
  align-items: center;
`;

const QuickSearchInput = styled.input`
  flex: 1;
  max-width: 280px;
  min-width: 140px;
  padding: 0.45rem 0.65rem;
  border: 1px solid #cbd5e1;
  border-radius: 7px;
  font-size: 0.78rem;
  outline: none;
  transition: border-color 0.2s ease, box-shadow 0.2s ease;
  background: #ffffff;
  color: #1e293b;

  &:focus {
    border-color: #6366f1;
    box-shadow: 0 0 0 2px rgba(99, 102, 241, 0.12);
  }

  &::placeholder {
    color: #94a3b8;
  }
`;

const SearchBar = styled.div`
  display: flex;
  flex-direction: column;
  gap: 0.55rem;
  margin: 0.45rem 0 0;
  padding: 0.65rem 0.75rem;
  background: #f8fafc;
  border-radius: 10px;
  border: 1px solid #e2e8f0;
`;

const SearchRow = styled.div`
  display: flex;
  gap: 0.5rem;
  align-items: center;
  flex-wrap: wrap;
`;

const SearchInput = styled.input`
  flex: 1;
  min-width: 200px;
  padding: 0.65rem 0.9rem;
  border: 1px solid #cbd5e1;
  border-radius: 8px;
  font-size: 0.875rem;
  transition: border-color 0.2s ease, box-shadow 0.2s ease;
  background: #ffffff;
  color: #1e293b;

  &:focus {
    outline: none;
    border-color: #6366f1;
    box-shadow: 0 0 0 3px rgba(99, 102, 241, 0.15);
  }

  &::placeholder {
    color: #94a3b8;
  }
`;

const DateInput = styled.input`
  padding: 0.65rem 0.9rem;
  border: 1px solid #cbd5e1;
  border-radius: 8px;
  font-size: 0.875rem;
  transition: border-color 0.2s ease, box-shadow 0.2s ease;
  background: #ffffff;
  color: #1e293b;

  &:focus {
    outline: none;
    border-color: #6366f1;
    box-shadow: 0 0 0 3px rgba(99, 102, 241, 0.15);
  }
`;

const SearchButton = styled.button`
  padding: 0.65rem 1.25rem;
  background: #1e293b;
  color: #f8fafc;
  border: 1px solid #334155;
  border-radius: 8px;
  font-size: 0.85rem;
  font-weight: 600;
  cursor: pointer;
  transition: background 0.2s ease, border-color 0.2s ease, box-shadow 0.2s ease;
  display: flex;
  align-items: center;
  gap: 0.45rem;

  &:hover {
    background: #334155;
    border-color: #475569;
    box-shadow: 0 2px 8px rgba(15, 23, 42, 0.12);
  }

  &:focus-visible {
    outline: 2px solid #2563eb;
    outline-offset: 2px;
  }
`;

const ClearButton = styled.button`
  padding: 0.65rem 1.25rem;
  background: #ffffff;
  color: #475569;
  border: 1px solid #cbd5e1;
  border-radius: 8px;
  font-size: 0.85rem;
  font-weight: 600;
  cursor: pointer;
  transition: background 0.2s ease, border-color 0.2s ease;
  display: flex;
  align-items: center;
  gap: 0.45rem;

  &:hover {
    background: #f1f5f9;
    border-color: #94a3b8;
    color: #0f172a;
  }

  &:focus-visible {
    outline: 2px solid #2563eb;
    outline-offset: 2px;
  }
`;

const CheckboxContainer = styled.div`
  display: flex;
  align-items: center;
  gap: 0.5rem;
  padding: 0.75rem 1rem;
  background: #ffffff;
  border: 1px solid #e2e8f0;
  border-radius: 8px;
  cursor: pointer;
  transition: border-color 0.2s ease, background 0.2s ease;
  user-select: none;

  &:hover {
    border-color: rgba(99, 102, 241, 0.45);
    background: rgba(99, 102, 241, 0.04);
  }

  input[type='checkbox'] {
    margin: 0;
    cursor: pointer;
    accent-color: #4f46e5;
  }

  label {
    margin: 0;
    cursor: pointer;
    font-size: 0.875rem;
    color: #334155;
    font-weight: 500;
  }
`;

const ExportButton = styled.button`
  padding: 0.5rem 0.95rem;
  background: #15803d;
  color: #ffffff;
  border: 1px solid #166534;
  border-radius: 8px;
  font-size: 0.78rem;
  font-weight: 700;
  cursor: pointer;
  transition: background 0.2s ease, border-color 0.2s ease, box-shadow 0.2s ease;
  display: flex;
  align-items: center;
  gap: 0.35rem;

  &:hover {
    background: #166534;
    border-color: #14532d;
    box-shadow: 0 2px 8px rgba(21, 128, 61, 0.2);
  }

  &:focus-visible {
    outline: 2px solid #2563eb;
    outline-offset: 2px;
  }
`;

const ToolbarToggleButton = styled.button`
  padding: 0.5rem 0.95rem;
  background: ${(p) => (p.$active ? '#eef2ff' : '#ffffff')};
  color: ${(p) => (p.$active ? '#3730a3' : '#1e293b')};
  border: 1px solid ${(p) => (p.$active ? '#c7d2fe' : '#cbd5e1')};
  border-radius: 8px;
  font-size: 0.78rem;
  font-weight: 700;
  cursor: pointer;
  text-transform: none;
  letter-spacing: 0.01em;
  transition: background 0.2s ease, border-color 0.2s ease, color 0.2s ease;
  display: flex;
  align-items: center;
  gap: 0.35rem;

  &:hover {
    background: ${(p) => (p.$active ? '#e0e7ff' : '#f8fafc')};
    border-color: ${(p) => (p.$active ? '#a5b4fc' : '#94a3b8')};
  }

  &:focus-visible {
    outline: 2px solid #2563eb;
    outline-offset: 2px;
  }
`;

const SearchStats = styled.div`
  display: flex;
  justify-content: space-between;
  align-items: center;
  padding: 0.35rem 0.55rem;
  margin-bottom: 0;
  background: rgba(248, 250, 252, 0.95);
  border-radius: 8px;
  font-size: 0.72rem;
  color: #475569;
  border: 1px solid #e2e8f0;
  flex-wrap: wrap;
  gap: 0.4rem 0.55rem;

  .stats-section {
    display: flex;
    align-items: center;
    gap: 0.45rem;
    flex-wrap: wrap;
  }

  .stat-item {
    display: flex;
    align-items: center;
    gap: 0.2rem;
    font-weight: 500;
  }

  .stat-icon {
    font-size: 0.72rem;
    opacity: 0.75;
  }

  .stat-number {
    color: #4f46e5;
    font-weight: 700;
  }

  .stat-label {
    color: #64748b;
    font-weight: 500;
  }

  .filters-badge {
    background: #fef3c7;
    color: #92400e;
    border: 1px solid #fcd34d;
    padding: 0.12rem 0.45rem;
    border-radius: 999px;
    font-size: 0.65rem;
    font-weight: 600;
    display: flex;
    align-items: center;
    gap: 0.2rem;
  }

  .filter-icon {
    font-size: 0.68rem;
  }
`;

const ActionButton = styled.button`
  padding: 0.5rem 0.95rem;
  border-radius: 8px;
  font-size: 0.78rem;
  font-weight: 700;
  cursor: pointer;
  text-transform: none;
  letter-spacing: 0.01em;
  transition: background 0.2s ease, border-color 0.2s ease, box-shadow 0.2s ease;

  text-transform: none;

  ${(props) =>
    props.primary
      ? `
    background: #4f46e5;
    color: #f8fafc;
    border: 1px solid #4338ca;

    &:hover {
      background: #4338ca;
      border-color: #3730a3;
      box-shadow: 0 2px 10px rgba(79, 70, 229, 0.25);
    }
  `
      : `
    background: #ffffff;
    color: #1e293b;
    border: 1px solid #cbd5e1;

    &:hover {
      background: #f8fafc;
      border-color: #94a3b8;
    }
  `}

  &:focus-visible {
    outline: 2px solid #2563eb;
    outline-offset: 2px;
  }
`;

const EntaxisContent = styled.div`
  flex: 1;
  min-height: 0;
  overflow-y: auto;
  overflow-x: hidden;
  padding: 0.45rem 1.25rem 1rem;
  border-top: 1px solid #e2e8f0;
`;

const NoEntaxisMessage = styled.div`
  text-align: center;
  padding: 2.5rem 1.5rem;
  color: #64748b;
  font-size: 1rem;
  background: #f8fafc;
  border-radius: 12px;
  border: 1px dashed #cbd5e1;
`;

const ProjectGroup = styled.div`
  margin-bottom: 1.5rem;
  border: 1px solid ${(props) => (props.isUnlinked ? '#fecaca' : '#e2e8f0')};
  border-radius: 12px;
  background: ${(props) => (props.isUnlinked ? '#fef2f2' : '#f8fafc')};
  overflow: visible;
  box-shadow: 0 1px 3px rgba(15, 23, 42, 0.04);
`;

const ProjectHeader = styled.div`
  background: ${(props) =>
    props.isUnlinked
      ? 'linear-gradient(135deg, #991b1b 0%, #b91c1c 100%)'
      : 'linear-gradient(135deg, #0f172a 0%, #1e293b 55%, #334155 100%)'};
  color: #f8fafc;
  padding: 0.9rem 1.25rem;
  font-weight: 600;
  font-size: 0.95rem;
  display: flex;
  align-items: center;
  gap: 0.5rem;
  letter-spacing: 0.02em;
`;

const EntaxisList = styled.div`
  padding: 0.65rem 1rem 0.75rem 0.75rem;
`;

const EntaxisItem = styled.div`
  background: ${(p) => (p.$highlighted
    ? 'linear-gradient(135deg, rgba(238, 242, 255, 0.98) 0%, rgba(255, 255, 255, 0.98) 100%)'
    : 'rgba(255, 255, 255, 0.96)')};
  border: 1.5px solid ${(p) => (p.$highlighted ? 'rgba(99, 102, 241, 0.65)' : 'rgba(226, 232, 240, 0.85)')};
  border-left: 4px solid ${(p) => (p.$highlighted ? '#4f46e5' : 'transparent')};
  border-radius: 12px;
  margin-bottom: 0.65rem;
  overflow: visible;
  position: relative;
  opacity: ${(props) => (props.isLocked ? 0.72 : 1)};
  box-shadow: ${(p) => (p.$highlighted
    ? '0 0 0 2px rgba(99, 102, 241, 0.2), 0 6px 20px rgba(79, 70, 229, 0.14)'
    : '0 1px 3px rgba(15, 23, 42, 0.05)')};
  cursor: pointer;
  transition: box-shadow 0.2s ease, border-color 0.2s ease, background 0.2s ease;

  &:hover {
    border-color: ${(p) => (p.$highlighted ? 'rgba(99, 102, 241, 0.75)' : 'rgba(165, 180, 252, 0.55)')};
    box-shadow: ${(p) => (p.$highlighted
      ? '0 0 0 2px rgba(99, 102, 241, 0.25), 0 8px 24px rgba(79, 70, 229, 0.18)'
      : '0 4px 12px rgba(99, 102, 241, 0.08)')};
  }
`;

const FocusBanner = styled.div`
  margin: 0 0 0.55rem;
  padding: 0.55rem 0.75rem;
  border-radius: 10px;
  background: #eff6ff;
  border: 1px solid #bfdbfe;
  color: #1e40af;
  font-size: 0.8rem;
  font-weight: 600;
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 0.5rem 0.75rem;
`;

const FocusBannerClear = styled.button`
  margin-left: auto;
  border: 1px solid #93c5fd;
  background: #fff;
  color: #1d4ed8;
  border-radius: 999px;
  padding: 0.2rem 0.65rem;
  font-size: 0.72rem;
  font-weight: 700;
  cursor: pointer;
  &:hover { background: #dbeafe; }
`;

const AmountBlock = styled.div`
  display: flex;
  flex-direction: column;
  align-items: flex-end;
  gap: 0.15rem;
  min-width: 7.5rem;
`;

const AmountCurrentLabel = styled.div`
  font-size: 0.62rem;
  font-weight: 700;
  letter-spacing: 0.06em;
  text-transform: uppercase;
  color: #64748b;
`;

const AmountDelta = styled.div`
  font-size: 0.68rem;
  font-weight: 700;
  color: ${(p) => (p.$negative ? '#b91c1c' : '#15803d')};
`;

const AmountInitial = styled.div`
  font-size: 0.68rem;
  font-weight: 600;
  color: #94a3b8;
`;

const DetailsToggle = styled.button`
  align-self: flex-start;
  margin-top: 0.1rem;
  padding: 0.2rem 0.5rem;
  border-radius: 999px;
  border: 1px solid #e2e8f0;
  background: #f8fafc;
  color: #475569;
  font-size: 0.68rem;
  font-weight: 650;
  font-family: inherit;
  cursor: pointer;
  &:hover {
    background: #f1f5f9;
    border-color: #cbd5e1;
  }
`;

const CardTopRightCluster = styled.div`
  position: absolute;
  top: 8px;
  right: 8px;
  display: flex;
  flex-direction: row;
  align-items: center;
  gap: 5px;
  z-index: 26;
`;

const LockIndicator = styled.div`
  position: relative;
  flex-shrink: 0;
  width: 26px;
  height: 26px;
  border-radius: 50%;
  background: ${(props) => (props.isLocked ? '#dc3545' : '#28a745')};
  color: white;
  display: flex;
  align-items: center;
  justify-content: center;
  font-size: 0.65rem;
  font-weight: bold;
  box-shadow: 0 1px 4px rgba(15, 23, 42, 0.15);
  border: 2px solid #ffffff;
`;

const CompactCardBody = styled.div`
  padding: 0.75rem 5.25rem 0.75rem 0.85rem;
  display: flex;
  gap: 0.85rem;
  align-items: flex-start;
`;

const CompactMain = styled.div`
  flex: 1;
  min-width: 0;
  display: flex;
  flex-direction: column;
  gap: 0.4rem;
`;

const CompactTitleRow = styled.div`
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 0.35rem 0.5rem;
`;

const TypeDot = styled.span`
  width: 6px;
  height: 6px;
  border-radius: 50%;
  background: ${(p) => (p.$main ? '#6366f1' : '#d97706')};
  flex-shrink: 0;
`;

const CompactLabel = styled.span`
  font-size: 0.72rem;
  font-weight: 700;
  color: #1e293b;
  text-transform: uppercase;
  letter-spacing: 0.04em;
`;

const MetaChip = styled.span`
  display: inline-flex;
  align-items: center;
  gap: 0.2rem;
  padding: 0.15rem 0.5rem;
  border-radius: 8px;
  font-size: 0.68rem;
  font-weight: 600;
  color: #475569;
  background: #f1f5f9;
  border: 1px solid #e2e8f0;
  max-width: 100%;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;

  ${(p) =>
    p.$accent &&
    `
    background: linear-gradient(105deg, rgba(238, 242, 255, 0.95) 0%, rgba(255, 255, 255, 0.6) 100%);
    border-color: rgba(165, 180, 252, 0.45);
    color: #312e81;
  `}

  ${(p) =>
    p.$green &&
    `
    background: #f0fdf4;
    border-color: #86efac;
    color: #15803d;
  `}

  ${(p) =>
    p.$warn &&
    `
    background: #fff7ed;
    border-color: #fdba74;
    color: #9a3412;
  `}

  ${(p) =>
    p.$clickable &&
    `
    cursor: pointer;
    &:hover {
      background: #e0e7ff;
      border-color: #a5b4fc;
      color: #4338ca;
    }
  `}
`;

const SubjectLine = styled.div`
  font-size: 0.85rem;
  font-weight: 600;
  color: #1e293b;
  line-height: 1.45;
  word-break: break-word;

  ${(p) =>
    p.$singleLine
      ? `
    display: block;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  `
      : p.$expanded
        ? `
    display: block;
    overflow: visible;
    white-space: pre-wrap;
  `
        : `
    display: -webkit-box;
    -webkit-line-clamp: ${p.$lineClamp || 2};
    -webkit-box-orient: vertical;
    overflow: hidden;
  `}
`;

const ExpandLinkButton = styled.button`
  align-self: flex-start;
  background: none;
  border: none;
  color: #2563eb;
  font-size: 0.78rem;
  font-weight: 600;
  cursor: pointer;
  padding: 0.15rem 0;
  text-decoration: underline;
  font-family: inherit;

  &:hover {
    color: #1d4ed8;
  }

  &:focus-visible {
    outline: 2px solid #2563eb;
    outline-offset: 2px;
    border-radius: 2px;
  }
`;

const MetaChipsRow = styled.div`
  display: flex;
  flex-wrap: wrap;
  gap: 0.3rem;
`;

const CompactAside = styled.div`
  display: flex;
  flex-direction: column;
  align-items: flex-end;
  gap: 0.4rem;
  flex-shrink: 0;
`;

const CumulativeAmount = styled.div`
  font-size: 1.05rem;
  font-weight: 800;
  color: #15803d;
  white-space: nowrap;
  letter-spacing: 0.01em;
`;

const CompactActions = styled.div`
  display: flex;
  align-items: center;
  gap: 0.35rem;
`;

const IconBtn = styled.button`
  padding: 0.35rem 0.55rem;
  border-radius: 8px;
  font-size: 0.68rem;
  font-weight: 600;
  cursor: pointer;
  font-family: inherit;
  transition: background 0.2s ease, border-color 0.2s ease, box-shadow 0.2s ease;
  white-space: nowrap;
  display: inline-flex;
  align-items: center;
  gap: 0.25rem;

  ${(p) =>
    p.$filesPrimary
      ? `
    background: linear-gradient(135deg, #4f46e5 0%, #4338ca 100%);
    color: #f8fafc;
    border: 1px solid #3730a3;
    box-shadow: 0 2px 8px rgba(67, 56, 202, 0.25);
    &:hover {
      background: linear-gradient(135deg, #6366f1 0%, #4f46e5 100%);
    }
  `
      : `
    background: #ffffff;
    color: #1e293b;
    border: 1px solid #cbd5e1;
    &:hover {
      background: #f8fafc;
      border-color: #94a3b8;
    }
  `}

  ${(p) =>
    p.$danger &&
    `
    background: #fef2f2;
    color: #991b1b;
    border-color: #fecaca;
    &:hover { background: #fee2e2; }
  `}

  &:disabled {
    opacity: 0.5;
    cursor: not-allowed;
  }
`;

const MenuWrap = styled.div`
  position: relative;
`;

const MenuTrigger = styled(IconBtn)`
  min-width: 32px;
  justify-content: center;
  padding: 0.35rem 0.45rem;
`;

const MenuDropdown = styled.div`
  position: fixed;
  min-width: 210px;
  max-width: min(280px, calc(100vw - 16px));
  background: #ffffff;
  border: 1px solid #e2e8f0;
  border-radius: 10px;
  box-shadow: 0 12px 32px rgba(15, 23, 42, 0.18);
  z-index: 10050;
  overflow: hidden;
`;

const MenuItem = styled.button`
  display: block;
  width: 100%;
  text-align: left;
  padding: 0.55rem 0.85rem;
  border: none;
  background: transparent;
  font-size: 0.78rem;
  font-weight: 600;
  color: #334155;
  cursor: pointer;
  font-family: inherit;

  &:hover {
    background: #f8fafc;
  }

  ${(p) =>
    p.$danger &&
    `
    color: #991b1b;
    &:hover { background: #fef2f2; }
  `}
`;

const ModsToggleRow = styled.div`
  padding: 0.45rem 0.85rem 0.6rem;
  border-top: 1px solid #e2e8f0;
  background: linear-gradient(180deg, #ffffff 0%, #eef2ff 100%);
`;

const ModsToggleButton = styled.button`
  width: 100%;
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 0.65rem;
  padding: 0.55rem 0.95rem;
  border-radius: 10px;
  font-size: 0.72rem;
  font-weight: 700;
  text-transform: uppercase;
  letter-spacing: 0.05em;
  cursor: pointer;
  font-family: inherit;
  transition: background 0.2s ease, border-color 0.2s ease, box-shadow 0.2s ease, color 0.2s ease;
  border: 1.5px solid ${(p) => (p.$open ? '#6366f1' : 'rgba(99, 102, 241, 0.45)')};
  background: ${(p) =>
    p.$open
      ? 'linear-gradient(135deg, #e0e7ff 0%, #c7d2fe 100%)'
      : 'linear-gradient(135deg, #eef2ff 0%, #e0e7ff 100%)'};
  color: ${(p) => (p.$open ? '#312e81' : '#3730a3')};
  box-shadow: ${(p) =>
    p.$open ? '0 3px 12px rgba(79, 70, 229, 0.18)' : '0 2px 8px rgba(99, 102, 241, 0.12)'};

  &:hover {
    border-color: #4f46e5;
    background: linear-gradient(135deg, #e0e7ff 0%, #c7d2fe 100%);
    box-shadow: 0 4px 14px rgba(79, 70, 229, 0.22);
  }

  &:focus-visible {
    outline: 2px solid #6366f1;
    outline-offset: 2px;
  }
`;

const ModsToggleLeft = styled.span`
  display: flex;
  align-items: center;
  gap: 0.5rem;
`;

const ModsToggleIcon = styled.span`
  font-size: 1rem;
  line-height: 1;
`;

const ModsCountBadge = styled.span`
  display: inline-flex;
  align-items: center;
  justify-content: center;
  min-width: 1.35rem;
  padding: 0.1rem 0.4rem;
  border-radius: 999px;
  background: #4f46e5;
  color: #ffffff;
  font-size: 0.68rem;
  font-weight: 800;
`;

const ModsToggleChevron = styled.span`
  font-size: 0.85rem;
  opacity: 0.85;
  flex-shrink: 0;
`;

const ModificationsPanel = styled.div`
  background: linear-gradient(180deg, #eef2ff 0%, #f8fafc 100%);
  border-top: 2px solid #c7d2fe;
  padding: 0.15rem 0 0.45rem;
  overflow: visible;
`;

const ModsSectionHeader = styled.h4`
  margin: 0;
  padding: 0.55rem 0.95rem 0.45rem;
  font-size: 0.7rem;
  font-weight: 800;
  text-transform: uppercase;
  letter-spacing: 0.08em;
  color: #4338ca;
  display: flex;
  align-items: center;
  gap: 0.5rem;

  &::before {
    content: '';
    width: 3px;
    height: 1.05rem;
    border-radius: 3px;
    background: linear-gradient(180deg, #6366f1 0%, #4f46e5 100%);
    flex-shrink: 0;
  }
`;

const ModTableRow = styled.div`
  display: grid;
  grid-template-columns: auto 1fr;
  gap: 0.65rem;
  margin: 0 0.65rem 0.55rem;
  padding: 0.7rem 0.8rem 0.65rem;
  font-size: 0.78rem;
  border: 1px solid rgba(99, 102, 241, 0.22);
  border-radius: 12px;
  background: #ffffff;
  box-shadow: 0 2px 10px rgba(79, 70, 229, 0.06);

  &:last-child {
    margin-bottom: 0.65rem;
  }
`;

const ModStepRail = styled.div`
  display: flex;
  flex-direction: column;
  align-items: center;
  padding-top: 0.05rem;
`;

const ModIndex = styled.span`
  display: inline-flex;
  align-items: center;
  justify-content: center;
  min-width: 1.85rem;
  height: 1.85rem;
  padding: 0 0.35rem;
  border-radius: 999px;
  background: linear-gradient(180deg, #6366f1 0%, #4f46e5 100%);
  color: #ffffff;
  font-size: 0.72rem;
  font-weight: 800;
  letter-spacing: 0.01em;
`;

const ModCardBody = styled.div`
  min-width: 0;
  display: flex;
  flex-direction: column;
  gap: 0.45rem;
`;

const ModCardHead = styled.div`
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 0.35rem 0.45rem;
`;

const ModCardTitle = styled.span`
  font-size: 0.82rem;
  font-weight: 800;
  color: #312e81;
`;

const ModAmountStrip = styled.div`
  display: flex;
  flex-wrap: wrap;
  align-items: baseline;
  gap: 0.35rem 0.65rem;
  padding: 0.45rem 0.6rem;
  border-radius: 10px;
  background: ${(p) => (p.$negative ? '#fef2f2' : '#f0fdf4')};
  border: 1px solid ${(p) => (p.$negative ? 'rgba(248, 113, 113, 0.35)' : 'rgba(74, 222, 128, 0.4)')};
`;

const ModAmountLabel = styled.span`
  font-size: 0.62rem;
  font-weight: 800;
  text-transform: uppercase;
  letter-spacing: 0.05em;
  color: #64748b;
`;

const ModAmountValue = styled.span`
  font-size: 0.88rem;
  font-weight: 800;
  color: #0f172a;
`;

const ModAmountDelta = styled.span`
  font-size: 0.75rem;
  font-weight: 700;
  color: ${(p) => (p.$negative ? '#b91c1c' : '#15803d')};
`;

const ModAmountFlow = styled.span`
  font-size: 0.72rem;
  color: #64748b;
`;

const ModRowFooter = styled.div`
  display: flex;
  flex-wrap: wrap;
  gap: 0.35rem;
`;

const ModFilesSection = styled.div`
  display: flex;
  flex-direction: column;
  gap: 0.35rem;
`;

const ModFilesSectionTitle = styled.div`
  font-size: 0.62rem;
  font-weight: 800;
  text-transform: uppercase;
  letter-spacing: 0.06em;
  color: #64748b;
`;

const ModFileBlock = styled.div`
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 0.5rem;
  padding: 0.4rem 0.55rem;
  background: #f8fafc;
  border: 1px solid #e2e8f0;
  border-radius: 8px;
`;

const ModFileLabel = styled.span`
  font-size: 0.72rem;
  font-weight: 650;
  color: #334155;
  flex: 1;
  min-width: 160px;
`;

const ModFileActions = styled.div`
  display: flex;
  gap: 0.3rem;
  align-items: center;
  flex-shrink: 0;
`;

const FileIconBtn = styled.button`
  width: 30px;
  height: 30px;
  border-radius: 50%;
  border: 1px solid #e2e8f0;
  background: #ffffff;
  color: #64748b;
  font-size: 0.85rem;
  line-height: 1;
  display: flex;
  align-items: center;
  justify-content: center;
  cursor: pointer;
  transition: background 0.18s, color 0.18s, border-color 0.18s, box-shadow 0.18s;
  flex-shrink: 0;
  &:hover { box-shadow: 0 2px 8px rgba(0, 0, 0, 0.1); }
`;

const ViewFileBtn = styled(FileIconBtn)`
  &:hover { background: #eef2ff; color: #6366f1; border-color: #c7d2fe; }
`;
const DownloadFileBtn = styled(FileIconBtn)`
  &:hover { background: #ecfdf5; color: #065f46; border-color: #a7f3d0; }
`;
const DeleteFileBtn = styled(FileIconBtn)`
  &:hover { background: #fee2e2; color: #ef4444; border-color: #fecaca; }
`;

const ModActionBtn = styled.button`
  padding: 0.35rem 0.7rem;
  border-radius: 8px;
  font-size: 0.72rem;
  font-weight: 650;
  cursor: pointer;
  font-family: inherit;
  white-space: nowrap;
  transition: background 0.15s ease;

  ${(p) =>
    p.$variant === 'edit' &&
    `
    background: #fff;
    color: #334155;
    border: 1px solid #cbd5e1;
    &:hover { background: #f8fafc; border-color: #94a3b8; }
  `}

  ${(p) =>
    p.$variant === 'modDelete' &&
    `
    background: #fff;
    color: #991b1b;
    border: 1px solid #fecaca;
    &:hover { background: #fef2f2; }
  `}

  ${(p) =>
    p.$variant === 'search' &&
    `
    background: #eef2ff;
    color: #3730a3;
    border: 1px solid #c7d2fe;
    &:hover { background: #e0e7ff; }
  `}
`;

const ModComment = styled(SubjectLine)`
  font-size: 0.8rem;
  font-weight: 500;
  color: #334155;
  min-width: 0;
`;

const EntaxisDetails = styled.div`
  font-size: 0.875rem;
  color: #64748b;
`;

const CommentsModalOverlay = styled.div`
  position: fixed;
  inset: 0;
  background: rgba(15, 23, 42, 0.5);
  backdrop-filter: blur(4px);
  display: flex;
  justify-content: center;
  align-items: center;
  z-index: 10000;
  padding: 1rem;
`;

const CommentsModalPanel = styled.div`
  background: rgba(255, 255, 255, 0.98);
  border-radius: 14px;
  padding: 1.75rem;
  max-width: 600px;
  width: 100%;
  max-height: 80vh;
  overflow: auto;
  box-shadow: 0 25px 50px -12px rgba(15, 23, 42, 0.28);
  border: 1px solid #e2e8f0;
`;

const CommentsModalHeader = styled.div`
  display: flex;
  justify-content: space-between;
  align-items: center;
  margin-bottom: 1rem;
  padding-bottom: 1rem;
  border-bottom: 1px solid #e2e8f0;
`;

const CommentsModalTitle = styled.h3`
  margin: 0;
  color: #1e293b;
  font-size: 1.1rem;
  font-weight: 700;
`;

const CommentsModalBody = styled.div`
  font-size: 0.95rem;
  line-height: 1.65;
  color: #334155;
  white-space: pre-wrap;
`;

const CommentsModalClose = styled.button`
  background: #ffffff;
  color: #475569;
  border: 1px solid #cbd5e1;
  padding: 0.5rem 1rem;
  border-radius: 8px;
  font-size: 0.8rem;
  font-weight: 600;
  cursor: pointer;
  text-transform: uppercase;
  letter-spacing: 0.03em;

  &:hover {
    background: #f8fafc;
    color: #0f172a;
  }
`;

const CommentsCallout = styled(EntaxisDetails)`
  margin-top: 0.8rem;
  padding: 0.65rem 0.85rem;
  background: #fffbeb;
  border: 1px solid #fde68a;
  border-left: 3px solid #f59e0b;
  border-radius: 8px;
  font-size: 0.875rem;
  line-height: 1.5;
`;

const CommentsCalloutLabel = styled.span`
  font-weight: 600;
  color: #92400e;
`;

const CommentsCalloutInner = styled.div`
  margin-top: 0.25rem;
  display: flex;
  flex-direction: column;
  gap: 0.2rem;
`;

const CommentsCalloutText = styled(SubjectLine)`
  font-size: 0.875rem;
  font-weight: 400;
  line-height: 1.5;
`;

const ProsklisiLinkText = styled.span`
  color: #2563eb;
  cursor: pointer;
  text-decoration: underline;
  margin-left: 0.5rem;
  font-weight: 600;

  &:hover {
    color: #1d4ed8;
  }

  &:focus-visible {
    outline: 2px solid #2563eb;
    outline-offset: 2px;
    border-radius: 2px;
  }
`;

const InlineTextButton = styled.button`
  background: #ffffff;
  color: #1e40af;
  border: 1px solid #cbd5e1;
  border-radius: 6px;
  padding: 0.2rem 0.55rem;
  font-size: 0.7rem;
  font-weight: 600;
  margin-left: 0.5rem;
  cursor: pointer;
  transition: background 0.2s ease, border-color 0.2s ease;

  &:hover {
    background: #eff6ff;
    border-color: #93c5fd;
  }
`;

const EmptyStateHint = styled.div`
  margin-top: 1rem;
  font-size: 0.875rem;
  color: #64748b;
`;

function useTextOverflow(ref, deps) {
  const [overflows, setOverflows] = useState(false);

  const measure = useCallback(() => {
    const el = ref.current;
    if (!el) {
      setOverflows(false);
      return;
    }
    const style = window.getComputedStyle(el);
    const singleLine =
      style.whiteSpace === 'nowrap' ||
      (style.textOverflow === 'ellipsis' && style.webkitLineClamp === 'none');
    setOverflows(
      singleLine
        ? el.scrollWidth > el.clientWidth + 1
        : el.scrollHeight > el.clientHeight + 1
    );
  }, deps);

  useLayoutEffect(() => {
    measure();
  }, [measure]);

  useEffect(() => {
    const el = ref.current;
    if (!el || typeof ResizeObserver === 'undefined') return undefined;
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, [measure]);

  return overflows;
}

function SeeMoreText({ text, modalTitle, lineClamp = 2, singleLine = false, TextComponent = SubjectLine, onOpen }) {
  const ref = useRef(null);
  const overflows = useTextOverflow(ref, [text, lineClamp, singleLine]);
  const value = String(text || '').trim();

  if (!value) return null;

  return (
    <>
      <TextComponent
        ref={ref}
        $expanded={false}
        $lineClamp={lineClamp}
        $singleLine={singleLine}
      >
        {value}
      </TextComponent>
      {overflows && (
        <ExpandLinkButton
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            onOpen({ title: modalTitle, text: value });
          }}
        >
          Δες περισσότερα
        </ExpandLinkButton>
      )}
    </>
  );
}

// ΧΕΙΡΟΚΙΝΗΤΗ ΔΙΟΡΘΩΣΗ - Καλέστε από Console: fixAllEntaxeis()
window.fixAllEntaxeis = async () => {
  const ipc = window.electronAPI;
  try {
    console.log('🔧 Loading all entaxeis...');
    const allEntaxeis = await ipc.invoke('load-all-entaxeis');
    console.log(`📋 Found ${allEntaxeis.length} entaxeis`);
    
    for (const entaxi of allEntaxeis) {
      console.log(`🔧 Fixing ${entaxi.entaxiId}...`);
      const result = await ipc.invoke('fix-entaxi-file-objects', entaxi.entaxiId);
      console.log(`  ${result.success ? '✅' : '❌'} ${result.message || result.error}`);
    }
    
    safeAlert('Όλες οι εντάξεις διορθώθηκαν! Ανανεώστε τη λίστα εντάξεων για να δείτε τις αλλαγές.');
  } catch (error) {
    console.error('Error:', error);
    safeAlert('Σφάλμα: ' + error.message);
  }
};

function EntaxisManager({ isOpen, keepAlive = false, onClose, onMinimize = null, onPresence = null, closeRequestId = 0, userRole, currentUser, projectFilter = null, selectedEntaxiId = null, prosklisiIdFilter = null, initialCreateProsklisiId = null, projects = [], catalogIndexEntries = null, onClearFocus = null, onDataChange, onCreateProjectFromEntaxi, onOpenSubproject, onOpenOrimanthi, proskliseis = [], handleOpenProsklisi, onViewFile, linkedNotesMap = {}, notes = [], onOpenNoteFromEntity, organizationName = '', appConfig = {}, appVersion = '' }) {
  const { showToast } = useToast();
  const canManageWorkflow = entaxiCatalog.showNewEntaxiButton(userRole);
  const [entaxeis, setEntaxeis] = useState([]);
  const [filteredEntaxeis, setFilteredEntaxeis] = useState([]);
  const [loading, setLoading] = useState(true);
  const [isFormOpen, setIsFormOpen] = useState(false);
  const [isModificationFormOpen, setIsModificationFormOpen] = useState(false);
  const [editingEntaxi, setEditingEntaxi] = useState(null);
  const [selectedEntaxiForMod, setSelectedEntaxiForMod] = useState(null);
  const [isExportDialogOpen, setIsExportDialogOpen] = useState(false);
  const [editingModification, setEditingModification] = useState(null);
  const [selectedModification, setSelectedModification] = useState(null);
  const [showAdvancedSearch, setShowAdvancedSearch] = useState(false);
  const [entaxisLocks, setEntaxisLocks] = useState({});
  const [fileViewerOpen, setFileViewerOpen] = useState(false);
  const [selectedEntaxiForViewer, setSelectedEntaxiForViewer] = useState(null);
  const [selectedDetailEntaxi, setSelectedDetailEntaxi] = useState(null);
  const [acceptanceSearchEntaxi, setAcceptanceSearchEntaxi] = useState(null);
  const [acceptanceSearchModification, setAcceptanceSearchModification] = useState(null);
  const [fileViewerCanManage, setFileViewerCanManage] = useState(false);
  const entaxeisRef = useRef([]);
  const entaxiLockHoldsRef = useRef({});
  const entaxisLockOwnersRef = useRef({});
  
  // Search state
  const [searchFilters, setSearchFilters] = useState({
    subject: '',
    fundingAuthority: '',
    minAmount: '',
    maxAmount: '',
    dateFrom: '',
    projectTitle: '',
    showUnlinkedOnly: false
  });
  const [acceptanceFilter, setAcceptanceFilter] = useState('');
  const [createProsklisiId, setCreateProsklisiId] = useState('');
  
  // Quick search state
  const [quickSearchTerm, setQuickSearchTerm] = useState('');

  const [expandedMods, setExpandedMods] = useState({});
  const [expandedDetails, setExpandedDetails] = useState({});
  const [menuContext, setMenuContext] = useState(null);
  const [textDetailModal, setTextDetailModal] = useState(null);
  const catalogDirtyRef = useRef(false);
  const suspendedRef = useRef(false);
  const appliedCreateProsklisiIdRef = useRef('');
  const handledCloseRequestRef = useRef(0);
  const focusScrollKeyRef = useRef(null);
  const focusedDetailOpenedRef = useRef(null);
  const listScrollRef = useRef(null);
  const savedListScroll = useRef(0);
  const shouldRestoreListScroll = useRef(false);
  const [listScrollRestoreTick, setListScrollRestoreTick] = useState(0);

  const captureListScroll = useCallback(() => {
    if (listScrollRef.current) {
      savedListScroll.current = listScrollRef.current.scrollTop;
    }
  }, []);

  const requestListScrollRestore = useCallback(() => {
    shouldRestoreListScroll.current = true;
    setListScrollRestoreTick((t) => t + 1);
  }, []);

  useEffect(() => {
    if (!menuContext) return undefined;
    const close = (e) => {
      if (e.target.closest('[data-entaxis-menu]')) return;
      setMenuContext(null);
    };
    document.addEventListener('mousedown', close);
    return () => document.removeEventListener('mousedown', close);
  }, [menuContext]);

  const openMenuAt = (event, context, preferDropUp = false) => {
    event.stopPropagation();
    const btn = event.currentTarget;
    const pos = computeMenuPosition(btn, preferDropUp);
    const same =
      menuContext &&
      menuContext.type === context.type &&
      menuContext.entaxi?.entaxiId === context.entaxi?.entaxiId;
    if (same) {
      setMenuContext(null);
      return;
    }
    setMenuContext({ ...pos, ...context });
  };

  const isModsExpanded = useCallback(
    (entaxiId, modCount) => {
      if (expandedMods[entaxiId] !== undefined) return expandedMods[entaxiId];
      return defaultModsExpanded(modCount);
    },
    [expandedMods]
  );

  const toggleModsExpanded = (entaxiId, modCount) => {
    setExpandedMods((prev) => ({
      ...prev,
      [entaxiId]: !isModsExpanded(entaxiId, modCount)
    }));
  };

  const isOwnLockName = (who) => {
    const name = String(who || '').trim();
    if (!name) return false;
    return name === (currentUser?.fullName || '')
      || name === (currentUser?.username || '');
  };

  const isEntaxiLockedByOther = (entaxiId) => {
    if (!entaxiId || !entaxisLocks[entaxiId]) return false;
    if (entaxiLockHoldsRef.current[entaxiId]?.size) return false;
    return !isOwnLockName(entaxisLockOwnersRef.current[entaxiId]);
  };

  const tryAcquireEntaxiLock = async (entaxi) => {
    const lockOwner = currentUser?.fullName || currentUser?.username || '';
    const lockStatus = await ipcRenderer.invoke('check-entity-lock', 'entaxeis', entaxi.entaxiId);
    if (lockStatus.locked) {
      const who = String(lockStatus.lockedBy || '').trim();
      if (who) entaxisLockOwnersRef.current[entaxi.entaxiId] = who;
      if (!isOwnLockName(who)) {
        showToast(`Η ένταξη είναι υπό επεξεργασία από ${who ? `«${who}»` : 'άλλον διαχειριστή'}.`, 'warning');
        return false;
      }
    }
    const lockResult = await ipcRenderer.invoke('create-entity-lock', 'entaxeis', entaxi.entaxiId, lockOwner);
    if (!lockResult.success) {
      const who = lockResult.lockedBy ? `«${lockResult.lockedBy}»` : 'άλλον χρήστη';
      showToast(`Δεν είναι δυνατή η επεξεργασία. Ανοιχτό από ${who}.`, 'warning');
      return false;
    }
    entaxisLockOwnersRef.current[entaxi.entaxiId] = lockOwner;
    setEntaxisLocks((prev) => ({ ...prev, [entaxi.entaxiId]: true }));
    return true;
  };

  const releaseEntaxiLock = (entaxiId) => {
    if (!entaxiId) return;
    ipcRenderer.invoke('remove-entity-lock', 'entaxeis', entaxiId)
      .then(() => {
        delete entaxisLockOwnersRef.current[entaxiId];
        setEntaxisLocks((prev) => ({ ...prev, [entaxiId]: false }));
      })
      .catch((err) => {
        console.error('Error removing lock:', err);
      });
  };

  const acquireEntaxiLockFor = async (entaxi, hold) => {
    if (!entaxi?.entaxiId || !hold) return false;
    if (!(await tryAcquireEntaxiLock(entaxi))) return false;
    const holds = entaxiLockHoldsRef.current[entaxi.entaxiId] || new Set();
    holds.add(hold);
    entaxiLockHoldsRef.current[entaxi.entaxiId] = holds;
    return true;
  };

  const releaseEntaxiLockHold = (entaxiId, hold) => {
    if (!entaxiId) return;
    const holds = entaxiLockHoldsRef.current[entaxiId];
    if (holds) {
      holds.delete(hold);
      if (holds.size > 0) return;
      delete entaxiLockHoldsRef.current[entaxiId];
    }
    releaseEntaxiLock(entaxiId);
  };

  const releaseAllEntaxiLocks = () => {
    const ids = new Set([
      ...Object.keys(entaxiLockHoldsRef.current),
      editingEntaxi?.entaxiId,
      selectedEntaxiForMod?.entaxiId,
      editingModification?.entaxiId,
      acceptanceSearchEntaxi?.entaxiId,
      selectedEntaxiForViewer?.entaxiId,
    ].filter(Boolean));
    entaxiLockHoldsRef.current = {};
    ids.forEach((id) => releaseEntaxiLock(id));
  };

  const handleNewModification = async (entaxi) => {
    setMenuContext(null);
    setSelectedDetailEntaxi(null);
    if (!(await acquireEntaxiLockFor(entaxi, 'mod'))) return;
    setSelectedEntaxiForMod(entaxi);
    setIsModificationFormOpen(true);
  };

  const handleEditEntaxi = async (entaxi) => {
    setMenuContext(null);
    setSelectedDetailEntaxi(null);
    if (!(await acquireEntaxiLockFor(entaxi, 'form'))) return;
    captureListScroll();
    setEditingEntaxi(entaxi);
    setIsFormOpen(true);
  };

  const openEntaxiDetail = (entaxi) => {
    setMenuContext(null);
    setSelectedDetailEntaxi(entaxi);
  };

  useEffect(() => {
    if (isOpen) {
      if (!suspendedRef.current) catalogDirtyRef.current = false;
      suspendedRef.current = false;
      loadEntaxeis();
      lockBodyScroll('entaxis');
    } else if (keepAlive) {
      suspendedRef.current = true;
    }
    return () => {
      unlockBodyScroll('entaxis');
    };
  }, [isOpen, keepAlive]);

  useEffect(() => {
    applyFilters();
  }, [entaxeis, searchFilters, projectFilter, quickSearchTerm, selectedEntaxiId, prosklisiIdFilter, acceptanceFilter]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (!isOpen) return;
    const id = String(initialCreateProsklisiId || '').trim();
    if (!id || appliedCreateProsklisiIdRef.current === id) return;
    appliedCreateProsklisiIdRef.current = id;
    setCreateProsklisiId(id);
    setEditingEntaxi(null);
    setSelectedDetailEntaxi(null);
    setIsFormOpen(true);
  }, [isOpen, initialCreateProsklisiId]);

  useEffect(() => {
    entaxeisRef.current = entaxeis;
  }, [entaxeis]);

  const refreshEntaxisLocks = useCallback(async (list) => {
    const source = Array.isArray(list) ? list : entaxeisRef.current;
    if (!source.length) return;
    try {
      const entries = await Promise.all(source.map(async (entaxi) => {
        try {
          const lockStatus = await ipcRenderer.invoke('check-entity-lock', 'entaxeis', entaxi.entaxiId);
          if (lockStatus.lockedBy) entaxisLockOwnersRef.current[entaxi.entaxiId] = lockStatus.lockedBy;
          else if (!lockStatus.locked) delete entaxisLockOwnersRef.current[entaxi.entaxiId];
          return [entaxi.entaxiId, lockStatus.locked || false];
        } catch {
          return [entaxi.entaxiId, false];
        }
      }));
      setEntaxisLocks(Object.fromEntries(entries));
    } catch (error) {
      console.error('Error loading entaxis locks:', error);
    }
  }, []);

  useEffect(() => {
    if (!isOpen) return undefined;

    let isActive = true;

    const checkLocks = async () => {
      if (!isActive) return;
      const currentEntaxeis = entaxeisRef.current;
      if (!currentEntaxeis.length) return;

      const BATCH_SIZE = 10;
      const batches = [];
      for (let i = 0; i < currentEntaxeis.length; i += BATCH_SIZE) {
        batches.push(currentEntaxeis.slice(i, i + BATCH_SIZE));
      }

      try {
        const batchResults = [];
        for (let batchIndex = 0; batchIndex < batches.length; batchIndex += 1) {
          if (!isActive) return;
          if (batchIndex > 0) {
            await new Promise((resolve) => setTimeout(resolve, 100));
          }
          const batchLocks = {};
          await Promise.all(batches[batchIndex].map(async (entaxi) => {
            try {
              const lockStatus = await ipcRenderer.invoke('check-entity-lock', 'entaxeis', entaxi.entaxiId);
              if (lockStatus.lockedBy) entaxisLockOwnersRef.current[entaxi.entaxiId] = lockStatus.lockedBy;
              else if (!lockStatus.locked) delete entaxisLockOwnersRef.current[entaxi.entaxiId];
              batchLocks[entaxi.entaxiId] = lockStatus.locked;
            } catch {
              batchLocks[entaxi.entaxiId] = false;
            }
          }));
          batchResults.push(batchLocks);
        }
        if (!isActive) return;
        const newLocks = Object.assign({}, ...batchResults);
        setEntaxisLocks((prevLocks) => {
          const hasChanges = Object.keys(newLocks).some((id) => newLocks[id] !== prevLocks[id]);
          return hasChanges ? newLocks : prevLocks;
        });
      } catch (error) {
        console.error('Error checking entaxi locks:', error);
      }
    };

    let intervalId = null;
    const timeoutId = setTimeout(() => {
      checkLocks();
      intervalId = setInterval(() => {
        if (isActive) checkLocks();
      }, 8000);
    }, 2000);

    return () => {
      isActive = false;
      clearTimeout(timeoutId);
      if (intervalId) clearInterval(intervalId);
    };
  }, [isOpen]);

  const loadEntaxeis = async ({ silent = false } = {}) => {
    try {
      if (!silent) setLoading(true);
      const loadedEntaxeis = await ipcRenderer.invoke('load-all-entaxeis');
      const next = loadedEntaxeis || [];
      entaxeisRef.current = next;
      setEntaxeis(next);
      setSelectedDetailEntaxi((prev) => {
        if (!prev) return null;
        return next.find((e) => e.entaxiId === prev.entaxiId) || null;
      });
      if (!silent) await refreshEntaxisLocks(next);
    } catch (error) {
      console.error('Error loading entaxeis:', error);
      entaxeisRef.current = [];
      setEntaxeis([]);
      setSelectedDetailEntaxi(null);
    } finally {
      if (!silent) setLoading(false);
    }
  };

  const applyFilters = () => {
    let filtered = [...entaxeis];

    if (selectedEntaxiId) {
      filtered = filtered.filter(entaxi => entaxi.entaxiId === selectedEntaxiId);
      setFilteredEntaxeis(filtered);
      return;
    }

    if (prosklisiIdFilter) {
      filtered = filtered.filter((entaxi) => entaxi.prosklisiId === prosklisiIdFilter);
    }

    // Project filter (if provided)
    if (projectFilter) {
      filtered = filtered.filter((entaxi) =>
        entaxiCatalog.entaxiLinksProjectTitle(entaxi, projectFilter)
      );
    }

    if (quickSearchTerm) {
      filtered = filtered.filter((entaxi) => entaxiCatalog.entaxiMatchesQuickSearch(entaxi, quickSearchTerm));
    }

    // Search filters
    if (searchFilters.subject) {
      filtered = filtered.filter(entaxi => 
        containsSearchTerm(entaxi.subject, searchFilters.subject)
      );
    }

    if (searchFilters.fundingAuthority) {
      filtered = filtered.filter(entaxi => 
        containsSearchTerm(entaxi.fundingAuthority, searchFilters.fundingAuthority)
      );
    }

    if (searchFilters.projectTitle) {
      filtered = filtered.filter(entaxi => 
        containsSearchTerm(entaxiCatalog.formatEntaxiProjectTitles(entaxi), searchFilters.projectTitle)
          || containsSearchTerm(entaxi.projectTitle, searchFilters.projectTitle)
      );
    }

    // Φίλτρα ποσού με βάση το τρέχον σύνολο (μετά τις τροποποιήσεις)
    if (searchFilters.minAmount) {
      const minAmount = parseGreekAmountString(searchFilters.minAmount);
      if (Number.isFinite(minAmount)) {
        filtered = filtered.filter((entaxi) => getEntaxiCurrentTotal(entaxi) >= minAmount);
      }
    }

    if (searchFilters.maxAmount) {
      const maxAmount = parseGreekAmountString(searchFilters.maxAmount);
      if (Number.isFinite(maxAmount)) {
        filtered = filtered.filter((entaxi) => getEntaxiCurrentTotal(entaxi) <= maxAmount);
      }
    }

    // Date filters
    if (searchFilters.dateFrom) {
      const fromDate = new Date(searchFilters.dateFrom);
      filtered = filtered.filter(entaxi => {
        const entaxiDate = new Date(entaxi.documentDate);
        return entaxiDate >= fromDate;
      });
    }

    // Unlinked entaxeis filter
    if (searchFilters.showUnlinkedOnly) {
      filtered = filtered.filter((entaxi) => entaxiCatalog.isEntaxiUnlinked(entaxi));
    }

    if (acceptanceFilter === 'no_acceptance') {
      filtered = filtered.filter((entaxi) => !entaxiHasStoredAcceptance(entaxi));
    } else if (acceptanceFilter === 'ready_project') {
      filtered = filtered.filter((entaxi) => entaxiReadyForSubproject(entaxi));
    } else if (acceptanceFilter === 'mod_no_acceptance') {
      filtered = filtered.filter((entaxi) => entaxiHasModificationWithoutAcceptance(entaxi));
    }

    setFilteredEntaxeis(filtered);
  };

  const handleSearchChange = (field, value) => {
    setSearchFilters(prev => ({
      ...prev,
      [field]: value
    }));
  };

  const clearFilters = () => {
    setSearchFilters({
      subject: '',
      fundingAuthority: '',
      minAmount: '',
      maxAmount: '',
      dateFrom: '',
      projectTitle: '',
      showUnlinkedOnly: false
    });
    setQuickSearchTerm('');
    setAcceptanceFilter('');
  };

  // Συνάρτηση για κλείσιμο του modal με καθαρισμό φίλτρων
  const markCatalogDirty = () => {
    catalogDirtyRef.current = true;
  };

  const describeSession = () => {
    const formOpen = isFormOpen || isModificationFormOpen || fileViewerOpen;
    if (isFormOpen) {
      const subject = String(editingEntaxi?.subject || '').trim();
      return {
        editing: !!editingEntaxi?.entaxiId,
        formOpen: true,
        hint: subject ? `Επεξεργασία: ${truncateText(subject, 60)}` : 'Νέα ένταξη',
      };
    }
    if (isModificationFormOpen) {
      const subject = String(selectedEntaxiForMod?.subject || '').trim();
      return { editing: true, formOpen: true, hint: subject ? `Τροποποίηση: ${truncateText(subject, 60)}` : 'Τροποποίηση ένταξης' };
    }
    if (fileViewerOpen) {
      const subject = String(selectedEntaxiForViewer?.subject || '').trim();
      return { editing: false, formOpen: true, hint: subject ? `Αρχεία: ${truncateText(subject, 60)}` : 'Αρχεία ένταξης' };
    }
    if (selectedDetailEntaxi?.subject) {
      return { editing: false, formOpen: false, hint: truncateText(selectedDetailEntaxi.subject, 60) };
    }
    const search = String(quickSearchTerm || '').trim();
    if (search) return { editing: false, formOpen: false, hint: `Αναζήτηση: ${truncateText(search, 40)}` };
    return { editing: false, formOpen, hint: '' };
  };

  const handleMinimize = () => {
    setMenuContext(null);
    if (typeof onMinimize !== 'function') return false;
    return onMinimize(describeSession()) !== false;
  };

  const handleClose = () => {
    releaseAllEntaxiLocks();
    setFileViewerOpen(false);
    setSelectedEntaxiForViewer(null);
    setFileViewerCanManage(false);
    clearFilters();
    setSelectedDetailEntaxi(null);
    setAcceptanceSearchEntaxi(null);
    const dataChanged = catalogDirtyRef.current;
    catalogDirtyRef.current = false;
    onClose(dataChanged);
  };

  const handleCloseRef = useRef(handleClose);
  handleCloseRef.current = handleClose;

  useEffect(() => {
    if (typeof onPresence !== 'function') return;
    onPresence(describeSession());
  });

  useEffect(() => {
    if (!closeRequestId) return;
    if (handledCloseRequestRef.current === closeRequestId) return;
    handledCloseRequestRef.current = closeRequestId;
    handleCloseRef.current();
  }, [closeRequestId]);

  const getActiveFiltersCount = () => {
    const searchCount = Object.entries(searchFilters).filter(([key, value]) => {
      if (key === 'showUnlinkedOnly') {
        return value === true;
      }
      return value !== '';
    }).length;
    return searchCount + (acceptanceFilter ? 1 : 0);
  };

  const toggleAcceptanceFilter = (value) => {
    setAcceptanceFilter((prev) => (prev === value ? '' : value));
  };

  const bytesToBase64 = (bytes) => {
    const chunk = 0x8000;
    let binary = '';
    for (let i = 0; i < bytes.length; i += chunk) {
      binary += String.fromCharCode(...bytes.subarray(i, i + chunk));
    }
    return btoa(binary);
  };

  const handleSaveEntaxi = async (entaxiData, mailIntent) => {
    try {
      const result = await ipcRenderer.invoke('save-entaxi', entaxiData);
      if (result && result.success === false) {
        showToast('Σφάλμα αποθήκευσης ένταξης: ' + (result.error || 'άγνωστο σφάλμα'), 'error');
        return;
      }
      const savedId = editingEntaxi?.entaxiId || entaxiData?.entaxiId;
      if (mailIntent && savedId) {
        showToast('Η ένταξη αποθηκεύτηκε. Ετοιμάζεται το email…', 'info');
        const stored = await ipcRenderer.invoke('load-entaxi-data', savedId);
        const source = stored && stored.entaxiId ? stored : { ...entaxiData, entaxiId: savedId };
        const prosklisi = (proskliseis || []).find((item) => item.prosklisiId === source.prosklisiId);
        const report = await exportEntaxiDetailReport({
          entaxi: source,
          proskliseis,
          linkedNotesMap,
          notes,
          appConfig,
          appVersion,
          organizationName,
          returnBytes: true
        });
        if (!report?.success || !report.buffer) {
          showToast('Η ένταξη αποθηκεύτηκε. Η αναφορά δεν δημιουργήθηκε και το email δεν έφυγε.', 'warning');
        } else {
          const sent = await ipcRenderer.invoke('send-entaxi-mail', {
            entaxiId: savedId,
            prosklisiTitle: prosklisi?.title || '',
            reportBase64: bytesToBase64(report.buffer),
            setAsDefault: !!mailIntent.setAsDefault,
            recipient: {
              kind: mailIntent.kind,
              username: mailIntent.username,
              email: mailIntent.email
            }
          });
          if (!sent?.success) {
            showToast(`Η ένταξη αποθηκεύτηκε. Το email δεν έφυγε: ${sent?.error || 'άγνωστο σφάλμα'}`, 'warning');
          } else if (sent.missingDecision && sent.missingDecision.length) {
            showToast('Η ένταξη στάλθηκε. Κάποιο αρχείο απόφασης δεν βρέθηκε και δεν επισυνάφθηκε.', 'warning');
          } else {
            showToast('Η ένταξη αποθηκεύτηκε και στάλθηκε.', 'success');
          }
        }
      }
      setIsFormOpen(false);
      setEditingEntaxi(null);
      setCreateProsklisiId('');
      requestListScrollRestore();
      releaseEntaxiLockHold(savedId, 'form');
      markCatalogDirty();
      await loadEntaxeis({ silent: true });
      if (onDataChange) onDataChange();
    } catch (error) {
      console.error('Error saving entaxi:', error);
      showToast('Σφάλμα αποθήκευσης ένταξης: ' + error.message, 'error');
    }
  };

  const handleSaveModification = async (modificationData, mailIntent) => {
    try {
      const result = await ipcRenderer.invoke('save-modification', selectedEntaxiForMod.entaxiId, modificationData);
      if (result && result.success === false) {
        showToast('Σφάλμα αποθήκευσης τροποποίησης: ' + (result.error || 'άγνωστο σφάλμα'), 'error');
        return;
      }
      const savedId = selectedEntaxiForMod?.entaxiId;
      if (mailIntent && savedId) {
        showToast('Η τροποποίηση αποθηκεύτηκε. Ετοιμάζεται το email…', 'info');
        const stored = await ipcRenderer.invoke('load-entaxi-data', savedId);
        const source = stored && stored.entaxiId ? stored : null;
        if (!source) {
          showToast('Η τροποποίηση αποθηκεύτηκε. Η αναφορά δεν δημιουργήθηκε και το email δεν έφυγε.', 'warning');
        } else {
          const prosklisi = (proskliseis || []).find((item) => item.prosklisiId === source.prosklisiId);
          const report = await exportEntaxiDetailReport({
            entaxi: source,
            proskliseis,
            linkedNotesMap,
            notes,
            appConfig,
            appVersion,
            organizationName,
            returnBytes: true
          });
          if (!report?.success || !report.buffer) {
            showToast('Η τροποποίηση αποθηκεύτηκε. Η αναφορά δεν δημιουργήθηκε και το email δεν έφυγε.', 'warning');
          } else {
            const sent = await ipcRenderer.invoke('send-entaxi-mail', {
              entaxiId: savedId,
              modificationId: modificationData.modificationId,
              prosklisiTitle: prosklisi?.title || '',
              reportBase64: bytesToBase64(report.buffer),
              setAsDefault: !!mailIntent.setAsDefault,
              recipient: {
                kind: mailIntent.kind,
                username: mailIntent.username,
                email: mailIntent.email
              },
              changeText: mailIntent.changeText
            });
            if (!sent?.success) {
              showToast(`Η τροποποίηση αποθηκεύτηκε. Το email δεν έφυγε: ${sent?.error || 'άγνωστο σφάλμα'}`, 'warning');
            } else if ((sent.missingDecision && sent.missingDecision.length) || sent.missingModification) {
              showToast('Η τροποποίηση στάλθηκε. Κάποιο αρχείο δεν βρέθηκε και δεν επισυνάφθηκε.', 'warning');
            } else {
              showToast('Η τροποποίηση αποθηκεύτηκε και στάλθηκε.', 'success');
            }
          }
        }
      }
      setIsModificationFormOpen(false);
      setSelectedEntaxiForMod(null);
      releaseEntaxiLockHold(savedId, 'mod');
      markCatalogDirty();
      await loadEntaxeis({ silent: true });
      if (onDataChange) onDataChange();
    } catch (error) {
      console.error('Error saving modification:', error);
      showToast('Σφάλμα αποθήκευσης τροποποίησης: ' + error.message, 'error');
    }
  };

  const assertEntaxiUnlockedForDelete = async (entaxiId) => {
    const lockStatus = await ipcRenderer.invoke('check-entity-lock', 'entaxeis', entaxiId);
    if (!lockStatus?.locked) return true;
    if (isOwnLockName(lockStatus.lockedBy) || entaxiLockHoldsRef.current[entaxiId]?.size) {
      showToast('Κλείστε πρώτα την επεξεργασία πριν διαγράψετε.', 'warning');
      return false;
    }
    showToast(
      `Η ένταξη είναι υπό επεξεργασία από ${lockStatus.lockedBy ? `«${lockStatus.lockedBy}»` : 'άλλον διαχειριστή'}.`,
      'warning'
    );
    return false;
  };

  const handleDeleteEntaxi = async (entaxiId) => {
    const decision = entaxiCatalog.evaluateEntaxiDelete(entaxiId);
    if (!decision.ok) return;
    if (!(await assertEntaxiUnlockedForDelete(entaxiId))) return;
    if (await showConfirm({ title: 'Διαγραφή Ένταξης', message: 'Είστε σίγουροι ότι θέλετε να διαγράψετε αυτή την ένταξη;', detail: 'Η ενέργεια είναι μη αναστρέψιμη.', confirmLabel: 'Διαγραφή', icon: '🗑' })) {
      try {
        const result = await ipcRenderer.invoke('delete-entaxi', entaxiId);
        if (result && result.success === false) {
          showToast('Σφάλμα διαγραφής ένταξης: ' + (result.error || 'άγνωστο σφάλμα'), 'error');
          return;
        }
        setSelectedDetailEntaxi((prev) => (prev?.entaxiId === entaxiId ? null : prev));
        markCatalogDirty();
        await loadEntaxeis({ silent: true });
        if (onDataChange) {
          onDataChange();
        }
      } catch (error) {
        console.error('Error deleting entaxi:', error);
        showToast('Σφάλμα διαγραφής ένταξης: ' + error.message, 'error');
      }
    }
  };

  const handleViewFile = async (entaxiId, fileName) => {
    try {
      // Handle both string and object fileName
      const actualFileName = typeof fileName === 'string' ? fileName : fileName.fileName;
      console.log('Viewing file:', { entaxiId, actualFileName, originalFileName: fileName });
      
      // Use the same method as proskliseis - direct file opening
      await ipcRenderer.invoke('view-entaxi-file', entaxiId, actualFileName, true);
    } catch (error) {
      console.error('Error viewing file:', error);
      showToast('Σφάλμα κατά την προβολή του αρχείου: ' + error.message, 'error');
    }
  };

  const handleOpenFileViewer = async (entaxi) => {
    if (canManageWorkflow) {
      const got = await acquireEntaxiLockFor(entaxi, 'files');
      setFileViewerCanManage(got);
    } else {
      setFileViewerCanManage(false);
    }
    setSelectedEntaxiForViewer(entaxi);
    setFileViewerOpen(true);
  };

  const handleCloseFileViewer = () => {
    const id = selectedEntaxiForViewer?.entaxiId;
    setFileViewerOpen(false);
    setSelectedEntaxiForViewer(null);
    setFileViewerCanManage(false);
    releaseEntaxiLockHold(id, 'files');
  };

  const handleOpenAcceptanceSearch = async (entaxi, modification = null) => {
    if (!(await acquireEntaxiLockFor(entaxi, 'search'))) return;
    setAcceptanceSearchEntaxi(entaxi);
    setAcceptanceSearchModification(modification || null);
  };

  const handleCloseAcceptanceSearch = () => {
    const id = acceptanceSearchEntaxi?.entaxiId;
    setAcceptanceSearchEntaxi(null);
    setAcceptanceSearchModification(null);
    releaseEntaxiLockHold(id, 'search');
  };

  const handoffCreateProjectFromEntaxi = (row) => {
    releaseAllEntaxiLocks();
    setFileViewerOpen(false);
    setSelectedEntaxiForViewer(null);
    setFileViewerCanManage(false);
    setAcceptanceSearchEntaxi(null);
    setAcceptanceSearchModification(null);
    if (onCreateProjectFromEntaxi) onCreateProjectFromEntaxi(row);
  };

  const handleDownloadFile = async (entaxiId, fileName) => {
    try {
      // Handle both string and object fileName
      const actualFileName = typeof fileName === 'string' ? fileName : fileName.fileName;
      const result = await ipcRenderer.invoke('download-entaxi-file', entaxiId, actualFileName, true);
      
      if (result.success) {
        showToast('Το αρχείο λήφθηκε επιτυχώς!', 'success');
      } else if (result.error !== 'Download cancelled') {
        showToast('Σφάλμα κατά τη λήψη του αρχείου: ' + result.error, 'error');
      }
    } catch (error) {
      console.error('Error downloading file:', error);
      showToast('Σφάλμα κατά τη λήψη του αρχείου: ' + error.message, 'error');
    }
  };

  const handleDeleteFile = async (entaxiId, fileName, isModification = false) => {
    if (isEntaxiLockedByOther(entaxiId)) {
      showToast('Η ένταξη είναι υπό επεξεργασία από άλλον διαχειριστή.', 'warning');
      return;
    }
    try {
      const lockStatus = await ipcRenderer.invoke('check-entity-lock', 'entaxeis', entaxiId);
      if (lockStatus?.locked && !isOwnLockName(lockStatus.lockedBy) && !entaxiLockHoldsRef.current[entaxiId]?.size) {
        showToast(
          `Η ένταξη είναι υπό επεξεργασία από ${lockStatus.lockedBy ? `«${lockStatus.lockedBy}»` : 'άλλον διαχειριστή'}.`,
          'warning'
        );
        return;
      }
    } catch (_e) {
      /* ο έλεγχος λουκέτου απέτυχε — συνεχίζουμε με την επιβεβαίωση */
    }
    // Handle both string and object fileName
    let actualFileName;
    if (typeof fileName === 'string') {
      actualFileName = fileName;
    } else if (fileName && typeof fileName === 'object') {
      console.log('⚠️ fileName is object, fixing entaxi first...');
      // Fix the entaxi JSON first
      const fixResult = await ipcRenderer.invoke('fix-entaxi-file-objects', entaxiId);
      console.log('🔧 Fix result:', fixResult);
      
      // Reload entaxeis to get the fixed data
      await loadEntaxeis({ silent: true });
      
      // Extract filename from object for display
      actualFileName = fileName.fileName || fileName.name || path.basename(fileName.filePath || '');
      showToast('Τα δεδομένα διορθώθηκαν. Παρακαλώ πατήστε Διαγραφή ξανά.', 'info');
      return;
    } else {
      console.error('Invalid fileName:', fileName);
      showToast('Σφάλμα: Μη έγκυρο όνομα αρχείου', 'error');
      return;
    }
    
    console.log('🗑️ DELETE FILE REQUEST:', {
      entaxiId,
      fileName,
      actualFileName,
      isModification,
      fileNameType: typeof fileName
    });
    
    if (await showConfirm({ title: 'Διαγραφή Αρχείου', message: `Είστε σίγουροι ότι θέλετε να διαγράψετε το αρχείο "${actualFileName}";`, confirmLabel: 'Διαγραφή', icon: '🗑' })) {
      try {
        console.log('📤 Sending delete request to backend...');
        const result = await ipcRenderer.invoke('delete-entaxi-file', entaxiId, actualFileName, isModification);
        console.log('📥 Delete result:', result);
        
        if (result.success) {
          console.log('✅ Delete successful, reloading entaxeis...');
          markCatalogDirty();
          await loadEntaxeis({ silent: true }); // Reload to update UI
          console.log('✅ Entaxeis reloaded');
          showToast('Το αρχείο διαγράφηκε επιτυχώς!', 'success');
        } else {
          console.error('Delete failed:', result.error);
          showToast('Σφάλμα κατά τη διαγραφή του αρχείου: ' + result.error, 'error');
        }
      } catch (error) {
        console.error('Error deleting file:', error);
        showToast('Σφάλμα κατά τη διαγραφή του αρχείου: ' + error.message, 'error');
      }
    }
  };

  const handleEditModification = async (modification, parentEntaxi) => {
    setMenuContext(null);
    setSelectedDetailEntaxi(null);
    if (!(await acquireEntaxiLockFor(parentEntaxi, 'mod'))) return;
    setEditingModification({
      ...modification,
      entaxiId: parentEntaxi.entaxiId,
      subject: parentEntaxi.subject,
      fundingAuthority: parentEntaxi.fundingAuthority,
      initialAmount: parentEntaxi.initialAmount,
      modifications: parentEntaxi.modifications || []
    });
  };

  const handleDeleteModification = async (entaxiId, modificationId) => {
    if (!(await assertEntaxiUnlockedForDelete(entaxiId))) return;
    if (await showConfirm({ title: 'Διαγραφή Τροποποίησης', message: 'Είστε σίγουροι ότι θέλετε να διαγράψετε αυτή την τροποποίηση;', confirmLabel: 'Διαγραφή', icon: '🗑' })) {
      try {
        const result = await ipcRenderer.invoke('delete-entaxi-modification', entaxiId, modificationId);
        if (result && result.success === false) {
          showToast('Σφάλμα διαγραφής τροποποίησης: ' + (result.error || 'άγνωστο σφάλμα'), 'error');
          return;
        }
        markCatalogDirty();
        await loadEntaxeis({ silent: true });
        if (onDataChange) onDataChange();
        showToast('Η τροποποίηση διαγράφηκε επιτυχώς', 'success');
      } catch (error) {
        console.error('Error deleting modification:', error);
        showToast('Σφάλμα διαγραφής τροποποίησης: ' + error.message, 'error');
      }
    }
  };

  const handleSaveModificationEdit = async (modificationData) => {
    try {
      const result = await ipcRenderer.invoke('update-entaxi-modification', modificationData);
      if (result && result.success === false) {
        showToast('Σφάλμα ενημέρωσης τροποποίησης: ' + (result.error || 'άγνωστο σφάλμα'), 'error');
        return;
      }
      const savedId = editingModification?.entaxiId;
      setEditingModification(null);
      setIsModificationFormOpen(false);
      releaseEntaxiLockHold(savedId, 'mod');
      markCatalogDirty();
      await loadEntaxeis({ silent: true });
      if (onDataChange) onDataChange();
    } catch (error) {
      console.error('Error updating modification:', error);
      showToast('Σφάλμα ενημέρωσης τροποποίησης: ' + error.message, 'error');
    }
  };

  const formatDate = (dateString) => formatDateEl(dateString, '-');

  const getProsklisiTitle = (prosklisiId) => {
    const prosklisi = proskliseis.find(p => p.prosklisiId === prosklisiId);
    return prosklisi ? prosklisi.title : 'Άγνωστη πρόσκληση';
  };

  const hasFocusContext = Boolean(selectedEntaxiId || projectFilter || prosklisiIdFilter);

  const focusBannerText = (() => {
    if (selectedEntaxiId) {
      const focused = entaxeis.find((e) => e.entaxiId === selectedEntaxiId);
      const subject = focused?.subject ? truncateText(focused.subject, 72) : 'συγκεκριμένη ένταξη';
      return `Εμφάνιση εστιασμένης ένταξης: ${subject}`;
    }
    if (prosklisiIdFilter) {
      return `Εμφάνιση εντάξεων της πρόσκλησης: ${truncateText(getProsklisiTitle(prosklisiIdFilter), 72)}`;
    }
    if (projectFilter) {
      return `Εμφάνιση εντάξεων του έργου: ${truncateText(projectFilter, 72)}`;
    }
    return '';
  })();

  const handleClearFocus = () => {
    if (typeof onClearFocus === 'function') {
      onClearFocus();
      return;
    }
    clearFilters();
  };

  useEffect(() => {
    if (!isOpen) {
      if (!keepAlive) {
        focusScrollKeyRef.current = null;
        focusedDetailOpenedRef.current = null;
      }
      return;
    }
    if (!selectedEntaxiId || loading) return;
    const key = `id:${selectedEntaxiId}`;
    if (focusScrollKeyRef.current === key) return;
    const el = document.querySelector(`[data-entaxi-id="${selectedEntaxiId}"]`);
    if (!el) return;
    el.scrollIntoView({ behavior: 'smooth', block: 'center' });
    focusScrollKeyRef.current = key;
  }, [isOpen, keepAlive, selectedEntaxiId, loading, filteredEntaxeis]);

  useEffect(() => {
    if (!isOpen) return;
    if (!selectedEntaxiId || loading) return;
    if (focusedDetailOpenedRef.current === selectedEntaxiId) return;
    const found = entaxeis.find((e) => e.entaxiId === selectedEntaxiId);
    if (!found) return;
    setSelectedDetailEntaxi(found);
    focusedDetailOpenedRef.current = selectedEntaxiId;
  }, [isOpen, selectedEntaxiId, loading, entaxeis]);

  useEffect(() => {
    if (!shouldRestoreListScroll.current || isFormOpen) return undefined;
    const el = listScrollRef.current;
    if (!el) return undefined;
    const y = savedListScroll.current;
    const apply = () => { el.scrollTop = y; };
    apply();
    const t1 = setTimeout(apply, 50);
    const t2 = setTimeout(apply, 200);
    const t3 = setTimeout(() => {
      apply();
      shouldRestoreListScroll.current = false;
    }, 420);
    return () => {
      clearTimeout(t1);
      clearTimeout(t2);
      clearTimeout(t3);
    };
  }, [isFormOpen, listScrollRestoreTick, loading, filteredEntaxeis.length]);

  // Group filtered entaxeis by project
  const groupedEntaxeis = entaxiCatalog.groupEntaxeisByProjectTitle(filteredEntaxeis, projectFilter);

  if (!isOpen && !keepAlive) return null;

  return (
    <EntaxisOverlay
      data-testid="entaxeis-window"
      style={!isOpen ? { display: 'none' } : undefined}
      onClick={(e) => e.target === e.currentTarget && handleClose()}
    >
      <EntaxisContainer $fill={!!selectedDetailEntaxi}>
        <EntaxisTopSection>
        <Header>
          <Title>Εντάξεις Έργων</Title>
          <HeaderActions>
            {typeof onMinimize === 'function' && isOpen ? (
              <WindowMinimizeControl testId="ent-window-minimize" owner="entaxi" onClick={handleMinimize} />
            ) : null}
            <CloseButton type="button" data-testid="ent-window-close" onClick={handleClose}>Κλείσιμο</CloseButton>
          </HeaderActions>
        </Header>

        <ActionsBar>
          {canManageWorkflow && (
            <ActionButton
              type="button"
              primary
              data-testid="btn-ent-new"
              onClick={() => {
                captureListScroll();
                setSelectedDetailEntaxi(null);
                setEditingEntaxi(null);
                setIsFormOpen(true);
              }}
            >
              Νέα Ένταξη
            </ActionButton>
          )}
          <ExportButton type="button" onClick={() => setIsExportDialogOpen(true)}>
            Εξαγωγή σε Excel
          </ExportButton>
          <QuickSearchInput
            type="text"
            placeholder="Γρήγορη αναζήτηση τίτλου ένταξης..."
            value={quickSearchTerm}
            onChange={(e) => setQuickSearchTerm(e.target.value)}
          />
          <ToolbarToggleButton
            type="button"
            $active={showAdvancedSearch}
            onClick={() => setShowAdvancedSearch(!showAdvancedSearch)}
          >
            {showAdvancedSearch ? 'Απόκρυψη φίλτρων' : 'Προηγμένα φίλτρα'}
          </ToolbarToggleButton>
          <ToolbarToggleButton
            type="button"
            data-testid="ent-filter-no-acceptance"
            $active={acceptanceFilter === 'no_acceptance'}
            onClick={() => toggleAcceptanceFilter('no_acceptance')}
            title="Εντάξεις χωρίς αποδοχή χρηματοδότησης"
          >
            Χωρίς αποδοχή
          </ToolbarToggleButton>
          <ToolbarToggleButton
            type="button"
            data-testid="ent-filter-ready-project"
            $active={acceptanceFilter === 'ready_project'}
            onClick={() => toggleAcceptanceFilter('ready_project')}
            title="Έχει αποδοχή αλλά δεν έχει ακόμα υποέργο"
          >
            Έτοιμη για υποέργο
          </ToolbarToggleButton>
          <ToolbarToggleButton
            type="button"
            data-testid="ent-filter-mod-no-acceptance"
            $active={acceptanceFilter === 'mod_no_acceptance'}
            onClick={() => toggleAcceptanceFilter('mod_no_acceptance')}
            title="Τροποποίηση χωρίς αποδοχή"
          >
            Τροπ. χωρίς αποδοχή
          </ToolbarToggleButton>
        </ActionsBar>

        {hasFocusContext && focusBannerText && (
          <FocusBanner>
            <span>{focusBannerText}</span>
            <FocusBannerClear type="button" onClick={handleClearFocus}>
              Εμφάνιση όλων
            </FocusBannerClear>
          </FocusBanner>
        )}

        {/* Στατιστικά - Εμφανίζονται πάντα */}
        <SearchStats>
          <div className="stats-section">
            <div className="stat-item">
              <span className="stat-icon">📊</span>
              <span className="stat-label">Συνολικά:</span>
              <span className="stat-number">{entaxeis.length}</span>
            </div>
            <div className="stat-item">
              <span className="stat-icon">🔗</span>
              <span className="stat-label">Συσχετισμένες:</span>
              <span className="stat-number">{entaxeis.filter((e) => !entaxiCatalog.isEntaxiUnlinked(e)).length}</span>
            </div>
            <div className="stat-item">
              <span className="stat-icon">❌</span>
              <span className="stat-label">Μη συσχετισμένες:</span>
              <span className="stat-number">{entaxeis.filter((e) => entaxiCatalog.isEntaxiUnlinked(e)).length}</span>
            </div>
            <div className="stat-item">
              <span className="stat-icon">📅</span>
              <span className="stat-label">{new Date().getFullYear()}:</span>
              <span className="stat-number">{entaxeis.filter(e => {
                if (!e.documentDate) return false;
                const entaxiYear = new Date(e.documentDate).getFullYear();
                return entaxiYear === new Date().getFullYear();
              }).length}</span>
            </div>
          </div>
          <div>
            {getActiveFiltersCount() > 0 && (
              <div className="filters-badge">
                <span className="filter-icon">🔧</span>
                <span>Φίλτρα: {getActiveFiltersCount()}</span>
              </div>
            )}
          </div>
        </SearchStats>

        {showAdvancedSearch && (
          <SearchBar>
            <SearchRow>
              <SearchInput
                type="text"
                placeholder="Αναζήτηση κατά θέμα..."
                value={searchFilters.subject}
                onChange={(e) => handleSearchChange('subject', e.target.value)}
              />
              <SearchInput
                type="text"
                placeholder="Αναζήτηση κατά φορέα χρηματοδότησης..."
                value={searchFilters.fundingAuthority}
                onChange={(e) => handleSearchChange('fundingAuthority', e.target.value)}
              />
              <SearchInput
                type="text"
                placeholder="Αναζήτηση κατά τίτλο έργου..."
                value={searchFilters.projectTitle}
                onChange={(e) => handleSearchChange('projectTitle', e.target.value)}
              />
            </SearchRow>
            
            <SearchRow>
              <SearchInput
                type="text"
                placeholder="Ελάχιστο τρέχον ποσό (€)..."
                value={searchFilters.minAmount}
                onChange={(e) => handleSearchChange('minAmount', e.target.value)}
              />
              <SearchInput
                type="text"
                placeholder="Μέγιστο τρέχον ποσό (€)..."
                value={searchFilters.maxAmount}
                onChange={(e) => handleSearchChange('maxAmount', e.target.value)}
              />
              <DateInput
                type="date"
                placeholder="Από ημερομηνία..."
                value={searchFilters.dateFrom}
                onChange={(e) => handleSearchChange('dateFrom', e.target.value)}
              />
              <SearchButton type="button" onClick={() => applyFilters()}>
                Αναζήτηση
              </SearchButton>
              <ClearButton type="button" onClick={clearFilters}>
                Καθαρισμός
              </ClearButton>
            </SearchRow>

            <SearchRow>
              <CheckboxContainer 
                onClick={() => handleSearchChange('showUnlinkedOnly', !searchFilters.showUnlinkedOnly)}
              >
                <input
                  type="checkbox"
                  checked={searchFilters.showUnlinkedOnly}
                  onChange={(e) => handleSearchChange('showUnlinkedOnly', e.target.checked)}
                />
                <label>Εμφάνιση μόνο εντάξεων χωρίς συσχέτιση με έργο</label>
              </CheckboxContainer>
            </SearchRow>
          </SearchBar>
        )}
        </EntaxisTopSection>

        <EntaxisContent ref={listScrollRef}>
          {loading ? (
            <NoEntaxisMessage>
              Φόρτωση εντάξεων...
            </NoEntaxisMessage>
          ) : filteredEntaxeis.length === 0 || Object.keys(groupedEntaxeis).length === 0 ? (
            <NoEntaxisMessage>
              {projectFilter 
                ? `Δεν βρέθηκαν εντάξεις για το έργο "${projectFilter}".`
                : "Δεν βρέθηκαν εντάξεις έργων."
              }
              {canManageWorkflow && !projectFilter && (
                <EmptyStateHint>
                  Πατήστε "Νέα Ένταξη" για να προσθέσετε την πρώτη ένταξη.
                </EmptyStateHint>
              )}
            </NoEntaxisMessage>
          ) : (
            Object.entries(groupedEntaxeis)
              .sort(([a], [b]) => {
                // Ταξινόμηση: οι μη συσχετισμένες εντάξεις πρώτα
                const aIsUnlinked = a === entaxiCatalog.UNLINKED_GROUP_TITLE;
                const bIsUnlinked = b === entaxiCatalog.UNLINKED_GROUP_TITLE;
                if (aIsUnlinked && !bIsUnlinked) return -1;
                if (!aIsUnlinked && bIsUnlinked) return 1;
                return a.localeCompare(b);
              })
              .map(([projectTitle, projectEntaxeis]) => {
                const isUnlinked = projectTitle === entaxiCatalog.UNLINKED_GROUP_TITLE;
                return (
                  <ProjectGroup key={projectTitle} isUnlinked={isUnlinked}>
                    <ProjectHeader isUnlinked={isUnlinked}>{projectTitle}</ProjectHeader>
                <EntaxisList>
                  {projectEntaxeis.map((entaxi) => {
                    const modCount = entaxi.modifications?.length || 0;
                    const modsOpen = modCount > 0 && isModsExpanded(entaxi.entaxiId, modCount);
                    const detailsOpen = !!expandedDetails[entaxi.entaxiId];
                    const entaxiLinkedNotes = getEntityLinkedNotes(linkedNotesMap, entaxi.entaxiId);
                    const isHighlighted = selectedEntaxiId === entaxi.entaxiId;
                    const currentTotal = getEntaxiCurrentTotal(entaxi);
                    const initialTotal = parseGreekAmountString(entaxi.initialAmount);
                    const amountDelta = currentTotal - initialTotal;
                    const hasSecondaryDetails = Boolean(
                      (entaxi.comments && entaxi.comments.trim() !== '') || entaxi.prosklisiId
                    );
                    return (
                    <EntaxisItem
                      key={entaxi.entaxiId}
                      data-entaxi-id={entaxi.entaxiId}
                      data-testid={`ent-card-${entaxi.entaxiId}`}
                      isLocked={entaxisLocks[entaxi.entaxiId]}
                      $highlighted={isHighlighted}
                      title="Άνοιγμα λεπτομερειών ένταξης"
                      onClick={() => openEntaxiDetail(entaxi)}
                    >
                      <CardTopRightCluster>
                        <LockIndicator isLocked={entaxisLocks[entaxi.entaxiId]}>
                          {entaxisLocks[entaxi.entaxiId] ? '🔒' : '🔓'}
                        </LockIndicator>
                        {entaxiLinkedNotes.length > 0 && (
                          <LinkedNoteSticker
                            links={entaxiLinkedNotes}
                            onOpenNote={onOpenNoteFromEntity}
                            placement="inline"
                          />
                        )}
                      </CardTopRightCluster>

                      <CompactCardBody>
                        <CompactMain>
                          <CompactTitleRow>
                            <TypeDot $main />
                            <CompactLabel>Ένταξη</CompactLabel>
                            <MetaChip title="Ημερομηνία έγγραφου">{formatDate(entaxi.documentDate)}</MetaChip>
                          </CompactTitleRow>

                          <SeeMoreText
                            text={entaxi.subject}
                            modalTitle="Θέμα Ένταξης"
                            lineClamp={2}
                            onOpen={setTextDetailModal}
                          />

                          <MetaChipsRow>
                            {entaxi.fundingAuthority && (
                              <MetaChip $accent title={entaxi.fundingAuthority}>
                                {truncateText(entaxi.fundingAuthority, 42)}
                              </MetaChip>
                            )}
                            {entaxiCatalog.getEntaxiLinkedProjects(entaxi).length > 1 && (
                              <MetaChip title={entaxiCatalog.formatEntaxiProjectTitles(entaxi)}>
                                {entaxiCatalog.getEntaxiLinkedProjects(entaxi).length} έργα
                              </MetaChip>
                            )}
                            {entaxi.endDate && (
                              <MetaChip title="Λήξη πράξης">Λήξη {formatDate(entaxi.endDate)}</MetaChip>
                            )}
                            {entaxiHasStoredAcceptance(entaxi) ? (
                              <MetaChip $green data-testid={`ent-card-acceptance-${entaxi.entaxiId}`}>
                                Με αποδοχή
                              </MetaChip>
                            ) : (
                              <MetaChip data-testid={`ent-card-acceptance-${entaxi.entaxiId}`}>
                                Χωρίς αποδοχή
                              </MetaChip>
                            )}
                            {entaxiHasModificationWithoutAcceptance(entaxi) ? (
                              <MetaChip title="Υπάρχει τροποποίηση χωρίς αποδοχή">
                                Τροπ. χωρίς αποδοχή
                              </MetaChip>
                            ) : null}
                          </MetaChipsRow>

                          {hasSecondaryDetails && (
                            <DetailsToggle
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                setExpandedDetails((prev) => ({
                                  ...prev,
                                  [entaxi.entaxiId]: !prev[entaxi.entaxiId]
                                }));
                              }}
                            >
                              {detailsOpen ? 'Λιγότερα στοιχεία' : 'Περισσότερα στοιχεία'}
                            </DetailsToggle>
                          )}

                          {detailsOpen && entaxi.comments && entaxi.comments.trim() !== '' && (
                            <CommentsCallout style={{ marginTop: '0.25rem', padding: '0.45rem 0.6rem' }}>
                              <CommentsCalloutLabel>Σχόλια:</CommentsCalloutLabel>
                              <CommentsCalloutInner>
                                <SeeMoreText
                                  text={entaxi.comments}
                                  modalTitle="Σχόλια Ένταξης"
                                  lineClamp={3}
                                  TextComponent={CommentsCalloutText}
                                  onOpen={setTextDetailModal}
                                />
                              </CommentsCalloutInner>
                            </CommentsCallout>
                          )}

                          {detailsOpen && entaxi.prosklisiId && (
                            <EntaxisDetails style={{ marginTop: '0.15rem', fontSize: '0.75rem' }}>
                              Πρόσκληση:
                              <ProsklisiLinkText
                                role="button"
                                tabIndex={0}
                                onKeyDown={(e) => {
                                  if (e.key === 'Enter' || e.key === ' ') {
                                    e.preventDefault();
                                    e.currentTarget.click();
                                  }
                                }}
                                onClick={(e) => {
                                  e.stopPropagation();
                                  if (handleOpenProsklisi) {
                                    handleOpenProsklisi(entaxi.prosklisiId);
                                  }
                                }}
                              >
                                {truncateText(getProsklisiTitle(entaxi.prosklisiId), 48)}
                              </ProsklisiLinkText>
                            </EntaxisDetails>
                          )}
                        </CompactMain>

                        <CompactAside>
                          <AmountBlock>
                            <AmountCurrentLabel>Τρέχον σύνολο</AmountCurrentLabel>
                            <CumulativeAmount title="Τρέχον σύνολο μετά τις τροποποιήσεις">
                              {formatEntaxiAmount(currentTotal)} €
                            </CumulativeAmount>
                            {Math.abs(amountDelta) > 0.001 && (
                              <AmountDelta $negative={amountDelta < 0} title="Μεταβολή από το αρχικό">
                                {formatEntaxiAmountDelta(amountDelta)} €
                              </AmountDelta>
                            )}
                            <AmountInitial title="Αρχικό ποσό ένταξης">
                              Αρχικό: {formatEntaxiAmount(initialTotal)} €
                            </AmountInitial>
                          </AmountBlock>
                          <CompactActions onClick={(e) => e.stopPropagation()}>
                            <IconBtn type="button" $filesPrimary onClick={() => handleOpenFileViewer(entaxi)} title="Προβολή αρχείων">
                              Αρχεία
                            </IconBtn>
                            {canManageWorkflow && !isEntaxiLockedByOther(entaxi.entaxiId) && (
                              <IconBtn
                                type="button"
                                data-testid={`ent-card-acceptance-search-${entaxi.entaxiId}`}
                                title={entaxiHasStoredAcceptance(entaxi) ? 'Νέος έλεγχος αποδοχής' : 'Έλεγχος αποδοχής Δ.Σ.'}
                                onClick={() => handleOpenAcceptanceSearch(entaxi)}
                              >
                                {entaxiHasStoredAcceptance(entaxi) ? 'Νέος έλεγχος' : 'Έλεγχος αποδοχής'}
                              </IconBtn>
                            )}
                            {canManageWorkflow && entaxiReadyForSubproject(entaxi) && !isEntaxiLockedByOther(entaxi.entaxiId) && (
                              <IconBtn
                                type="button"
                                data-testid={`ent-card-create-project-${entaxi.entaxiId}`}
                                title="Δημιουργία υποέργου από την αποδοχή"
                                onClick={() => handoffCreateProjectFromEntaxi(entaxi)}
                              >
                                Δημιουργία υποέργου
                              </IconBtn>
                            )}
                            {canManageWorkflow && (
                              <MenuWrap>
                                <MenuTrigger
                                  type="button"
                                  title="Ενέργειες"
                                  onClick={(e) => openMenuAt(e, { type: 'main', entaxi })}
                                >
                                  ⋯
                                </MenuTrigger>
                              </MenuWrap>
                            )}
                          </CompactActions>
                        </CompactAside>
                      </CompactCardBody>

                      {modCount > 0 && (
                        <ModsToggleRow>
                          <ModsToggleButton
                            type="button"
                            $open={modsOpen}
                            aria-expanded={modsOpen}
                            title={modsOpen ? 'Απόκρυψη τροποποιήσεων' : 'Εμφάνιση τροποποιήσεων'}
                            onClick={(e) => {
                              e.stopPropagation();
                              toggleModsExpanded(entaxi.entaxiId, modCount);
                            }}
                          >
                            <ModsToggleLeft>
                              <ModsToggleIcon aria-hidden>📋</ModsToggleIcon>
                              <span>
                                {modsOpen ? 'Απόκρυψη τροποποιήσεων' : 'Προβολή τροποποιήσεων'}
                              </span>
                              <ModsCountBadge>{modCount}</ModsCountBadge>
                            </ModsToggleLeft>
                            <ModsToggleChevron aria-hidden>{modsOpen ? '▲' : '▼'}</ModsToggleChevron>
                          </ModsToggleButton>
                        </ModsToggleRow>
                      )}

                      {modsOpen && modCount > 0 && (
                        <ModificationsPanel onClick={(e) => e.stopPropagation()}>
                          <ModsSectionHeader>Τροποποιήσεις ένταξης</ModsSectionHeader>
                          {entaxi.modifications.map((mod, index) => {
                            const modComment = mod.comments?.trim() || '';
                            const amountFlow = getModificationAmountFlowEntry(entaxi, index);
                            const hasModPdf = !!resolveEntaxiFileName(mod.modificationPDF);
                            const approvalFiles = persistAcceptance.collectApprovalFileNames(mod);
                            const hasApprovalPdf = approvalFiles.length > 0;
                            const hasStoredModAcceptance = persistAcceptance.recordHasStoredAcceptance(mod);
                            const hasAnyFile = hasModPdf || hasApprovalPdf;
                            const stepLabel = `${index + 1}η`;

                            const renderFileBlock = (label, fileRef) => {
                              const fileName = resolveEntaxiFileName(fileRef);
                              if (!fileName) return null;
                              return (
                                <ModFileBlock key={`${label}-${fileName}`}>
                                  <ModFileLabel>{label} — {fileName}</ModFileLabel>
                                  <ModFileActions>
                                    <ViewFileBtn
                                      title="Προβολή"
                                      onClick={() => handleViewFile(entaxi.entaxiId, fileRef)}
                                    >
                                      👁
                                    </ViewFileBtn>
                                    <DownloadFileBtn
                                      title="Λήψη"
                                      onClick={() => handleDownloadFile(entaxi.entaxiId, fileRef)}
                                    >
                                      ⬇
                                    </DownloadFileBtn>
                                    {canManageWorkflow && !isEntaxiLockedByOther(entaxi.entaxiId) && (
                                      <DeleteFileBtn
                                        title="Διαγραφή"
                                        data-testid={`mod-file-delete-${fileName}`}
                                        onClick={() => handleDeleteFile(entaxi.entaxiId, fileRef, true)}
                                      >
                                        ✕
                                      </DeleteFileBtn>
                                    )}
                                  </ModFileActions>
                                </ModFileBlock>
                              );
                            };

                            return (
                              <ModTableRow key={mod.modificationId || index}>
                                <ModStepRail>
                                  <ModIndex>{stepLabel}</ModIndex>
                                </ModStepRail>
                                <ModCardBody>
                                  <ModCardHead>
                                    <ModCardTitle>τροποποίηση</ModCardTitle>
                                    <MetaChip title="Ημερομηνία τροποποίησης">{formatDate(mod.date)}</MetaChip>
                                    {hasStoredModAcceptance ? (
                                      <MetaChip $green>Με αποδοχή</MetaChip>
                                    ) : (
                                      <MetaChip $warn>Χωρίς αποδοχή</MetaChip>
                                    )}
                                  </ModCardHead>

                                  {modComment ? (
                                    <SeeMoreText
                                      text={modComment}
                                      modalTitle={`${index + 1}η Τροποποίηση — Σχόλια`}
                                      lineClamp={3}
                                      TextComponent={ModComment}
                                      onOpen={setTextDetailModal}
                                    />
                                  ) : (
                                    <span style={{ color: '#94a3b8', fontSize: '0.78rem' }}>Χωρίς σχόλιο</span>
                                  )}

                                  {amountFlow.kind === 'absolute' ? (
                                    <ModAmountStrip $negative={amountFlow.delta < 0}>
                                      <ModAmountLabel>Νέο σύνολο</ModAmountLabel>
                                      <ModAmountValue>{formatEntaxiAmount(amountFlow.newTotal)} €</ModAmountValue>
                                      <ModAmountFlow>
                                        από {formatEntaxiAmount(amountFlow.previousTotal)} €
                                      </ModAmountFlow>
                                      <ModAmountDelta $negative={amountFlow.delta < 0}>
                                        {formatEntaxiAmountDelta(amountFlow.delta)} €
                                      </ModAmountDelta>
                                    </ModAmountStrip>
                                  ) : (
                                    <ModAmountStrip>
                                      <ModAmountLabel>Ποσό</ModAmountLabel>
                                      <ModAmountFlow>Χωρίς αλλαγή ποσού</ModAmountFlow>
                                    </ModAmountStrip>
                                  )}

                                  {hasAnyFile && (
                                    <ModFilesSection>
                                      <ModFilesSectionTitle>Αρχεία τροποποίησης</ModFilesSectionTitle>
                                      {renderFileBlock('Αρχείο τροποποίησης', mod.modificationPDF)}
                                      {approvalFiles.map((name) => renderFileBlock('Αρχείο αποδοχής χρηματοδότησης', name))}
                                    </ModFilesSection>
                                  )}

                                  {canManageWorkflow && (
                                    <ModRowFooter>
                                      <ModActionBtn
                                        type="button"
                                        $variant="search"
                                        data-testid={`ent-mod-acceptance-search-${mod.modificationId || index + 1}`}
                                        disabled={isEntaxiLockedByOther(entaxi.entaxiId)}
                                        onClick={() => handleOpenAcceptanceSearch(entaxi, mod)}
                                      >
                                        {hasStoredModAcceptance
                                          ? 'Νέος έλεγχος αποδοχής'
                                          : 'Έλεγχος αποδοχής τροποποίησης'}
                                      </ModActionBtn>
                                      <ModActionBtn
                                        type="button"
                                        $variant="edit"
                                        onClick={() => handleEditModification(mod, entaxi)}
                                      >
                                        Επεξεργασία
                                      </ModActionBtn>
                                      <ModActionBtn
                                        type="button"
                                        $variant="modDelete"
                                        onClick={() => handleDeleteModification(entaxi.entaxiId, mod.modificationId)}
                                      >
                                        Διαγραφή
                                      </ModActionBtn>
                                    </ModRowFooter>
                                  )}
                                </ModCardBody>
                              </ModTableRow>
                            );
                          })}
                        </ModificationsPanel>
                      )}
                    </EntaxisItem>
                    );
                  })}
                </EntaxisList>
              </ProjectGroup>
                );
              })
          )}
        </EntaxisContent>

        {/* Entaxi Form Modal */}
        <EntaxisForm
          isOpen={isFormOpen}
          suspended={!isOpen}
          onMinimize={handleMinimize}
          onClose={() => {
            const id = editingEntaxi?.entaxiId;
            const fromInvitation = !!createProsklisiId;
            setIsFormOpen(false);
            setEditingEntaxi(null);
            setCreateProsklisiId('');
            requestListScrollRestore();
            releaseEntaxiLockHold(id, 'form');
            if (fromInvitation) handleClose();
          }}
          onSave={handleSaveEntaxi}
          editingEntaxi={editingEntaxi}
          catalogProskliseis={proskliseis}
          catalogProjects={projects}
          catalogIndexEntries={catalogIndexEntries}
          presetProsklisiId={createProsklisiId}
        />

        {/* Modification Form Modal */}
        <ModificationForm
          isOpen={isModificationFormOpen}
          suspended={!isOpen}
          onMinimize={handleMinimize}
          onClose={() => {
            const id = selectedEntaxiForMod?.entaxiId;
            setIsModificationFormOpen(false);
            setSelectedEntaxiForMod(null);
            releaseEntaxiLockHold(id, 'mod');
          }}
          onSave={handleSaveModification}
          entaxi={selectedEntaxiForMod}
        />

        {/* Modification Edit Modal */}
        {editingModification && (
          <ModificationForm
            isOpen={!!editingModification}
            suspended={!isOpen}
            onMinimize={handleMinimize}
            onClose={() => {
              const entaxiId = editingModification?.entaxiId;
              setEditingModification(null);
              releaseEntaxiLockHold(entaxiId, 'mod');
            }}
            onSave={handleSaveModificationEdit}
            entaxi={editingModification}
            isEditMode={true}
          />
        )}

        {/* Export Dialog Modal */}
        <EntaxisExportDialog
          isOpen={isExportDialogOpen}
          onClose={() => setIsExportDialogOpen(false)}
          entaxeis={filteredEntaxeis}
          totalEntaxeis={entaxeis.length}
          organizationName={organizationName}
        />

        {/* Comments Modal (τροποποίηση) */}
        {selectedModification && (
          <CommentsModalOverlay onClick={() => setSelectedModification(null)}>
            <CommentsModalPanel onClick={(e) => e.stopPropagation()}>
              <CommentsModalHeader>
                <CommentsModalTitle>Σχόλια Τροποποίησης</CommentsModalTitle>
                <CommentsModalClose type="button" onClick={() => setSelectedModification(null)}>
                  Κλείσιμο
                </CommentsModalClose>
              </CommentsModalHeader>
              <CommentsModalBody>
                {selectedModification.comments || 'Δεν υπάρχουν σχόλια για αυτή την τροποποίηση.'}
              </CommentsModalBody>
            </CommentsModalPanel>
          </CommentsModalOverlay>
        )}

        {/* Πλήρες κείμενο (θέμα / σχόλια ένταξης) */}
        {textDetailModal && (
          <CommentsModalOverlay onClick={() => setTextDetailModal(null)}>
            <CommentsModalPanel onClick={(e) => e.stopPropagation()}>
              <CommentsModalHeader>
                <CommentsModalTitle>{textDetailModal.title}</CommentsModalTitle>
                <CommentsModalClose type="button" onClick={() => setTextDetailModal(null)}>
                  Κλείσιμο
                </CommentsModalClose>
              </CommentsModalHeader>
              <CommentsModalBody>{textDetailModal.text}</CommentsModalBody>
            </CommentsModalPanel>
          </CommentsModalOverlay>
        )}

        {selectedDetailEntaxi && (
          <EntaxiDetailModal
            entaxi={selectedDetailEntaxi}
            onMinimize={handleMinimize}
            onClose={() => {
              if (selectedEntaxiId && selectedDetailEntaxi.entaxiId === selectedEntaxiId) {
                handleClose();
                return;
              }
              setSelectedDetailEntaxi(null);
            }}
            onEdit={handleEditEntaxi}
            onNewModification={handleNewModification}
            onOpenFiles={handleOpenFileViewer}
            onSearchAcceptance={handleOpenAcceptanceSearch}
            onSearchModificationAcceptance={handleOpenAcceptanceSearch}
            onCreateProjectFromEntaxi={(row) => {
              handoffCreateProjectFromEntaxi(row || selectedDetailEntaxi);
            }}
            onOpenProsklisi={handleOpenProsklisi
              ? (prosklisiId) => { handleOpenProsklisi(prosklisiId); }
              : null}
            onOpenNote={onOpenNoteFromEntity}
            onOpenSubproject={onOpenSubproject}
            onOpenOrimanthi={onOpenOrimanthi}
            canManageWorkflow={canManageWorkflow}
            isLocked={isEntaxiLockedByOther(selectedDetailEntaxi.entaxiId)}
            projects={projects}
            proskliseis={proskliseis}
            linkedNotesMap={linkedNotesMap}
            notes={notes}
            appConfig={appConfig}
            appVersion={appVersion}
            organizationName={organizationName}
            onMailRecorded={async (mailDispatches) => {
              const id = selectedDetailEntaxi?.entaxiId;
              if (id) {
                setSelectedDetailEntaxi((prev) => (prev && prev.entaxiId === id ? { ...prev, mailDispatches } : prev));
                setEntaxeis((prev) => prev.map((row) => (
                  row.entaxiId === id ? { ...row, mailDispatches } : row
                )));
              }
              await loadEntaxeis({ silent: true });
            }}
            blockEscape={!isOpen || fileViewerOpen || !!acceptanceSearchEntaxi}
          />
        )}

        {acceptanceSearchEntaxi ? (
          <EntaxiAcceptanceSearchModal
            entaxi={acceptanceSearchEntaxi}
            modification={acceptanceSearchModification}
            organizationName={organizationName}
            onClose={handleCloseAcceptanceSearch}
            onAttached={(updated) => {
              markCatalogDirty();
              if (updated) {
                setAcceptanceSearchEntaxi(updated);
                setAcceptanceSearchModification((prevMod) => {
                  if (!prevMod?.modificationId) return prevMod;
                  return (updated.modifications || []).find((row) => (
                    row.modificationId === prevMod.modificationId
                  )) || prevMod;
                });
                setSelectedDetailEntaxi(updated);
                setEntaxeis((prev) => prev.map((e) => (
                  e.entaxiId === updated.entaxiId ? { ...e, ...updated } : e
                )));
              }
              if (onDataChange) onDataChange();
            }}
            onCreateProject={(updated) => {
              handoffCreateProjectFromEntaxi(updated || acceptanceSearchEntaxi);
            }}
          />
        ) : null}
      </EntaxisContainer>

      {isOpen && menuContext &&
        createPortal(
          <MenuDropdown
            data-entaxis-menu="true"
            style={{ top: menuContext.top, left: menuContext.left }}
            onMouseDown={(e) => e.stopPropagation()}
          >
            {menuContext.type === 'main' && menuContext.entaxi && (
              <>
                <MenuItem type="button" onClick={() => handleNewModification(menuContext.entaxi)}>
                  ⚡ Νέα τροποποίηση
                </MenuItem>
                <MenuItem type="button" onClick={() => handleEditEntaxi(menuContext.entaxi)}>
                  ✏️ Επεξεργασία ένταξης
                </MenuItem>
                <MenuItem
                  type="button"
                  $danger
                  onClick={() => {
                    setMenuContext(null);
                    handleDeleteEntaxi(menuContext.entaxi.entaxiId);
                  }}
                >
                  🗑️ Διαγραφή ένταξης
                </MenuItem>
              </>
            )}
          </MenuDropdown>,
          document.body
        )}

      {/* File Viewer Modal */}
      {fileViewerOpen && (
        <EntaxisFileViewer
          isOpen={fileViewerOpen}
          onClose={handleCloseFileViewer}
          onMinimize={handleMinimize}
          entaxi={selectedEntaxiForViewer}
          userRole={userRole}
          canManageFiles={fileViewerCanManage}
          onEntaxiUpdated={(updated) => {
            if (!updated?.entaxiId) return;
            markCatalogDirty();
            setSelectedEntaxiForViewer(updated);
            setSelectedDetailEntaxi((prev) => (
              prev?.entaxiId === updated.entaxiId ? { ...prev, ...updated } : prev
            ));
            setEntaxeis((prev) => prev.map((row) => (
              row.entaxiId === updated.entaxiId ? { ...row, ...updated } : row
            )));
            if (onDataChange) onDataChange();
          }}
        />
      )}
    </EntaxisOverlay>
  );
}

export default EntaxisManager;
