import React, { useState, useEffect, useRef } from 'react';
import { createPortal } from 'react-dom';
import styled, { keyframes } from 'styled-components';
import { showConfirm } from '../utils/confirmModal';
import { useToast } from './ToastProvider';
import { formatDateTimeEl } from '../utils/dateFormat';
import backupCatalog from '../../app/core/backupCatalog';

const ipcRenderer = window.electronAPI;

const BACKUP_TYPE_LABELS = {
  full: 'Πλήρες',
  manual: 'Χειροκίνητο',
  safety: 'Ασφαλείας',
};

const fmtBytes = (n) => {
  if (!n && n !== 0) return '—';
  if (n < 1024) return `${n} B`;
  if (n < 1024 * 1024) return `${(n / 1024).toFixed(0)} KB`;
  if (n < 1024 * 1024 * 1024) return `${(n / 1024 / 1024).toFixed(1)} MB`;
  return `${(n / 1024 / 1024 / 1024).toFixed(2)} GB`;
};

const fmtTime = (sec) => {
  const s = Math.max(0, Math.floor(sec));
  const m = Math.floor(s / 60);
  const r = s % 60;
  return m > 0 ? `${m}′ ${r}″` : `${r}″`;
};

const ModalOverlay = styled.div`
  position: fixed;
  top: 0;
  left: 0;
  right: 0;
  bottom: 0;
  background: rgba(0, 0, 0, 0.7);
  display: flex;
  justify-content: center;
  align-items: center;
  z-index: 10000;
  backdrop-filter: blur(5px);
`;

const ModalContainer = styled.div`
  background: white;
  border-radius: 20px;
  width: 90vw;
  max-width: 900px;
  max-height: 90vh;
  display: flex;
  flex-direction: column;
  box-shadow: 0 20px 60px rgba(0, 0, 0, 0.3);
  overflow: hidden;
`;

const ModalHeader = styled.div`
  background: linear-gradient(135deg, #10b981 0%, #059669 100%);
  color: white;
  padding: 1.5rem 2rem;
  display: flex;
  justify-content: space-between;
  align-items: center;
`;

const ModalTitle = styled.h2`
  margin: 0;
  font-size: 1.8rem;
  font-weight: 600;
`;

const CloseButton = styled.button`
  background: rgba(255, 255, 255, 0.2);
  border: none;
  color: white;
  padding: 0.5rem 1rem;
  border-radius: 8px;
  cursor: pointer;
  font-size: 1rem;
  transition: background 0.3s ease;

  &:hover {
    background: rgba(255, 255, 255, 0.3);
  }
`;

const ModalContent = styled.div`
  flex: 1;
  padding: 2rem;
  overflow-y: auto;
  display: flex;
  flex-direction: column;
  gap: 2rem;
`;

const ActionButtons = styled.div`
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 1.5rem;
  margin-bottom: 2rem;
`;

const ActionButton = styled.button`
  background: ${props => props.primary 
    ? 'linear-gradient(135deg, #10b981 0%, #059669 100%)' 
    : 'linear-gradient(135deg, #667eea 0%, #764ba2 100%)'};
  color: white;
  border: none;
  padding: 2rem;
  border-radius: 15px;
  font-size: 1.2rem;
  font-weight: 600;
  cursor: pointer;
  transition: all 0.3s ease;
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 0.5rem;
  box-shadow: 0 4px 15px rgba(0, 0, 0, 0.2);

  &:hover {
    transform: translateY(-2px);
    box-shadow: 0 6px 20px rgba(0, 0, 0, 0.3);
  }

  &:disabled {
    opacity: 0.6;
    cursor: not-allowed;
    transform: none;
  }
`;

const ActionIcon = styled.div`
  font-size: 2.5rem;
`;

const ActionLabel = styled.div`
  font-size: 1rem;
`;

// Backup History Section
const HistorySection = styled.div`
  display: ${props => props.show ? 'block' : 'none'};
`;

const SectionTitle = styled.h3`
  margin: 0 0 1rem 0;
  color: #333;
  font-size: 1.3rem;
  font-weight: 600;
`;

const BackupList = styled.div`
  display: flex;
  flex-direction: column;
  gap: 1rem;
  max-height: 400px;
  overflow-y: auto;
`;

const BackupItem = styled.div`
  background: #f8f9fa;
  border: 2px solid #e9ecef;
  border-radius: 10px;
  padding: 1rem;
  display: flex;
  justify-content: space-between;
  align-items: center;
  transition: all 0.3s ease;

  &:hover {
    border-color: #10b981;
    box-shadow: 0 2px 8px rgba(0, 0, 0, 0.1);
  }
`;

const BackupInfo = styled.div`
  flex: 1;
`;

const BackupFileName = styled.div`
  font-weight: 600;
  color: #333;
  margin-bottom: 0.5rem;
`;

const BackupDetails = styled.div`
  font-size: 0.9rem;
  color: #6c757d;
  display: flex;
  gap: 1rem;
  flex-wrap: wrap;
`;

const BackupActions = styled.div`
  display: flex;
  gap: 0.5rem;
`;

const SmallButton = styled.button`
  background: ${props => {
    if (props.danger) return '#dc3545';
    if (props.success) return '#28a745';
    return '#667eea';
  }};
  color: white;
  border: none;
  padding: 0.5rem 1rem;
  border-radius: 6px;
  font-size: 0.9rem;
  cursor: pointer;
  transition: all 0.3s ease;

  &:hover {
    opacity: 0.9;
    transform: translateY(-1px);
  }

  &:disabled {
    opacity: 0.5;
    cursor: not-allowed;
  }
`;

const StatusBadge = styled.span`
  display: inline-block;
  padding: 0.25rem 0.75rem;
  border-radius: 12px;
  font-size: 0.8rem;
  font-weight: 600;
  background: ${props => {
    if (props.status === 'success') return '#d4edda';
    if (props.status === 'failed') return '#f8d7da';
    return '#fff3cd';
  }};
  color: ${props => {
    if (props.status === 'success') return '#155724';
    if (props.status === 'failed') return '#721c24';
    return '#856404';
  }};
`;

// Create Backup Section
const CreateBackupSection = styled.div`
  display: ${props => props.show ? 'block' : 'none'};
`;

const BackupOptions = styled.div`
  background: #f8f9fa;
  border-radius: 10px;
  padding: 1.5rem;
  margin-bottom: 1.5rem;
`;

const OptionGroup = styled.div`
  margin-bottom: 1rem;
`;

const CheckboxLabel = styled.label`
  display: flex;
  align-items: center;
  gap: 0.5rem;
  cursor: pointer;
  font-size: 1rem;
  color: #333;
`;

const Checkbox = styled.input`
  width: 18px;
  height: 18px;
  cursor: pointer;
`;

const ProgressBar = styled.div`
  width: 100%;
  height: 8px;
  background: #e9ecef;
  border-radius: 4px;
  overflow: hidden;
  margin: 1rem 0;
`;

const ProgressFill = styled.div`
  height: 100%;
  background: linear-gradient(90deg, #10b981 0%, #059669 100%);
  width: ${props => props.progress || 0}%;
  transition: width 0.3s ease;
`;

const indeterminateSlide = keyframes`
  0% { transform: translateX(-100%); }
  100% { transform: translateX(250%); }
`;

// Κινούμενη μπάρα για όταν δεν ξέρουμε ακόμα το σύνολο (δείχνει ότι «ζει» η διαδικασία)
const IndeterminateFill = styled.div`
  position: relative;
  height: 100%;
  width: 100%;
  overflow: hidden;
  &::after {
    content: '';
    position: absolute;
    top: 0;
    left: 0;
    height: 100%;
    width: 40%;
    background: linear-gradient(90deg, rgba(16,185,129,0.15) 0%, #10b981 50%, rgba(16,185,129,0.15) 100%);
    animation: ${indeterminateSlide} 1.1s ease-in-out infinite;
  }
`;

const ProgressText = styled.div`
  text-align: center;
  color: #6c757d;
  font-size: 0.9rem;
  margin-top: 0.5rem;
`;

const ProgressMeta = styled.div`
  display: flex;
  justify-content: space-between;
  align-items: center;
  font-size: 0.8rem;
  color: #94a3b8;
  margin-top: 0.35rem;
`;

const StalledWarning = styled.div`
  text-align: center;
  font-size: 0.85rem;
  color: #b45309;
  background: #fffbeb;
  border: 1px solid #fde68a;
  border-radius: 8px;
  padding: 0.5rem 0.75rem;
  margin-top: 0.6rem;
`;

// Restore Wizard Section
const RestoreSection = styled.div`
  display: ${props => props.show ? 'block' : 'none'};
`;

const WizardSteps = styled.div`
  display: flex;
  justify-content: space-between;
  margin-bottom: 2rem;
  position: relative;
  
  &::before {
    content: '';
    position: absolute;
    top: 20px;
    left: 0;
    right: 0;
    height: 2px;
    background: #e9ecef;
    z-index: 0;
  }
`;

const WizardStep = styled.div`
  flex: 1;
  display: flex;
  flex-direction: column;
  align-items: center;
  position: relative;
  z-index: 1;
`;

const StepCircle = styled.div`
  width: 40px;
  height: 40px;
  border-radius: 50%;
  background: ${props => props.active ? '#10b981' : '#e9ecef'};
  color: ${props => props.active ? 'white' : '#6c757d'};
  display: flex;
  align-items: center;
  justify-content: center;
  font-weight: 600;
  margin-bottom: 0.5rem;
  transition: all 0.3s ease;
`;

const StepLabel = styled.div`
  font-size: 0.8rem;
  color: ${props => props.active ? '#10b981' : '#6c757d'};
  font-weight: ${props => props.active ? '600' : '400'};
  text-align: center;
`;

const RestoreOptions = styled.div`
  background: #f8f9fa;
  border-radius: 10px;
  padding: 1.5rem;
  margin-bottom: 1.5rem;
`;

const RadioGroup = styled.div`
  display: flex;
  flex-direction: column;
  gap: 1rem;
`;

const RadioLabel = styled.label`
  display: flex;
  align-items: center;
  gap: 0.5rem;
  cursor: pointer;
  font-size: 1rem;
  color: #333;
  padding: 0.75rem;
  border-radius: 8px;
  transition: background 0.3s ease;

  &:hover {
    background: rgba(16, 185, 129, 0.1);
  }
`;

const Radio = styled.input`
  width: 18px;
  height: 18px;
  cursor: pointer;
`;

const PreviewList = styled.div`
  background: white;
  border: 2px solid #e9ecef;
  border-radius: 10px;
  padding: 1rem;
  max-height: 200px;
  overflow-y: auto;
`;

const PreviewItem = styled.div`
  padding: 0.5rem;
  border-bottom: 1px solid #f0f0f0;
  font-size: 0.9rem;
  color: #333;

  &:last-child {
    border-bottom: none;
  }
`;

const WarningBox = styled.div`
  background: #fff3cd;
  border: 2px solid #ffc107;
  border-radius: 10px;
  padding: 1rem;
  margin: 1rem 0;
  color: #856404;
`;

const ButtonGroup = styled.div`
  display: flex;
  gap: 1rem;
  justify-content: flex-end;
  margin-top: 2rem;
`;

const PrimaryButton = styled.button`
  background: linear-gradient(135deg, #10b981 0%, #059669 100%);
  color: white;
  border: none;
  padding: 0.75rem 2rem;
  border-radius: 8px;
  font-size: 1rem;
  font-weight: 600;
  cursor: pointer;
  transition: all 0.3s ease;

  &:hover {
    transform: translateY(-2px);
    box-shadow: 0 4px 15px rgba(16, 185, 129, 0.4);
  }

  &:disabled {
    opacity: 0.6;
    cursor: not-allowed;
    transform: none;
  }
`;

const ChoiceStack = styled.div`
  display: flex;
  flex-direction: column;
  gap: 0.75rem;
`;

const ChoiceButton = styled.button`
  text-align: left;
  border: 1.5px solid ${props => (props.$leave ? '#6d28d9' : '#059669')};
  background: ${props => (props.$leave ? '#f5f3ff' : '#ecfdf5')};
  color: #1e293b;
  border-radius: 12px;
  padding: 0.9rem 1rem;
  cursor: pointer;
  font-family: inherit;

  &:hover:not(:disabled) {
    transform: translateY(-1px);
  }

  &:disabled {
    opacity: 0.55;
    cursor: not-allowed;
    transform: none;
  }
`;

const ChoiceTitle = styled.div`
  font-weight: 700;
  font-size: 1rem;
  color: ${props => (props.$leave ? '#5b21b6' : '#047857')};
`;

const ChoiceHint = styled.div`
  margin-top: 0.25rem;
  font-size: 0.85rem;
  line-height: 1.45;
  color: #475569;
`;

const GhostHeaderButton = styled.button`
  background: rgba(255, 255, 255, 0.2);
  border: none;
  color: white;
  padding: 0.5rem 1rem;
  border-radius: 8px;
  cursor: pointer;
  font-size: 1rem;
  font-family: inherit;

  &:hover { background: rgba(255, 255, 255, 0.3); }
`;

const spin = keyframes`
  from { transform: rotate(0deg); }
  to { transform: rotate(360deg); }
`;

const LiveDock = styled.div`
  position: fixed;
  right: 24px;
  bottom: 154px;
  z-index: 80000;
  width: min(420px, calc(100vw - 110px));
  display: flex;
  flex-direction: column;
  gap: 0.45rem;
  padding: 0.7rem 0.8rem 0.65rem;
  border-radius: 16px;
  background: linear-gradient(135deg, #10b981 0%, #059669 100%);
  color: #fff;
  box-shadow: 0 16px 40px rgba(5, 150, 105, 0.42);
  border: 1px solid rgba(255, 255, 255, 0.28);
`;

const LiveDockMain = styled.button`
  display: flex;
  align-items: center;
  gap: 0.65rem;
  width: 100%;
  border: none;
  background: transparent;
  color: inherit;
  text-align: left;
  cursor: pointer;
  font-family: inherit;
  padding: 0;
`;

const LiveDockSpin = styled.span`
  flex-shrink: 0;
  width: 36px;
  height: 36px;
  border-radius: 10px;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  background: rgba(255,255,255,0.16);
  font-size: 1.05rem;
  animation: ${spin} 1.1s linear infinite;
`;

const LiveDockCopy = styled.div`
  flex: 1;
  min-width: 0;
`;

const LiveDockTitle = styled.div`
  font-size: 0.72rem;
  font-weight: 800;
`;

const LiveDockLine = styled.div`
  margin-top: 0.12rem;
  font-size: 0.74rem;
  font-weight: 650;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
`;

const LiveDockPct = styled.div`
  flex-shrink: 0;
  font-size: 1.15rem;
  font-weight: 800;
  font-variant-numeric: tabular-nums;
`;

const LiveDockTrack = styled.div`
  height: 6px;
  border-radius: 999px;
  background: rgba(255,255,255,0.2);
  overflow: hidden;
`;

const LiveDockFill = styled.div`
  height: 100%;
  width: ${props => Math.max(0, Math.min(100, props.$pct || 0))}%;
  background: #fff;
  border-radius: 999px;
`;

const LiveDockCancel = styled.button`
  align-self: flex-end;
  border: 1px solid rgba(255,255,255,0.28);
  background: rgba(255,255,255,0.1);
  color: #fff;
  border-radius: 8px;
  padding: 0.28rem 0.7rem;
  font-size: 0.68rem;
  font-weight: 700;
  font-family: inherit;
  cursor: pointer;
  &:hover { background: rgba(255,255,255,0.2); }
`;

const IdleOverlay = styled.div`
  position: fixed;
  inset: 0;
  z-index: 160000;
  background: rgba(15, 23, 42, 0.55);
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 1.5rem;
`;

const IdleBox = styled.div`
  width: min(440px, 100%);
  background: #fff;
  border-radius: 16px;
  padding: 1.4rem 1.3rem 1.2rem;
  box-shadow: 0 20px 50px rgba(0,0,0,0.28);
`;

const SecondaryButton = styled.button`
  background: #6c757d;
  color: white;
  border: none;
  padding: 0.75rem 2rem;
  border-radius: 8px;
  font-size: 1rem;
  font-weight: 600;
  cursor: pointer;
  transition: all 0.3s ease;

  &:hover {
    background: #5a6268;
    transform: translateY(-2px);
  }
`;

function describeBackupProgress(progress) {
  const p = progress || {};
  const hasBytes = p.totalBytes > 0;
  const bytePct = hasBytes ? Math.min(100, (p.bytes / p.totalBytes) * 100) : 0;
  const isFinalizing = p.phase === 'finalizing';
  const isScanning = p.phase === 'scanning' || (!hasBytes && !p.bytes);
  const showDeterminate = hasBytes && !isFinalizing;
  let label = 'Συμπίεση δεδομένων…';
  if (isFinalizing) label = 'Οριστικοποίηση και έλεγχος…';
  else if (isScanning) label = 'Ανάλυση δεδομένων…';
  return { label, bytePct, showDeterminate };
}

function BackupManager({ isOpen, onClose, currentUser, onMinimizedChange, revealToken = 0 }) {
  const { showToast } = useToast();
  const actingUsername = currentUser?.username;
  const userRole = currentUser?.role;
  const canSeeLocation = backupCatalog.canSeeBackupLocation(userRole);
  const canDelete = backupCatalog.canDeleteBackup(userRole);
  const canRestore = backupCatalog.canRestoreBackup(userRole);
  const [view, setView] = useState('main'); // 'main', 'create', 'history', 'restore'
  const [backups, setBackups] = useState([]);
  const [loading, setLoading] = useState(false);
  const [isBackupInProgress, setIsBackupInProgress] = useState(false);
  const [minimized, setMinimized] = useState(false);
  const [holdDock, setHoldDock] = useState(false);
  const [dockOutcome, setDockOutcome] = useState(null);
  const [batchBlocksBackup, setBatchBlocksBackup] = useState(false);
  const [idleShutdownArmed, setIdleShutdownArmed] = useState(false);
  const [idleCountdown, setIdleCountdown] = useState(null);
  const [backupProgress, setBackupProgress] = useState(null);
  const [elapsedSec, setElapsedSec] = useState(0);
  const [stalled, setStalled] = useState(false);
  const startRef = useRef(0);
  const lastProgressRef = useRef(0);
  const cancelledRef = useRef(false);
  const minimizedRef = useRef(false);
  const shutdownWantedRef = useRef(false);
  const shutdownCommittedRef = useRef(false);
  const armingShutdownRef = useRef(false);
  const createInFlightRef = useRef(false);
  const inProgressRef = useRef(false);
  minimizedRef.current = minimized;
  inProgressRef.current = isBackupInProgress;

  useEffect(() => {
    if (!revealToken) return;
    setMinimized(false);
    if (!inProgressRef.current) {
      setHoldDock(false);
      setDockOutcome(null);
    }
  }, [revealToken]);

  useEffect(() => {
    if (typeof onMinimizedChange === 'function') onMinimizedChange(!!minimized);
  }, [minimized, onMinimizedChange]);

  const resetBackupUiState = () => {
    setIsBackupInProgress(false);
    setBackupProgress(null);
    setStalled(false);
    setElapsedSec(0);
  };

  // Κατάσταση αντιγράφων (τελευταίο, υπενθύμιση)
  const [status, setStatus] = useState(null);
  // Θέση αποθήκευσης — ορατή μόνο στον SUPERADMIN
  const [location, setLocation] = useState(null);
  const [savingLocation, setSavingLocation] = useState(false);
  
  // Restore wizard state
  const [selectedBackup, setSelectedBackup] = useState(null);
  // eslint-disable-next-line no-unused-vars
  const [_restorePreview, _setRestorePreview] = useState(null);
  const [restoreInProgress, setRestoreInProgress] = useState(false);
  const [restoreReport, setRestoreReport] = useState(null);
  
  // Load backups on mount
  useEffect(() => {
    if (isOpen) {
      loadBackups();
      loadStatus();
      if (canSeeLocation) loadLocation();
    }
  }, [isOpen]);
  
  // Listen for backup progress and completion
  useEffect(() => {
    if (!isOpen) return;
    
    const progressListener = (progress) => {
      if (cancelledRef.current || !progress) return;
      lastProgressRef.current = Date.now();
      setStalled(false);
      setBackupProgress(progress);
    };
    
    const completionListener = (result) => {
      if (cancelledRef.current) {
        resetBackupUiState();
        return;
      }
      resetBackupUiState();
      if (result && result.success) {
        loadBackups();
        setView('history');
        if (backupCatalog.announceCreateBackupFromEvent()) {
          showToast(`Το backup ολοκληρώθηκε επιτυχώς!\n\nΑρχείο: ${result.backupInfo?.fileName || 'N/A'}\nΜέγεθος: ${result.backupInfo?.size ? (result.backupInfo.size / 1024 / 1024).toFixed(2) + ' MB' : 'N/A'}`, 'success');
        }
      }
    };
    
    const unsubProgress = ipcRenderer.on('backup-progress', progressListener);
    const unsubCompleted = ipcRenderer.on('backup-completed', completionListener);
    
    return () => {
      unsubProgress();
      unsubCompleted();
    };
  }, [isOpen]);

  useEffect(() => {
    if (!isOpen || view !== 'create' || isBackupInProgress) return undefined;
    let cancelled = false;
    const check = () => {
      ipcRenderer.invoke('check-khmdhs-batch-run', { actingUsername })
        .then((res) => { if (!cancelled) setBatchBlocksBackup(!!res?.running); })
        .catch(() => { /* ignore */ });
    };
    check();
    const id = setInterval(check, 15000);
    return () => { cancelled = true; clearInterval(id); };
  }, [isOpen, view, isBackupInProgress, actingUsername]);

  useEffect(() => {
    if (!isOpen || !ipcRenderer?.on) return undefined;
    const unsubTick = ipcRenderer.on('khmdhs-idle-shutdown-tick', (payload) => {
      if (!payload || payload.purpose !== 'backup') return;
      setIdleCountdown({
        remainingSec: Number(payload.remainingSec) || 0,
        shutdownScheduled: !!payload.shutdownScheduled,
      });
    });
    const unsubAbort = ipcRenderer.on('khmdhs-idle-shutdown-aborted', (payload) => {
      if (payload && payload.purpose && payload.purpose !== 'backup') return;
      if (payload?.replaced && armingShutdownRef.current) {
        setIdleCountdown(null);
        return;
      }
      shutdownWantedRef.current = false;
      shutdownCommittedRef.current = false;
      setIdleCountdown(null);
      setIdleShutdownArmed(false);
    });
    return () => {
      if (typeof unsubTick === 'function') unsubTick();
      if (typeof unsubAbort === 'function') unsubAbort();
    };
  }, [isOpen]);

  // Χρονόμετρο + ανίχνευση «κολλήματος» όσο τρέχει αντίγραφο ή επαναφορά
  useEffect(() => {
    if (!isBackupInProgress && !restoreInProgress) return;
    const tick = setInterval(() => {
      const now = Date.now();
      setElapsedSec(Math.max(0, Math.round((now - startRef.current) / 1000)));
      // Αν δεν έχει έρθει ενημέρωση προόδου για >25s, θεωρούμε πιθανή καθυστέρηση
      if (lastProgressRef.current && now - lastProgressRef.current > 25000) {
        setStalled(true);
      }
    }, 1000);
    return () => clearInterval(tick);
  }, [isBackupInProgress, restoreInProgress]);
  
  const loadBackups = async () => {
    try {
      const backupList = await ipcRenderer.invoke('get-backup-list');
      setBackups(backupList);
    } catch (error) {
      console.error('Error loading backups:', error);
    }
  };

  const loadStatus = async () => {
    try {
      const res = await ipcRenderer.invoke('get-backup-status', { actingUsername });
      if (res && res.success !== false) setStatus(res);
    } catch (error) {
      console.error('Error loading backup status:', error);
    }
  };

  const loadLocation = async () => {
    try {
      const res = await ipcRenderer.invoke('get-backup-location', { actingUsername });
      if (res && res.success) setLocation(res);
    } catch (error) {
      console.error('Error loading backup location:', error);
    }
  };

  const handleChangeLocation = async () => {
    try {
      const selected = await ipcRenderer.invoke('select-backup-folder');
      if (!selected) return;
      setSavingLocation(true);
      const res = await ipcRenderer.invoke('save-backup-location', { actingUsername, location: selected });
      if (res && res.success) {
        showToast('Η θέση αποθήκευσης αντιγράφων ενημερώθηκε.', 'success');
        await loadLocation();
        await loadBackups();
      } else {
        showToast(`Σφάλμα: ${res?.error || 'Άγνωστο σφάλμα'}`, 'error');
      }
    } catch (error) {
      showToast(`Σφάλμα: ${error.message}`, 'error');
    } finally {
      setSavingLocation(false);
    }
  };

  const handleResetLocation = async () => {
    try {
      setSavingLocation(true);
      const res = await ipcRenderer.invoke('save-backup-location', { actingUsername, location: '' });
      if (res && res.success) {
        showToast('Επαναφορά στην προεπιλεγμένη θέση αποθήκευσης.', 'success');
        await loadLocation();
        await loadBackups();
      } else {
        showToast(`Σφάλμα: ${res?.error || 'Άγνωστο σφάλμα'}`, 'error');
      }
    } catch (error) {
      showToast(`Σφάλμα: ${error.message}`, 'error');
    } finally {
      setSavingLocation(false);
    }
  };
  
  const disarmShutdown = async () => {
    if (!shutdownWantedRef.current || shutdownCommittedRef.current) return;
    shutdownWantedRef.current = false;
    setIdleShutdownArmed(false);
    setIdleCountdown(null);
    try {
      await ipcRenderer.invoke('disarm-khmdhs-idle-shutdown', { actingUsername });
    } catch (_e) { /* το παράθυρο ξεκλειδώνει ακόμα κι αν αποτύχει η ακύρωση σβησίματος */ }
  };

  const handleCancelBackup = async ({ closeAfter = false } = {}) => {
    cancelledRef.current = true;
    resetBackupUiState();
    setMinimized(false);
    setHoldDock(false);
    await disarmShutdown();
    try {
      await ipcRenderer.invoke('cancel-backup', { actingUsername });
    } catch (_e) { /* ακόμα κι αν αποτύχει το IPC, το UI ξεκλειδώνει */ }
    showToast('Η δημιουργία αντιγράφου ακυρώθηκε.', 'info');
    if (closeAfter) {
      onClose();
    } else {
      setView('main');
    }
  };

  const handleMinimize = () => {
    if (!isBackupInProgress && !holdDock) return;
    setMinimized(true);
  };

  const handleExpand = () => {
    setMinimized(false);
    setHoldDock(false);
    setDockOutcome(null);
  };

  const handleCloseModal = () => {
    if (restoreInProgress) return;
    if (isBackupInProgress || holdDock) {
      handleMinimize();
      return;
    }
    setMinimized(false);
    onClose();
  };

  const handleCreateBackup = async ({ shutdownAfter = false } = {}) => {
    if (createInFlightRef.current) {
      showToast('Το backup είναι ήδη σε εξέλιξη...', 'info');
      return;
    }
    const createCheck = backupCatalog.evaluateCreateBackup({
      role: userRole,
      inProgress: isBackupInProgress
    });
    if (!createCheck.ok) {
      showToast(createCheck.error, isBackupInProgress ? 'info' : 'error');
      return;
    }

    createInFlightRef.current = true;
    try {
    try {
      const batch = await ipcRenderer.invoke('check-khmdhs-batch-run', { actingUsername });
      if (batch?.running) {
        setBatchBlocksBackup(true);
        showToast(backupCatalog.backupBlockedByBatchMessage(), 'warning');
        return;
      }
    } catch (_e) { /* ο έλεγχος ξαναγίνεται και στην ίδια την εκκίνηση */ }

    if (shutdownAfter) {
      armingShutdownRef.current = true;
      try {
        const armRes = await ipcRenderer.invoke('arm-khmdhs-idle-shutdown', {
          actingUsername,
          purpose: 'backup',
        });
        if (!armRes?.success) {
          showToast(armRes?.error || 'Δεν ήταν δυνατό το σβήσιμο όταν τελειώσει το αντίγραφο.', 'error');
          return;
        }
        shutdownWantedRef.current = true;
        shutdownCommittedRef.current = false;
        setIdleShutdownArmed(true);
      } catch (err) {
        showToast(err?.message || 'Δεν ήταν δυνατό το σβήσιμο όταν τελειώσει το αντίγραφο.', 'error');
        return;
      }
    }
    
    try {
      cancelledRef.current = false;
      setHoldDock(false);
      setIsBackupInProgress(true);
      setBackupProgress({ entries: 0, total: 0, bytes: 0 });
      startRef.current = Date.now();
      lastProgressRef.current = Date.now();
      setElapsedSec(0);
      setStalled(false);
      
      const result = await ipcRenderer.invoke('create-backup', {
        type: 'manual',
        actingUsername
      });

      // Αν ο χρήστης ακύρωσε ενδιάμεσα, μην ξανακλειδώσεις το παράθυρο
      if (cancelledRef.current) {
        resetBackupUiState();
        await disarmShutdown();
        return;
      }
      
      if (result.success) {
        resetBackupUiState();
        if (minimizedRef.current) {
          setHoldDock(true);
          setDockOutcome('done');
        }
        const areas = result.coverage || result.backupInfo?.coverage || result.backupInfo?.contents?.areas || [];
        const areaLine = areas.length ? `\nΠεριλαμβάνονται: ${areas.join(', ')}` : '';
        showToast(`Το backup ολοκληρώθηκε επιτυχώς!\n\nΑρχείο: ${result.backupInfo?.fileName || 'N/A'}\nΜέγεθος: ${result.backupInfo?.size ? (result.backupInfo.size / 1024 / 1024).toFixed(2) + ' MB' : 'N/A'}${areaLine}`, 'success');
        loadBackups();
        setView('history');
        if (shutdownWantedRef.current && !shutdownCommittedRef.current) {
          try {
            const committed = await ipcRenderer.invoke('commit-khmdhs-idle-shutdown', { actingUsername });
            if (!committed?.success) {
              showToast(committed?.error || 'Δεν προγραμματίστηκε το σβήσιμο. Ο υπολογιστής μένει ανοιχτός.', 'warning');
              await disarmShutdown();
            } else {
              shutdownCommittedRef.current = true;
            }
          } catch (err) {
            showToast(err?.message || 'Δεν προγραμματίστηκε το σβήσιμο. Ο υπολογιστής μένει ανοιχτός.', 'warning');
            await disarmShutdown();
          }
        }
      } else if (result.aborted) {
        resetBackupUiState();
        setMinimized(false);
        setHoldDock(false);
        await disarmShutdown();
        showToast('Η δημιουργία αντιγράφου ακυρώθηκε.', 'info');
        setView('main');
      } else {
        resetBackupUiState();
        if (minimizedRef.current) {
          setHoldDock(true);
          setDockOutcome('failed');
        }
        await disarmShutdown();
        showToast(`Σφάλμα κατά το backup: ${result.error || 'Άγνωστο σφάλμα'}`, 'error');
      }
    } catch (error) {
      console.error('Error creating backup:', error);
      await disarmShutdown();
      if (!cancelledRef.current) {
        resetBackupUiState();
        showToast(`Σφάλμα κατά το backup: ${error.message}`, 'error');
      } else {
        resetBackupUiState();
      }
    }
    } finally {
      createInFlightRef.current = false;
      armingShutdownRef.current = false;
    }
  };

  const handleStayAwake = async () => {
    shutdownCommittedRef.current = false;
    shutdownWantedRef.current = true;
    await disarmShutdown();
    showToast('Το σβήσιμο ακυρώθηκε. Ο υπολογιστής μένει ανοιχτός.', 'info');
  };
  
  const handleDeleteBackup = async (backupId) => {
    const deleteCheck = backupCatalog.evaluateDeleteBackup({ role: userRole, backupId });
    if (!deleteCheck.ok) {
      showToast(deleteCheck.error, 'error');
      return;
    }
    if (!await showConfirm({ title: 'Διαγραφή Backup', message: 'Είστε σίγουροι ότι θέλετε να διαγράψετε αυτό το backup;', detail: 'Η ενέργεια είναι μη αναστρέψιμη.', confirmLabel: 'Διαγραφή', icon: '⚠️' })) {
      return;
    }
    
    try {
      const result = await ipcRenderer.invoke('delete-backup', backupId, { actingUsername });
      if (result.success) {
        loadBackups();
        showToast('Το backup διαγράφηκε επιτυχώς', 'success');
      } else {
        showToast(`Σφάλμα: ${result.error}`, 'error');
      }
    } catch (error) {
      console.error('Error deleting backup:', error);
      showToast(`Σφάλμα: ${error.message}`, 'error');
    }
  };
  
  const handleVerifyBackup = async (backupId) => {
    try {
      setLoading(true);
      const result = await ipcRenderer.invoke('verify-backup', backupId);
      if (result.success) {
        if (!result.valid) {
          showToast('Το backup έχει αλλοιωθεί! Ο checksum δεν ταιριάζει.', 'warning');
        } else if (result.complete === false) {
          showToast('Το αντίγραφο είναι ακέραιο, αλλά λείπουν τομείς δεδομένων.', 'warning');
        } else {
          const areas = result.coverage || [];
          showToast(areas.length
            ? `Το αντίγραφο είναι έγκυρο και πλήρες.\nΠεριλαμβάνονται: ${areas.join(', ')}`
            : 'Το backup είναι έγκυρο και ακέραιο', 'success');
        }
      } else {
        showToast(`Σφάλμα: ${result.error}`, 'error');
      }
    } catch (error) {
      console.error('Error verifying backup:', error);
      showToast(`Σφάλμα: ${error.message}`, 'error');
    } finally {
      setLoading(false);
    }
  };
  
  const handleStartRestore = (backup) => {
    const restoreCheck = backupCatalog.evaluateRestoreBackup({
      role: userRole,
      backupId: backup && backup.backupId
    });
    if (!restoreCheck.ok) {
      showToast(restoreCheck.error, 'error');
      return;
    }
    setSelectedBackup(backup);
    setRestoreReport(null);
    setView('restore');
  };
  
  const handleConfirmRestore = async () => {
    const confirmed = await showConfirm({
      title: backupCatalog.restoreConfirmTitle(),
      message: backupCatalog.restoreConfirmMessage(),
      detail: backupCatalog.restoreConfirmDetail(),
      confirmLabel: 'Επαναφορά',
      cancelLabel: 'Άκυρο',
      icon: '⚠️',
    });
    if (!confirmed) {
      return;
    }
    
    try {
      setLoading(true);
      setRestoreInProgress(true);
      setRestoreReport(null);
      setBackupProgress({ phase: 'restore-safety', entries: 0, total: 0 });
      startRef.current = Date.now();
      lastProgressRef.current = Date.now();
      setElapsedSec(0);
      setStalled(false);
      
      const result = await ipcRenderer.invoke('restore-backup', selectedBackup.backupId, {
        type: backupCatalog.normalizeRestoreType(),
        actingUsername
      });
      
      if (result.success) {
        const outcome = backupCatalog.evaluateRestoreOutcome({ applyOk: true });
        setRestoreReport({
          ok: true,
          message: outcome.message,
          areas: result.coverage || [],
        });
        showToast(outcome.message, 'success');
      } else if (result.rolledBack) {
        const outcome = backupCatalog.evaluateRestoreOutcome({ applyOk: false, rolledBack: true });
        setRestoreReport({ ok: false, rolledBack: true, message: outcome.message, areas: [] });
        showToast(outcome.message, 'error');
      } else {
        const outcome = backupCatalog.evaluateRestoreOutcome({ applyOk: false });
        setRestoreReport({
          ok: false,
          message: result.error || result.message || outcome.message,
          areas: [],
        });
        showToast(result.error || result.message || outcome.message, 'error');
      }
    } catch (error) {
      console.error('Error restoring backup:', error);
      showToast(`Σφάλμα: ${error.message}`, 'error');
    } finally {
      setLoading(false);
      setRestoreInProgress(false);
      setBackupProgress(null);
      setStalled(false);
    }
  };
  
  const formatDate = (dateString) => formatDateTimeEl(dateString, '—');
  
  const formatSize = (bytes) => {
    if (bytes < 1024) return bytes + ' B';
    if (bytes < 1024 * 1024) return (bytes / 1024).toFixed(2) + ' KB';
    return (bytes / 1024 / 1024).toFixed(2) + ' MB';
  };
  
  if (!isOpen) return null;

  const progressView = describeBackupProgress(backupProgress);
  const showDock = minimized && (isBackupInProgress || holdDock);
  const dockPct = isBackupInProgress
    ? (progressView.showDeterminate ? Math.round(progressView.bytePct) : 0)
    : (dockOutcome === 'failed' ? 0 : 100);

  const dock = showDock ? createPortal(
    <LiveDock role="status" aria-live="polite" data-testid="backup-live-dock">
      <LiveDockMain type="button" onClick={handleExpand} title="Άνοιγμα πλήρους εικόνας">
        <LiveDockSpin aria-hidden style={isBackupInProgress ? undefined : { animation: 'none' }}>
          {isBackupInProgress ? '⟳' : dockOutcome === 'failed' ? '!' : '✓'}
        </LiveDockSpin>
        <LiveDockCopy>
          <LiveDockTitle>
            {isBackupInProgress
              ? 'Αντίγραφο ασφαλείας'
              : dockOutcome === 'failed'
                ? 'Το αντίγραφο δεν ολοκληρώθηκε'
                : 'Το αντίγραφο ολοκληρώθηκε'}
          </LiveDockTitle>
          <LiveDockLine>
            {isBackupInProgress
              ? `${progressView.label}${progressView.showDeterminate ? ` ${dockPct}%` : ''}`
              : 'Κλικ για να ανοίξετε το παράθυρο'}
          </LiveDockLine>
          {idleShutdownArmed && isBackupInProgress ? (
            <LiveDockLine>Στο τέλος σβήνει ο υπολογιστής</LiveDockLine>
          ) : null}
        </LiveDockCopy>
        <LiveDockPct>{isBackupInProgress && !progressView.showDeterminate ? '…' : `${dockPct}%`}</LiveDockPct>
      </LiveDockMain>
      <LiveDockTrack aria-hidden>
        <LiveDockFill $pct={isBackupInProgress && !progressView.showDeterminate ? 15 : dockPct} />
      </LiveDockTrack>
      {isBackupInProgress && (
        <LiveDockCancel type="button" onClick={() => handleCancelBackup({ closeAfter: false })}>
          Ακύρωση
        </LiveDockCancel>
      )}
    </LiveDock>,
    document.body
  ) : null;

  const countdown = idleCountdown ? createPortal(
    <IdleOverlay>
      <IdleBox>
        <SectionTitle style={{ marginTop: 0 }}>
          {idleCountdown.shutdownScheduled ? 'Ο υπολογιστής θα σβήσει' : 'Η εφαρμογή θα κλείσει'}
        </SectionTitle>
        <div style={{ fontSize: '2.4rem', fontWeight: 800, color: '#047857', margin: '0.4rem 0 0.6rem' }}>
          {Math.max(0, idleCountdown.remainingSec)}″
        </div>
        <div style={{ color: '#334155', lineHeight: 1.5, marginBottom: '1rem' }}>
          {idleCountdown.shutdownScheduled
            ? 'Το αντίγραφο τελείωσε. Σε λίγο σβήνει ο υπολογιστής. Πατήστε το κουμπί αν θέλετε να μείνει ανοιχτός.'
            : 'Δεν έγινε σβήσιμο του υπολογιστή. Η εφαρμογή θα κλείσει μόνη της.'}
        </div>
        <PrimaryButton type="button" onClick={handleStayAwake}>
          Να μείνει ανοιχτός ο υπολογιστής
        </PrimaryButton>
      </IdleBox>
    </IdleOverlay>,
    document.body
  ) : null;

  if (showDock && minimized) {
    return (
      <>
        {dock}
        {countdown}
      </>
    );
  }
  
  return (
    <>
    {dock}
    {countdown}
    <ModalOverlay onClick={(e) => {
      if (e.target !== e.currentTarget || restoreInProgress) return;
      if (isBackupInProgress || holdDock) {
        handleMinimize();
        return;
      }
      onClose();
    }}>
      <ModalContainer>
        <ModalHeader>
          <ModalTitle>💾 Διαχείριση Backups</ModalTitle>
          <div style={{ display: 'flex', gap: '0.5rem' }}>
            {(isBackupInProgress || holdDock) && (
              <GhostHeaderButton type="button" onClick={handleMinimize}>
                Σμίκρυνση
              </GhostHeaderButton>
            )}
            <CloseButton onClick={handleCloseModal} disabled={restoreInProgress}>
              {restoreInProgress
                ? '⏳ Εκτελείται...'
                : (isBackupInProgress || holdDock)
                  ? 'Σμίκρυνση'
                  : '✕ Κλείσιμο'}
            </CloseButton>
          </div>
        </ModalHeader>
        
        <ModalContent>
          {/* Main View */}
          {view === 'main' && (
            <>
              {status && (
                <div style={{
                  padding: '1rem 1.25rem',
                  borderRadius: 12,
                  border: `1.5px solid ${status.reminderDue ? '#fdba74' : '#86efac'}`,
                  background: status.reminderDue ? '#fff7ed' : '#f0fdf4',
                  color: status.reminderDue ? '#9a3412' : '#166534',
                  fontSize: '0.95rem',
                  lineHeight: 1.5,
                }}>
                  {status.hasBackup ? (
                    <>
                      <strong>Τελευταίο αντίγραφο ασφαλείας:</strong>{' '}
                      {formatDate(status.lastBackupAt)}
                      {status.lastBackupBy ? ` — από ${status.lastBackupBy}` : ''}
                      {typeof status.daysSince === 'number' ? ` (πριν ${status.daysSince} ημέρες)` : ''}
                      {status.reminderDue && (
                        <div style={{ marginTop: 6, fontWeight: 700 }}>
                          ⚠️ Συνιστάται η δημιουργία νέου αντιγράφου ασφαλείας.
                        </div>
                      )}
                    </>
                  ) : (
                    <strong>⚠️ Δεν έχει δημιουργηθεί ποτέ αντίγραφο ασφαλείας.</strong>
                  )}
                </div>
              )}

              <ActionButtons>
                <ActionButton
                  primary
                  onClick={() => setView('create')}
                  disabled={isBackupInProgress}
                >
                  <ActionIcon>💾</ActionIcon>
                  <ActionLabel>Δημιουργία<br/>Νέου Αντιγράφου</ActionLabel>
                </ActionButton>
                
                <ActionButton
                  onClick={() => {
                    setView('history');
                    loadBackups();
                  }}
                >
                  <ActionIcon>📋</ActionIcon>
                  <ActionLabel>Ιστορικό<br/>Αντιγράφων</ActionLabel>
                </ActionButton>
              </ActionButtons>

              {/* Θέση αποθήκευσης — ΟΡΑΤΗ ΜΟΝΟ ΣΤΟΝ ΥΠΕΡΔΙΑΧΕΙΡΙΣΤΗ */}
              {canSeeLocation && location && (
                <div style={{
                  padding: '1rem 1.25rem',
                  borderRadius: 12,
                  border: '1.5px solid #e2e8f0',
                  background: '#f8fafc',
                }}>
                  <div style={{ fontWeight: 700, color: '#334155', marginBottom: 6 }}>
                    📁 Θέση αποθήκευσης αντιγράφων
                  </div>
                  <div style={{
                    fontFamily: 'Consolas, monospace',
                    fontSize: '0.85rem',
                    color: '#475569',
                    wordBreak: 'break-all',
                    marginBottom: 4,
                  }}>
                    {location.effectiveDir || '—'}
                  </div>
                  <div style={{ fontSize: '0.8rem', color: '#94a3b8', marginBottom: 10 }}>
                    {location.isDefault
                      ? 'Προεπιλεγμένη θέση (εντός του φακέλου δεδομένων).'
                      : 'Προσαρμοσμένη θέση αποθήκευσης.'}
                    {' '}Η διαδρομή είναι ορατή μόνο σε εσάς.
                  </div>
                  <div style={{ display: 'flex', gap: 8 }}>
                    <SmallButton data-testid="backup-change-location" onClick={handleChangeLocation} disabled={savingLocation}>
                      Αλλαγή θέσης…
                    </SmallButton>
                    {!location.isDefault && (
                      <SmallButton danger onClick={handleResetLocation} disabled={savingLocation}>
                        Επαναφορά προεπιλογής
                      </SmallButton>
                    )}
                  </div>
                </div>
              )}
            </>
          )}
          
          {/* Create Backup View */}
          {view === 'create' && (
            <CreateBackupSection show={true}>
              <SectionTitle>Δημιουργία Πλήρους Αντιγράφου Ασφαλείας</SectionTitle>

              <BackupOptions>
                <div style={{ fontSize: '0.95rem', color: '#333', lineHeight: 1.6 }}>
                  Θα δημιουργηθεί ένα <strong>πλήρες αντίγραφο</strong> όλων των δεδομένων εκείνης της στιγμής:
                  έργα, εντάξεις, προσκλήσεις, εγκρίσεις, μελέτες, ωρίμανση, επιχειρησιακό, απολογισμός,
                  χώρος εργασιών, σημειώσεις, χρήστες και ρυθμίσεις. Αν λείπει τομέας, το αντίγραφο δεν γίνεται αποδεκτό.
                </div>
              </BackupOptions>

              {batchBlocksBackup && !isBackupInProgress && (
                <StalledWarning>
                  {backupCatalog.backupBlockedByBatchMessage()}
                </StalledWarning>
              )}

              {isBackupInProgress && (
                  <>
                    <ProgressBar>
                      {progressView.showDeterminate
                        ? <ProgressFill progress={progressView.bytePct} />
                        : <IndeterminateFill />}
                    </ProgressBar>
                    <ProgressText>
                      {progressView.label}
                      {progressView.showDeterminate ? ` ${Math.round(progressView.bytePct)}%` : ''}
                    </ProgressText>
                    <ProgressMeta>
                      <span>
                        {backupProgress?.bytes ? fmtBytes(backupProgress.bytes) : '0 B'}
                        {backupProgress?.totalBytes ? ` / ${fmtBytes(backupProgress.totalBytes)}` : ''}
                        {backupProgress?.total ? ` • ${backupProgress.entries || 0}/${backupProgress.total} αρχεία` : ''}
                      </span>
                      <span>⏱ {fmtTime(elapsedSec)}</span>
                    </ProgressMeta>
                    {idleShutdownArmed && (
                      <ProgressText>Όταν τελειώσει, ο υπολογιστής σβήνει μόνος του.</ProgressText>
                    )}
                    {stalled && (
                      <StalledWarning>
                        Η διαδικασία καθυστερεί περισσότερο από το αναμενόμενο. Πιθανόν
                        γίνεται συμπίεση μεγάλων αρχείων. Μπορείτε να σμικρύνετε το παράθυρο
                        και να συνεχίσετε την εργασία σας.
                      </StalledWarning>
                    )}
                  </>
              )}
              
              {!isBackupInProgress && (
                <ChoiceStack>
                  <ChoiceButton
                    type="button"
                    data-testid="backup-create-confirm"
                    onClick={() => handleCreateBackup()}
                    disabled={batchBlocksBackup}
                  >
                    <ChoiceTitle>Δημιουργία αντιγράφου</ChoiceTitle>
                    <ChoiceHint>
                      Μένετε στην εφαρμογή. Μπορείτε να σμικρύνετε το παράθυρο και να συνεχίσετε τη δουλειά σας.
                    </ChoiceHint>
                  </ChoiceButton>
                  <ChoiceButton
                    type="button"
                    $leave
                    data-testid="backup-create-shutdown"
                    onClick={() => handleCreateBackup({ shutdownAfter: true })}
                    disabled={batchBlocksBackup}
                  >
                    <ChoiceTitle $leave>Δημιουργία και σβήσιμο υπολογιστή</ChoiceTitle>
                    <ChoiceHint>
                      Όταν τελειώσει το αντίγραφο, ο υπολογιστής σβήνει μόνος του. Αποθηκεύστε πρώτα ό,τι έχετε ανοιχτό αλλού.
                    </ChoiceHint>
                  </ChoiceButton>
                </ChoiceStack>
              )}

              <ButtonGroup>
                <SecondaryButton
                  onClick={() => {
                    if (isBackupInProgress) {
                      handleCancelBackup({ closeAfter: false });
                    } else {
                      setView('main');
                    }
                  }}
                >
                  {isBackupInProgress ? 'Ακύρωση διαδικασίας' : 'Πίσω'}
                </SecondaryButton>
                {isBackupInProgress && (
                  <PrimaryButton type="button" data-testid="backup-minimize" onClick={handleMinimize}>
                    Σμίκρυνση — συνεχίζω εργασία
                  </PrimaryButton>
                )}
              </ButtonGroup>
            </CreateBackupSection>
          )}
          
          {/* Backup History View */}
          {view === 'history' && (
            <HistorySection show={true}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '1rem' }}>
                <SectionTitle>Ιστορικό Backups</SectionTitle>
                <SecondaryButton onClick={() => setView('main')}>
                  ← Πίσω
                </SecondaryButton>
              </div>
              
              {backups.length === 0 ? (
                <div style={{ textAlign: 'center', padding: '2rem', color: '#6c757d' }}>
                  Δεν υπάρχουν backups
                </div>
              ) : (
                <BackupList>
                  {backups.map((backup) => (
                    <BackupItem key={backup.backupId}>
                      <BackupInfo>
                        <BackupFileName>{backup.fileName}</BackupFileName>
                        <BackupDetails>
                          <span>📅 {formatDate(backup.timestamp)}</span>
                          <span>📦 {formatSize(backup.size || 0)}</span>
                          <span>🏷️ {BACKUP_TYPE_LABELS[backup.type] || backup.type}</span>
                          <span>👤 {backup.createdBy?.fullName || backup.createdBy?.username || 'Άγνωστος'}</span>
                          {(backup.contents?.areas || backup.coverage || []).length > 0 && (
                            <span>📚 {(backup.contents?.areas || backup.coverage).join(' · ')}</span>
                          )}
                          <StatusBadge status={backup.status}>
                            {backup.status === 'success' ? '✅ Επιτυχές' : 
                             backup.status === 'failed' ? '❌ Αποτυχημένο' : 
                             '⏳ Σε εξέλιξη'}
                          </StatusBadge>
                        </BackupDetails>
                      </BackupInfo>
                      <BackupActions>
                        {backup.status === 'success' && (
                          <>
                            {canRestore && (
                              <SmallButton success data-testid="backup-restore" onClick={() => handleStartRestore(backup)}>
                                🔄 Επαναφορά
                              </SmallButton>
                            )}
                            <SmallButton onClick={() => handleVerifyBackup(backup.backupId)} disabled={loading}>
                              ✓ Έλεγχος
                            </SmallButton>
                          </>
                        )}
                        {canDelete && (
                          <SmallButton danger onClick={() => handleDeleteBackup(backup.backupId)}>
                            🗑️ Διαγραφή
                          </SmallButton>
                        )}
                      </BackupActions>
                    </BackupItem>
                  ))}
                </BackupList>
              )}
            </HistorySection>
          )}
          
          {/* Επαναφορά: μία επιλογή, επιβεβαίωση στα ελληνικά */}
          {view === 'restore' && selectedBackup && (
            <RestoreSection show={true}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '1rem' }}>
                <SectionTitle>Επαναφορά δεδομένων</SectionTitle>
                <SecondaryButton
                  onClick={() => {
                    setView('history');
                    setSelectedBackup(null);
                    setRestoreReport(null);
                  }}
                  disabled={restoreInProgress}
                >
                  ← Πίσω
                </SecondaryButton>
              </div>
              <p><strong>{backupCatalog.restoreKindLabel()}</strong></p>
              <p>Αντίγραφο: <strong>{selectedBackup.fileName}</strong></p>
              <p>Ημερομηνία: {formatDate(selectedBackup.timestamp)}</p>
              <p>Μέγεθος: {formatSize(selectedBackup.size || 0)}</p>
              {!restoreReport && (
                <WarningBox>
                  {backupCatalog.restoreConfirmMessage()}{' '}
                  {backupCatalog.restoreConfirmDetail()}
                </WarningBox>
              )}
              {restoreInProgress && (() => {
                const p = backupProgress || { phase: 'restore-safety' };
                const label = backupCatalog.restoreProgressLabel(p.phase);
                const hasTotal = p.total > 0;
                const pct = hasTotal ? Math.min(100, (p.entries / p.total) * 100) : 0;
                return (
                  <div style={{ background: '#e7f3ff', padding: '1rem', borderRadius: '10px', marginBottom: '1rem' }}>
                    <p style={{ fontWeight: 700, marginBottom: 8 }}>{label}</p>
                    <ProgressBar>
                      {hasTotal ? <ProgressFill progress={pct} /> : <IndeterminateFill />}
                    </ProgressBar>
                    <ProgressText>
                      {hasTotal ? `${p.entries || 0} / ${p.total}` : 'Σε εξέλιξη'}
                      {p.current ? ` · ${p.current}` : ''}
                    </ProgressText>
                    <ProgressMeta>
                      <span>Μην κλείσετε το παράθυρο. Σε μεγάλο αντίγραφο αυτό κρατά αρκετά λεπτά.</span>
                      <span>⏱ {fmtTime(elapsedSec)}</span>
                    </ProgressMeta>
                    {stalled && (
                      <StalledWarning>
                        Καθυστερεί περισσότερο από το αναμενόμενο — η εφαρμογή δουλεύει ακόμα.
                        Μην την κλείσετε.
                      </StalledWarning>
                    )}
                  </div>
                );
              })()}
              {restoreReport && (
                <div data-testid="backup-restore-done" style={{
                  padding: '1rem',
                  borderRadius: 10,
                  marginBottom: '1rem',
                  background: restoreReport.ok ? '#f0fdf4' : '#fff7ed',
                  border: `1.5px solid ${restoreReport.ok ? '#86efac' : '#fdba74'}`,
                }}>
                  <p style={{ fontWeight: 700, marginBottom: 8 }}>{restoreReport.message}</p>
                  {restoreReport.ok && restoreReport.areas && restoreReport.areas.length > 0 && (
                    <>
                      <p style={{ marginBottom: 6 }}>Επαναφέρθηκαν:</p>
                      <ul style={{ margin: 0, paddingLeft: '1.2rem' }}>
                        {restoreReport.areas.map((area) => (
                          <li key={area}>{area}</li>
                        ))}
                      </ul>
                    </>
                  )}
                </div>
              )}
              <ButtonGroup>
                <SecondaryButton onClick={() => {
                  setView('history');
                  setSelectedBackup(null);
                  setRestoreReport(null);
                }} disabled={restoreInProgress}>
                  Άκυρο
                </SecondaryButton>
                {restoreReport && restoreReport.ok ? (
                  <PrimaryButton data-testid="backup-restart" onClick={() => ipcRenderer.send('restart-app')}>
                    Επανεκκίνηση τώρα
                  </PrimaryButton>
                ) : (
                  <PrimaryButton data-testid="backup-restore-all" onClick={handleConfirmRestore} disabled={loading || restoreInProgress || !!restoreReport}>
                    {loading || restoreInProgress ? 'Σε εξέλιξη...' : 'Επαναφορά όλων των δεδομένων'}
                  </PrimaryButton>
                )}
              </ButtonGroup>
            </RestoreSection>
          )}

        </ModalContent>
      </ModalContainer>
    </ModalOverlay>
    </>
  );
}

export default BackupManager;

