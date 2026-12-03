import React, { useState, useEffect, useCallback, useRef, useLayoutEffect, useMemo } from 'react';
import { createPortal } from 'react-dom';
import styled from 'styled-components';
import { v4 as uuidv4 } from 'uuid';
import { safeFileDialog } from '../utils/safeDialogs';
import { showFileConflictDialog } from '../utils/fileConflictDialog';
import { useToast } from './ToastProvider';
import entaxiCatalog from '../../app/core/entaxiCatalog';
import managedFiles from '../../app/core/managedFiles';
import EntaxiDiavgeiaSection from './EntaxiDiavgeiaSection';
import EntaxiMailPanel, { mailRecipientsFromChoice } from './EntaxiMailPanel';
import { buildEntaxiDiavgeiaRegistryEntry } from '../utils/entaxiDiavgeiaRegistry';
import { mergeDiavgeiaFormFields } from '../utils/entaxiDiavgeiaFetch';
import { collectEntaxiApprovalFileNames, collectEntaxiDecisionFileNames, toExistingEntaxiFileObjects } from '../utils/entaxiFileObjects';
import {
  getProsklisiDiavgeiaAdaText,
  prosklisiMatchesQuickSearch,
} from '../utils/prosklisiDeadlineUtils';
import {
  appendUnstampedIndexTargets,
  catalogWhenDiskUnreadable,
  finishCatalogCatchUp,
  knownMissingFromFullLoad,
  planCatalogCatchUp,
  readForIndexAbsence,
  readResultForCatchUp,
  indexBaselineFromProjects,
} from '../utils/subprojectCatalogSync';

const ipcRenderer = window.electronAPI;

const FormOverlay = styled.div`
  position: fixed;
  inset: 0;
  background: linear-gradient(145deg, rgba(15, 23, 42, 0.78) 0%, rgba(49, 46, 129, 0.55) 45%, rgba(15, 23, 42, 0.72) 100%);
  backdrop-filter: blur(4px);
  z-index: 10001;
  padding: 1.5rem 1rem 2rem;
  overflow-y: auto;
  -webkit-overflow-scrolling: touch;
  box-sizing: border-box;
  display: flex;
  justify-content: center;
  align-items: flex-start;
`;

const FormContainer = styled.div`
  background: #ffffff;
  border-radius: 18px;
  max-width: min(920px, calc(100vw - 2rem));
  width: 100%;
  margin: 0 auto;
  flex-shrink: 0;
  box-shadow:
    0 4px 6px rgba(15, 23, 42, 0.06),
    0 24px 48px rgba(30, 27, 75, 0.28),
    0 0 0 1px rgba(255, 255, 255, 0.06) inset;
  border: 1px solid #e2e8f0;
  position: relative;
  overflow: visible;
  box-sizing: border-box;
`;

const FormHero = styled.div`
  padding: 1.35rem 1.65rem 1.4rem;
  background: linear-gradient(135deg, #6366f1 0%, #4f46e5 42%, #4338ca 100%);
  color: #fff;
  position: sticky;
  top: 0;
  z-index: 4;
  border-radius: 17px 17px 0 0;
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 1rem;

  &::after {
    content: '';
    position: absolute;
    inset: 0;
    background: radial-gradient(ellipse 80% 70% at 85% 0%, rgba(255, 255, 255, 0.22), transparent 55%);
    pointer-events: none;
  }
`;

const HeroText = styled.div`
  position: relative;
  z-index: 1;
  min-width: 0;
  flex: 1;
`;

const HeroEyebrow = styled.div`
  font-size: 0.72rem;
  font-weight: 800;
  letter-spacing: 0.12em;
  text-transform: uppercase;
  opacity: 0.88;
  margin-bottom: 0.35rem;
`;

const FormTitle = styled.h2`
  margin: 0;
  font-size: 1.42rem;
  font-weight: 800;
  letter-spacing: -0.02em;
  line-height: 1.25;
  color: #fff;
`;

const HeroSubtitle = styled.p`
  margin: 0.45rem 0 0;
  font-size: 0.88rem;
  font-weight: 500;
  line-height: 1.45;
  opacity: 0.92;
  max-width: 40rem;
`;

const HeroActions = styled.div`
  position: relative;
  z-index: 1;
  display: flex;
  align-items: center;
  gap: 0.4rem;
  flex-shrink: 0;
`;

const CloseButton = styled.button`
  position: relative;
  z-index: 1;
  flex-shrink: 0;
  background: rgba(255, 255, 255, 0.14);
  color: #fff;
  border: 1px solid rgba(255, 255, 255, 0.28);
  padding: 0.45rem 0.85rem;
  border-radius: 10px;
  cursor: pointer;
  font-size: 0.82rem;
  font-weight: 700;
  font-family: inherit;
  transition: background 0.15s ease, border-color 0.15s ease;

  &:hover {
    background: rgba(255, 255, 255, 0.24);
    border-color: rgba(255, 255, 255, 0.4);
  }
`;

const FormBody = styled.div`
  padding: 1.35rem 1.65rem 1.65rem;
  background: linear-gradient(180deg, #fafbff 0%, #ffffff 28%);
`;

const TheForm = styled.form`
  display: block;
  width: 100%;
  min-width: 0;
  max-width: 100%;
`;

const Section = styled.section`
  margin-bottom: 1.35rem;

  &:last-of-type {
    margin-bottom: 0.85rem;
  }
`;

const SectionHead = styled.div`
  display: flex;
  align-items: baseline;
  gap: 0.5rem;
  margin-bottom: 0.75rem;
  padding-bottom: 0.45rem;
  border-bottom: 1px solid #eef2ff;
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

const FormGrid = styled.div`
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 1rem 1.15rem;
  width: 100%;
  min-width: 0;

  @media (max-width: 720px) {
    grid-template-columns: minmax(0, 1fr);
  }
`;

const FormGroup = styled.div`
  display: flex;
  flex-direction: column;
  gap: 0.38rem;
  min-width: 0;
  max-width: 100%;

  ${(props) =>
    props.fullWidth &&
    `
    grid-column: 1 / -1;
  `}
`;

const Label = styled.label`
  display: block;
  font-size: 0.82rem;
  font-weight: 700;
  color: #475569;
`;

const RequiredMark = styled.span`
  color: #dc2626;
  margin-left: 0.15rem;
`;

const FieldHint = styled.div`
  font-size: 0.76rem;
  color: #64748b;
  font-weight: 500;
  line-height: 1.4;
  margin-top: 0.15rem;
`;

const Input = styled.input`
  box-sizing: border-box;
  width: 100%;
  max-width: 100%;
  min-width: 0;
  padding: 0.62rem 0.88rem;
  border: 1px solid #e2e8f0;
  border-radius: 11px;
  font-size: 0.96rem;
  font-family: inherit;
  min-height: 46px;
  background: #fff;
  color: #0f172a;
  outline: none;
  transition: border-color 0.15s ease, box-shadow 0.15s ease;

  &:focus {
    border-color: #818cf8;
    box-shadow: 0 0 0 3px rgba(99, 102, 241, 0.18);
  }

  &:disabled {
    background-color: #f8fafc;
    cursor: not-allowed;
  }
`;

const TextArea = styled.textarea`
  box-sizing: border-box;
  width: 100%;
  max-width: 100%;
  min-width: 0;
  padding: 0.68rem 0.9rem;
  border: 1px solid #e2e8f0;
  border-radius: 11px;
  font-size: 0.96rem;
  outline: none;
  transition: border-color 0.15s ease, box-shadow 0.15s ease;
  resize: vertical;
  min-height: 110px;
  font-family: inherit;
  line-height: 1.52;
  background: #fff;
  color: #0f172a;
  word-wrap: break-word;
  white-space: pre-wrap;
  overflow-wrap: break-word;

  &:focus {
    border-color: #818cf8;
    box-shadow: 0 0 0 3px rgba(99, 102, 241, 0.18);
  }
`;

const FileZone = styled.div`
  border: 1px dashed #c7d2fe;
  border-radius: 12px;
  padding: 0.85rem 1rem;
  background: linear-gradient(180deg, rgba(238, 242, 255, 0.65) 0%, #ffffff 100%);
  min-width: 0;
`;

const FileSelectButton = styled.button`
  box-sizing: border-box;
  width: 100%;
  max-width: 100%;
  min-width: 0;
  padding: 0.7rem 1rem;
  background: #fff;
  color: #3730a3;
  border: 1.5px dashed #a5b4fc;
  border-radius: 10px;
  font-size: 0.9rem;
  font-weight: 700;
  font-family: inherit;
  cursor: pointer;
  transition: background 0.15s ease, border-color 0.15s ease, color 0.15s ease;

  &:hover {
    background: #eef2ff;
    border-color: #818cf8;
    color: #312e81;
  }
`;

const ErrorMessage = styled.div`
  color: #b91c1c;
  font-size: 0.78rem;
  font-weight: 600;
  margin-top: 0.15rem;
`;

const ButtonContainer = styled.div`
  display: flex;
  gap: 0.65rem;
  justify-content: flex-end;
  flex-wrap: wrap;
  padding-top: 1.15rem;
  margin-top: 0.35rem;
  border-top: 1px solid #e2e8f0;
  min-width: 0;
  max-width: 100%;
`;

const Button = styled.button`
  padding: 0.58rem 1.35rem;
  border-radius: 11px;
  font-size: 0.93rem;
  font-weight: 700;
  font-family: inherit;
  cursor: pointer;
  min-height: 46px;
  border: none;
  transition: background 0.15s ease, box-shadow 0.15s ease, border-color 0.15s ease;

  ${(props) =>
    props.primary
      ? `
    background: linear-gradient(135deg, #6366f1, #4f46e5);
    color: #fff;
    box-shadow: 0 4px 14px rgba(79, 70, 229, 0.35);

    &:hover:not(:disabled) {
      box-shadow: 0 6px 18px rgba(79, 70, 229, 0.42);
    }
  `
      : `
    background: #fff;
    color: #475569;
    border: 1px solid #e2e8f0;

    &:hover:not(:disabled) {
      background: #f8fafc;
      border-color: #cbd5e1;
    }
  `}

  &:disabled {
    opacity: 0.55;
    cursor: not-allowed;
    box-shadow: none;
  }
`;

const MultiSelect = styled.div`
  border: 1px solid #e8eef7;
  border-radius: 12px;
  padding: 0.45rem 0.55rem;
  min-height: 72px;
  max-height: 160px;
  overflow-y: auto;
  overflow-x: hidden;
  background: #fff;
  box-shadow: inset 0 1px 2px rgba(15, 23, 42, 0.04);
  min-width: 0;
  max-width: 100%;
  box-sizing: border-box;
  display: flex;
  flex-direction: column;
  gap: 0.2rem;
`;

const LinkedProjectBlock = styled.div`
  margin-top: 0.65rem;
  border: 1px solid #e2e8f0;
  border-radius: 12px;
  padding: 0.65rem 0.75rem 0.55rem;
  background: linear-gradient(180deg, rgba(99, 102, 241, 0.05) 0%, #f8fafc 40%);
`;

const LinkedProjectHead = styled.div`
  display: flex;
  justify-content: space-between;
  align-items: center;
  gap: 0.5rem;
  margin-bottom: 0.45rem;
`;

const LinkedProjectTitle = styled.div`
  font-size: 0.82rem;
  font-weight: 750;
  color: #312e81;
  min-width: 0;
  line-height: 1.35;
`;

const CheckboxItem = styled.label`
  display: flex;
  align-items: center;
  gap: 0.55rem;
  padding: 0.4rem 0.5rem;
  cursor: pointer;
  border-radius: 10px;
  border: 1px solid transparent;
  transition: background 0.12s ease, border-color 0.12s ease;
  font-size: 0.9rem;
  color: #334155;
  line-height: 1.35;

  &:hover {
    background: #f8fafc;
    border-color: #e2e8f0;
  }
`;

const Checkbox = styled.input`
  width: 17px;
  height: 17px;
  cursor: pointer;
  accent-color: #4f46e5;
  flex-shrink: 0;
`;

const FileList = styled.div`
  margin-top: 0.65rem;
  border: 1px solid #e2e8f0;
  border-radius: 10px;
  max-height: 150px;
  overflow-y: auto;
  overflow-x: hidden;
  max-width: 100%;
  box-sizing: border-box;
  background: #fff;
`;

const FileItem = styled.div`
  display: flex;
  justify-content: space-between;
  align-items: center;
  gap: 0.5rem;
  padding: 0.55rem 0.7rem;
  border-bottom: 1px solid #f1f5f9;

  &:last-child {
    border-bottom: none;
  }
`;

const FileName = styled.span`
  color: #334155;
  font-size: 0.86rem;
  font-weight: 600;
  flex: 1;
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
`;

const FileCountBadge = styled.div`
  margin-top: 0.5rem;
  font-size: 0.76rem;
  font-weight: 700;
  color: #15803d;
`;

const ExistingFileNote = styled.div`
  font-size: 0.76rem;
  color: #64748b;
  margin-top: 0.35rem;
  font-weight: 500;
`;

const RemoveFileButton = styled.button`
  background: #fff;
  color: #b91c1c;
  border: 1px solid #fecaca;
  border-radius: 8px;
  padding: 0.25rem 0.55rem;
  font-size: 0.75rem;
  font-weight: 700;
  font-family: inherit;
  cursor: pointer;
  flex-shrink: 0;
  transition: background 0.12s ease;

  &:hover {
    background: #fef2f2;
  }
`;

const SearchableDropdownContainer = styled.div`
  position: relative;
  width: 100%;
  max-width: 100%;
  min-width: 0;
  z-index: 1;

  &:focus-within {
    z-index: 2;
  }
`;

const SearchInput = styled(Input)``;

const DropdownList = styled.ul`
  position: absolute;
  top: calc(100% + 4px);
  left: 0;
  right: 0;
  background: white;
  border: 1px solid #e2e8f0;
  border-radius: 12px;
  max-height: 220px;
  overflow-y: auto;
  z-index: 10050;
  margin: 0;
  padding: 0.25rem;
  list-style: none;
  box-shadow: 0 12px 28px rgba(15, 23, 42, 0.14);
`;

const DropdownItem = styled.li`
  padding: 0.55rem 0.75rem;
  cursor: pointer;
  border-radius: 8px;
  color: #334155;
  font-size: 0.9rem;
  font-weight: 500;
  transition: background-color 0.12s ease;

  &:hover {
    background-color: #eef2ff;
    color: #312e81;
  }
`;

const ProsklisiPickTitle = styled.div`
  font-weight: 700;
  color: #1e1b4b;
  line-height: 1.35;
`;

const ProsklisiPickMeta = styled.div`
  margin-top: 0.15rem;
  font-size: 0.75rem;
  font-weight: 600;
  color: #64748b;
  line-height: 1.4;
`;

const ProsklisiPickEmpty = styled.li`
  padding: 0.7rem 0.75rem;
  color: #64748b;
  font-size: 0.84rem;
  font-weight: 600;
`;

const PROSKLISI_PICK_LIMIT = 40;

function prosklisiPickerMeta(prosklisi) {
  if (!prosklisi) return '';
  return [prosklisi.code, prosklisi.axis, prosklisi.fundingSource, prosklisi.status, prosklisi.budgetRange]
    .map((part) => String(part || '').trim())
    .filter(Boolean)
    .join(' · ');
}

const EMPTY_ENTAXI_FORM = {
  documentDate: '',
  fundingAuthority: '',
  initialAmount: '',
  subject: '',
  projectId: '',
  projectTitle: '',
  linkedProjects: [],
  subprojectIds: [],
  prosklisiId: '',
  comments: '',
  entaxiPDFs: [],
  approvalPDFs: [],
  opsCode: '',
  legalCommitmentDeadline: '',
  startDate: '',
  endDate: '',
  beneficiary: '',
  diavgeiaAda: '',
  diavgeiaMeta: null,
};

function groupSubprojectsByTitle(flatProjects) {
  return Object.values((flatProjects || []).reduce((groups, project) => {
    const title = project?.projectTitle || '';
    if (!groups[title]) {
      groups[title] = {
        projectTitle: title,
        projectId: project.projectId,
        subprojects: [],
      };
    }
    groups[title].subprojects.push(project);
    return groups;
  }, {}));
}

function EntaxisForm({
  isOpen,
  suspended = false,
  onClose,
  onSave,
  editingEntaxi,
  catalogProskliseis = [],
  catalogProjects = [],
  catalogIndexEntries = null,
  presetProsklisiId = '',
}) {
  const { showToast } = useToast();
  const [formData, setFormData] = useState({ ...EMPTY_ENTAXI_FORM });
  const [diavgeiaMeta, setDiavgeiaMeta] = useState(null);
  const [diavgeiaPreview, setDiavgeiaPreview] = useState(null);
  const [diavgeiaAutoFilled, setDiavgeiaAutoFilled] = useState(() => new Set());

  const [projects, setProjects] = useState([]);
  const [proskliseis, setProskliseis] = useState([]);
  const [errors, setErrors] = useState({});
  const [loading, setLoading] = useState(false);
  const [mailChoice, setMailChoice] = useState(null);
  const [projectSearchTerm, setProjectSearchTerm] = useState('');
  const [showProjectDropdown, setShowProjectDropdown] = useState(false);
  const [prosklisiSearchTerm, setProsklisiSearchTerm] = useState('');
  const [showProsklisiDropdown, setShowProsklisiDropdown] = useState(false);
  const prosklisiPickerKey = isOpen
    ? `${editingEntaxi?.entaxiId || 'new'}:${String(presetProsklisiId || '').trim()}`
    : 'closed';
  const [prosklisiPickerSession, setProsklisiPickerSession] = useState(prosklisiPickerKey);
  if (prosklisiPickerKey !== prosklisiPickerSession) {
    setProsklisiPickerSession(prosklisiPickerKey);
    setProsklisiSearchTerm('');
    setShowProsklisiDropdown(false);
  }
  const [filteredProjects, setFilteredProjects] = useState([]);
  // eslint-disable-next-line no-unused-vars
  const [_fileUpdateTrigger, setFileUpdateTrigger] = useState(0);

  const overlayRef = useRef(null);
  const formBoxRef = useRef(null);
  const frozenOffsetRef = useRef(null);
  const overlayScrollRef = useRef(0);
  const restoringScrollRef = useRef(false);
  const formHydratedRef = useRef(false);
  const loadGenerationRef = useRef(0);
  const prosklisiLoadGenerationRef = useRef(0);
  const prosklisiBlurTimerRef = useRef(null);

  useEffect(() => () => {
    if (prosklisiBlurTimerRef.current) clearTimeout(prosklisiBlurTimerRef.current);
  }, []);

  useEffect(() => {
    if (isOpen) {
      loadProjects();
      if (Array.isArray(catalogProskliseis) && catalogProskliseis.length > 0) {
        setProskliseis(catalogProskliseis);
      }
      loadProskliseis();
      if (editingEntaxi) {
        const linkSnap = entaxiCatalog.buildEntaxiLinkSnapshot(
          entaxiCatalog.getEntaxiLinkedProjects(editingEntaxi),
          editingEntaxi.subprojectIds || []
        );
        setFormData({
          ...EMPTY_ENTAXI_FORM,
          documentDate: editingEntaxi.documentDate || '',
          fundingAuthority: editingEntaxi.fundingAuthority || '',
          initialAmount: editingEntaxi.initialAmount || '',
          subject: editingEntaxi.subject || '',
          ...linkSnap,
          prosklisiId: editingEntaxi.prosklisiId || '',
          comments: editingEntaxi.comments || '',
          opsCode: editingEntaxi.opsCode || '',
          legalCommitmentDeadline: editingEntaxi.legalCommitmentDeadline || '',
          startDate: editingEntaxi.startDate || '',
          endDate: editingEntaxi.endDate || '',
          beneficiary: editingEntaxi.beneficiary || '',
          diavgeiaAda: editingEntaxi.diavgeiaAda || editingEntaxi.diavgeiaMeta?.ada || '',
          diavgeiaMeta: editingEntaxi.diavgeiaMeta || null,
          entaxiPDFs: toExistingEntaxiFileObjects(collectEntaxiDecisionFileNames(editingEntaxi)),
          approvalPDFs: toExistingEntaxiFileObjects(collectEntaxiApprovalFileNames(editingEntaxi))
        });
        setDiavgeiaMeta(editingEntaxi.diavgeiaMeta || null);
        setDiavgeiaPreview(null);
        setDiavgeiaAutoFilled(new Set());
        setProjectSearchTerm('');
      } else {
        setFormData({
          ...EMPTY_ENTAXI_FORM,
          prosklisiId: String(presetProsklisiId || '').trim(),
        });
        setDiavgeiaMeta(null);
        setDiavgeiaPreview(null);
        setDiavgeiaAutoFilled(new Set());
        setProjectSearchTerm('');
      }
      setErrors({});
      formHydratedRef.current = true;
    } else {
      frozenOffsetRef.current = null;
      overlayScrollRef.current = 0;
      formHydratedRef.current = false;
    }
    // catalogProskliseis: μόνο στο άνοιγμα· όχι σε κάθε ανανέωση της λίστας όσο γράφει ο χρήστης
  }, [isOpen, editingEntaxi]);

  const linkedProjectBlocks = useMemo(() => {
    return (formData.linkedProjects || []).map((link) => {
      const group = projects.find((p) => (
        (link.projectId && p.projectId === link.projectId)
        || (link.projectTitle && p.projectTitle === link.projectTitle)
      ));
      return {
        projectId: link.projectId || group?.projectId || '',
        projectTitle: link.projectTitle || group?.projectTitle || '',
        subprojects: Array.isArray(group?.subprojects) ? group.subprojects : [],
      };
    });
  }, [formData.linkedProjects, projects]);

  useLayoutEffect(() => {
    if (!isOpen || !formHydratedRef.current) return undefined;
    const overlay = overlayRef.current;
    const box = formBoxRef.current;
    if (!overlay || !box) return undefined;

    if (frozenOffsetRef.current == null) {
      const extra = overlay.clientHeight - box.offsetHeight;
      frozenOffsetRef.current = extra > 64 ? Math.floor(extra / 2) : 0;
    }
    box.style.marginTop = frozenOffsetRef.current ? `${frozenOffsetRef.current}px` : '0px';

    restoringScrollRef.current = true;
    overlay.scrollTop = overlayScrollRef.current;
    const frame = window.requestAnimationFrame(() => {
      restoringScrollRef.current = false;
    });
    return () => window.cancelAnimationFrame(frame);
  }, [isOpen, loading, diavgeiaMeta, diavgeiaPreview]);

  useEffect(() => {
    if (projectSearchTerm) {
      const term = projectSearchTerm.toLowerCase();
      const filtered = projects.filter((project) =>
        (project.projectTitle || '').toLowerCase().includes(term)
      );
      setFilteredProjects(filtered);
    } else {
      setFilteredProjects(projects);
    }
  }, [projectSearchTerm, projects]);

  const prosklisiQuery = prosklisiSearchTerm.trim();
  const filteredProskliseis = useMemo(() => {
    if (!prosklisiQuery) return [];
    return proskliseis.filter((prosklisi) => prosklisiMatchesQuickSearch(
      prosklisi,
      prosklisiQuery,
      { diavgeiaAda: getProsklisiDiavgeiaAdaText(prosklisi, prosklisi.modifications || []) }
    ));
  }, [prosklisiQuery, proskliseis]);
  const visibleProskliseis = filteredProskliseis.slice(0, PROSKLISI_PICK_LIMIT);
  const selectedProsklisi = proskliseis.find((p) => p.prosklisiId === formData.prosklisiId) || null;

  const applyFlatProjects = (flatProjects) => {
    setProjects(groupSubprojectsByTitle(flatProjects));
  };

  const loadProjectsFromDisk = async (knownList, generation) => {
    const known = Array.isArray(knownList) ? knownList : [];
    const loadedProjects = await ipcRenderer.invoke('load-all-projects');
    if (loadGenerationRef.current !== generation) return;
    if (!Array.isArray(loadedProjects)) {
      const kept = catalogWhenDiskUnreadable(known);
      if (kept.length) applyFlatProjects(kept);
      return;
    }
    const absent = knownMissingFromFullLoad(known, loadedProjects);
    let merged = loadedProjects;
    if (absent.length) {
      const checks = await Promise.all(absent.map(async (project) => {
        const subprojectId = String(project.subprojectId);
        try {
          const result = await ipcRenderer.invoke('subproject-direct-data-exists', {
            projectId: project.projectId || '',
            subprojectId,
          });
          if (readForIndexAbsence(result).missing) return null;
          if (!result?.exists) return project;
          const loaded = await ipcRenderer.invoke('load-one-subproject', {
            projectId: project.projectId || '',
            subprojectId,
          }).catch(() => null);
          const read = readResultForCatchUp(loaded);
          if (read.project) return read.project;
          if (read.missing) return null;
          return project;
        } catch {
          return project;
        }
      }));
      if (loadGenerationRef.current !== generation) return;
      const kept = checks.filter(Boolean);
      if (kept.length) merged = [...loadedProjects, ...kept];
    }
    if (loadGenerationRef.current === generation) applyFlatProjects(merged);
  };

  const loadProjects = async () => {
    const generation = ++loadGenerationRef.current;
    const known = Array.isArray(catalogProjects) ? catalogProjects : [];
    const stillCurrent = () => loadGenerationRef.current === generation;
    try {
      if (!known.length) {
        await loadProjectsFromDisk(known, generation);
        return;
      }
      const peek = await ipcRenderer.invoke('peek-projects-index');
      if (!stillCurrent()) return;
      const peekEntries = peek?.success && Array.isArray(peek.entries) ? peek.entries : null;
      const stamped = indexBaselineFromProjects(known);
      const plan = planCatalogCatchUp(
        known,
        peekEntries,
        stamped.length ? stamped : catalogIndexEntries
      );
      if (!plan.ok) {
        await loadProjectsFromDisk(known, generation);
        return;
      }
      const reads = {};
      if (plan.removedIds.length) {
        const existence = await Promise.all(plan.removedIds.map(async (subprojectId) => {
          const knownProject = known.find((project) => String(project?.subprojectId) === subprojectId);
          try {
            const result = await ipcRenderer.invoke('subproject-direct-data-exists', {
              projectId: knownProject?.projectId || '',
              subprojectId,
            });
            const absence = readForIndexAbsence(result);
            if (absence.missing || !result?.exists) return [subprojectId, absence];
            const loaded = await ipcRenderer.invoke('load-one-subproject', {
              projectId: knownProject?.projectId || '',
              subprojectId,
            }).catch(() => null);
            const read = readResultForCatchUp(loaded);
            if (read.project) return [subprojectId, read];
            if (read.missing) return [subprojectId, { missing: true }];
            return [subprojectId, absence];
          } catch {
            return [subprojectId, readForIndexAbsence(null)];
          }
        }));
        existence.forEach(([subprojectId, read]) => {
          reads[subprojectId] = read;
        });
      }
      const changed = appendUnstampedIndexTargets(
        plan.changed || [],
        stamped.length ? known : [],
        peekEntries
      );
      const checks = [...plan.missing, ...changed];
      if (checks.length) {
        const results = await Promise.all(checks.map((target) => (
          ipcRenderer.invoke('load-one-subproject', target).catch(() => null)
        )));
        checks.forEach((target, index) => {
          reads[target.subprojectId] = readResultForCatchUp(results[index]);
        });
      }
      if (!stillCurrent()) return;
      const caughtUp = finishCatalogCatchUp(known, { ...plan, changed }, reads);
      if (!caughtUp.ok) {
        await loadProjectsFromDisk(known, generation);
        return;
      }
      if (!stillCurrent()) return;
      applyFlatProjects(caughtUp.projects);
    } catch (error) {
      console.error('Error loading projects:', error);
      if (!stillCurrent()) return;
      try {
        await loadProjectsFromDisk(known, generation);
      } catch (fallbackError) {
        console.error('Error loading projects from disk:', fallbackError);
        const kept = catalogWhenDiskUnreadable(known);
        if (kept.length && stillCurrent()) applyFlatProjects(kept);
      }
    }
  };

  const loadProskliseis = async () => {
    const generation = ++prosklisiLoadGenerationRef.current;
    try {
      const loadedProskliseis = await ipcRenderer.invoke('load-all-proskliseis', {
        includeModifications: true,
      });
      if (generation !== prosklisiLoadGenerationRef.current) return;
      if (!Array.isArray(loadedProskliseis)) return;
      setProskliseis((current) => (
        loadedProskliseis.length > 0 || current.length === 0
          ? loadedProskliseis
          : current
      ));
    } catch (error) {
      console.error('Error loading proskliseis:', error);
    }
  };

  const formatAmountOnBlur = (value) => {
    if (!value) return '';

    let cleaned = value.replace(/[^\d,.]/g, '');
    if (!/\d/.test(cleaned)) return '';

    let integerPart = '';
    let decimalPart = '';

    if (cleaned.includes('.') && cleaned.includes(',')) {
      if (cleaned.indexOf(',') < cleaned.lastIndexOf('.')) {
        let parts = cleaned.split('.');
        integerPart = parts[0].replace(/,/g, '');
        decimalPart = parts[parts.length - 1].slice(0, 2);
      } else {
        let parts = cleaned.split(',');
        integerPart = parts[0].replace(/\./g, '');
        decimalPart = parts[parts.length - 1].slice(0, 2);
      }
    } else if (cleaned.includes(',')) {
      let parts = cleaned.split(',');
      integerPart = parts[0];
      decimalPart = parts[1] ? parts[1].slice(0, 2) : '';
    } else if (cleaned.includes('.')) {
      let parts = cleaned.split('.');
      if (parts[0].length <= 3 && parts[1]) {
        integerPart = parts[0];
        decimalPart = parts[1].slice(0, 2);
      } else {
        integerPart = cleaned.replace(/\./g, '');
      }
    } else {
      integerPart = cleaned;
    }

    let formattedInteger = '';
    if (integerPart.length > 3) {
      for (let i = integerPart.length - 1, count = 0; i >= 0; i--, count++) {
        if (count > 0 && count % 3 === 0) {
          formattedInteger = '.' + formattedInteger;
        }
        formattedInteger = integerPart[i] + formattedInteger;
      }
    } else {
      formattedInteger = integerPart;
    }

    let result = formattedInteger;
    if (decimalPart) {
      result += ',' + decimalPart;
    }
    return result;
  };

  const diavgeiaFieldStyle = useCallback((field) => (
    diavgeiaAutoFilled.has(field)
      ? { borderColor: '#0d9488', background: '#f0fdfa' }
      : undefined
  ), [diavgeiaAutoFilled]);

  const handleDiavgeiaApply = useCallback(({
    fields,
    autoFilledKeys,
    diavgeiaMeta: meta,
    preview,
    pdf,
    pdfError,
    extracted,
  }) => {
    setFormData((prev) => {
      const next = mergeDiavgeiaFormFields(prev, fields, diavgeiaAutoFilled, extracted);
      next.diavgeiaAda = meta?.ada || '';
      next.diavgeiaMeta = meta || null;
      if (pdf?.path) {
        const already = (prev.entaxiPDFs || []).some((f) => (
          f.filePath === pdf.path || f.fileName === pdf.fileName
        ));
        if (!already) {
          next.entaxiPDFs = [
            ...(prev.entaxiPDFs || []),
            {
              fileName: pdf.fileName,
              filePath: pdf.path,
              tempId: `diavgeia_${Date.now()}`,
              fromDiavgeia: true,
            },
          ];
        }
      }
      return next;
    });
    setDiavgeiaAutoFilled(new Set(autoFilledKeys || []));
    setDiavgeiaMeta(meta || null);
    setDiavgeiaPreview(preview || null);
    showToast('Τα στοιχεία από τη Διαύγεια εφαρμόστηκαν στη φόρμα. Ελέγξτε τα πριν την αποθήκευση.', 'success');
    if (pdfError) {
      showToast(pdfError, 'error');
    }
  }, [showToast, diavgeiaAutoFilled]);

  const handleDiavgeiaClear = useCallback(() => {
    setDiavgeiaMeta(null);
    setDiavgeiaPreview(null);
    setDiavgeiaAutoFilled(new Set());
    setFormData((prev) => ({
      ...prev,
      diavgeiaAda: '',
      diavgeiaMeta: null,
      entaxiPDFs: (prev.entaxiPDFs || []).filter((f) => !f.fromDiavgeia),
    }));
  }, []);

  const handleInputChange = useCallback((field, value) => {
    setFormData((prev) => ({
      ...prev,
      [field]: value
    }));

    setErrors((prev) => {
      if (prev[field]) {
        return {
          ...prev,
          [field]: null
        };
      }
      return prev;
    });
  }, []);

  const handleAmountBlur = (field, value) => {
    const formatted = formatAmountOnBlur(value);
    setFormData(prev => ({
      ...prev,
      [field]: formatted
    }));
  };

  const handleSubprojectChange = (subprojectId, checked) => {
    setFormData(prev => {
      const currentIds = prev.subprojectIds || [];
      if (checked) {
        return {
          ...prev,
          subprojectIds: [...currentIds, subprojectId]
        };
      } else {
        return {
          ...prev,
          subprojectIds: currentIds.filter(id => id !== subprojectId)
        };
      }
    });
  };


  const handleFileSelect = async (field, title) => {
    try {
      const result = await safeFileDialog('select-multiple-files', title);
      if (result.success && !result.canceled && result.files && result.files.length > 0) {
        const currentFiles = formData[field] || [];
        const existingNames = currentFiles.map((f) => f.fileName).filter(Boolean);
        const incoming = result.files.map((f) => f.fileName);
        const { conflicts } = managedFiles.findNameConflicts(incoming, existingNames);
        let policy = 'keep-both';
        if (conflicts.length) {
          policy = await showFileConflictDialog({ fileNames: conflicts });
          if (!policy) return;
        }
        const planned = managedFiles.applyConflictPolicy(incoming, existingNames, policy);
        const timestamp = Date.now();
        const newFiles = result.files.map((file, index) => {
          const plan = planned[index] || { dest: file.fileName, replace: false };
          return {
            fileName: plan.dest || file.fileName,
            filePath: file.filePath,
            tempId: `${timestamp}_${index}_${Math.random().toString(36).substr(2, 9)}_${field}`
          };
        });
        const replacedKeys = new Set(
          planned.filter((row) => row.replace).map((row) => String(row.dest || row.original || '').toLowerCase())
        );
        setFormData(prev => {
          const current = prev[field] || [];
          const kept = policy === 'replace'
            ? current.filter((f) => !replacedKeys.has(String(f.fileName || '').toLowerCase()))
            : current;
          return { ...prev, [field]: [...kept, ...newFiles] };
        });
        setTimeout(() => setFileUpdateTrigger(prev => prev + 1), 0);
      }
    } catch (error) {
      console.error('Error selecting files:', error);
      showToast('Σφάλμα κατά την επιλογή αρχείων: ' + error.message, 'error');
    }
  };

  const handleFileRemove = (field, index) => {
    setFormData(prev => ({
      ...prev,
      [field]: prev[field].filter((_, i) => i !== index)
    }));
  };

  const handleProjectSearch = (value) => {
    setProjectSearchTerm(value);
    setShowProjectDropdown(true);
  };

  const handleAddLinkedProject = (project) => {
    setFormData((prev) => {
      const current = prev.linkedProjects || [];
      const already = current.some((p) => (
        (project.projectId && p.projectId === project.projectId)
        || p.projectTitle === project.projectTitle
      ));
      if (already) return prev;
      const nextLinks = [...current, {
        projectId: project.projectId,
        projectTitle: project.projectTitle
      }];
      return {
        ...prev,
        ...entaxiCatalog.buildEntaxiLinkSnapshot(nextLinks, prev.subprojectIds)
      };
    });
    setProjectSearchTerm('');
    setShowProjectDropdown(false);
  };

  const handleRemoveLinkedProject = (project) => {
    setFormData((prev) => {
      const idsToDrop = new Set(
        (project.subprojects || []).map((s) => s.subprojectId).filter(Boolean)
      );
      const nextLinks = (prev.linkedProjects || []).filter((p) => (
        !entaxiCatalog.isSameEntaxiLinkedProject(p, project)
      ));
      const nextIds = nextLinks.length
        ? (prev.subprojectIds || []).filter((id) => !idsToDrop.has(id))
        : [];
      return {
        ...prev,
        ...entaxiCatalog.buildEntaxiLinkSnapshot(nextLinks, nextIds)
      };
    });
  };

  const handleProjectSelect = (project) => {
    handleAddLinkedProject(project);
  };

  const handleInputFocus = () => {
    setShowProjectDropdown(true);
  };

  const handleInputBlur = () => {
    // Delay hiding dropdown to allow for clicks
    setTimeout(() => {
      setShowProjectDropdown(false);
    }, 200);
  };

  const validateForm = () => {
    const newErrors = entaxiCatalog.collectEntaxiRequiredErrors(formData, {
      isNew: !editingEntaxi,
    });
    setErrors(newErrors);
    return Object.keys(newErrors).length === 0;
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    
    if (!validateForm()) {
      return;
    }

    setLoading(true);

    try {
      // Prepare entaxi data with file paths
      // Separate new files (with filePath) from existing files (without filePath)
      const newEntaxiFiles = (formData.entaxiPDFs || []).filter(file => file.filePath);
      const existingEntaxiFiles = (formData.entaxiPDFs || []).filter(file => file.isExisting);
      
      const newApprovalFiles = (formData.approvalPDFs || []).filter(file => file.filePath);
      const existingApprovalFiles = (formData.approvalPDFs || []).filter(file => file.isExisting);

      const linkSnap = entaxiCatalog.pruneEntaxiLinkSnapshot(
        linkedProjectBlocks.map((block) => ({
          projectId: block.projectId,
          projectTitle: block.projectTitle,
          subprojectIds: (block.subprojects || []).map((s) => s.subprojectId).filter(Boolean),
        })),
        formData.subprojectIds
      );
      const entaxiData = {
        ...formData,
        ...linkSnap,
        entaxiId: editingEntaxi ? editingEntaxi.entaxiId : uuidv4(),
        createdAt: editingEntaxi ? editingEntaxi.createdAt : new Date().toISOString(),
        updatedAt: new Date().toISOString(),
        modifications: editingEntaxi ? editingEntaxi.modifications || [] : [],
        // Send only NEW files to be uploaded (with filePath)
        entaxiPDFs: newEntaxiFiles,
        approvalPDFs: newApprovalFiles,
        // Send existing files as file names list for preservation
        existingEntaxiFiles: existingEntaxiFiles.map(f => f.fileName),
        existingApprovalFiles: existingApprovalFiles.map(f => f.fileName),
        prosklisiId: formData.prosklisiId || null,
        opsCode: formData.opsCode || '',
        legalCommitmentDeadline: formData.legalCommitmentDeadline || '',
        startDate: formData.startDate || '',
        endDate: formData.endDate || '',
        beneficiary: formData.beneficiary || '',
        diavgeiaAda: diavgeiaMeta?.ada || formData.diavgeiaAda || '',
        diavgeiaMeta: diavgeiaMeta || null,
        diavgeiaAcceptanceAda: editingEntaxi?.diavgeiaAcceptanceAda || '',
        diavgeiaAcceptanceMeta: editingEntaxi?.diavgeiaAcceptanceMeta || null,
        diavgeiaAcceptanceMetas: Array.isArray(editingEntaxi?.diavgeiaAcceptanceMetas)
          ? editingEntaxi.diavgeiaAcceptanceMetas
          : undefined,
        documentRegistry: (() => {
          const existingRegistry = editingEntaxi?.documentRegistry || [];
          const nonDiavgeia = existingRegistry.filter((e) => e?.source !== 'diavgeia');
          const entry = diavgeiaMeta?.ada
            ? buildEntaxiDiavgeiaRegistryEntry(diavgeiaPreview || diavgeiaMeta, { roleLabel: 'Ένταξη' })
            : null;
          return entry ? [...nonDiavgeia, entry] : nonDiavgeia;
        })(),
      };

      const mailIntent = !editingEntaxi && mailChoice && mailChoice.sendNow ? mailChoice : null;
      let intentToSave = mailIntent;
      if (mailIntent) {
        const picked = mailRecipientsFromChoice(mailIntent);
        if (picked.invalidPending) {
          showToast('Το email που γράψατε δεν είναι έγκυρο. Διορθώστε το ή σβήστε το.', 'warning');
          return;
        }
        if (!picked.usernames.length && !picked.emails.length) {
          showToast('Διαλέξτε τουλάχιστον έναν παραλήπτη πριν την αποστολή.', 'warning');
          return;
        }
        intentToSave = { ...mailIntent, usernames: picked.usernames, emails: picked.emails };
      }
      await onSave(entaxiData, intentToSave);
    } catch (error) {
      console.error('Error submitting form:', error);
    } finally {
      setLoading(false);
    }
  };

  if (!isOpen) return null;

  const handleDismiss = () => {
    onClose();
  };

  return createPortal(
    <FormOverlay
      ref={overlayRef}
      style={suspended ? { display: 'none' } : undefined}
      onScroll={() => {
        if (restoringScrollRef.current) return;
        overlayScrollRef.current = overlayRef.current?.scrollTop || 0;
      }}
      onClick={(e) => {
        if (e.target === e.currentTarget) {
          handleDismiss();
        }
      }}
    >
      <FormContainer ref={formBoxRef}>
        <FormHero>
          <HeroText>
            <HeroEyebrow>Εντάξεις έργων</HeroEyebrow>
            <FormTitle>
              {editingEntaxi ? 'Επεξεργασία ένταξης' : 'Νέα ένταξη έργου'}
            </FormTitle>
            <HeroSubtitle>
              {editingEntaxi
                ? 'Ενημερώστε τα στοιχεία της ένταξης, τις συσχετίσεις και τα συνοδευτικά αρχεία.'
                : 'Καταχωρίστε τα βασικά στοιχεία της ένταξης και συνδέστε την με έργο ή πρόσκληση αν χρειάζεται.'}
            </HeroSubtitle>
          </HeroText>
          <HeroActions>
            <CloseButton type="button" data-testid="ent-form-close" onClick={handleDismiss}>
              Κλείσιμο
            </CloseButton>
          </HeroActions>
        </FormHero>

        <FormBody>
          <TheForm onSubmit={handleSubmit}>
            <EntaxiDiavgeiaSection
              mode="new"
              initialAda={diavgeiaMeta?.ada || formData.diavgeiaAda || ''}
              initialConfirmedMeta={diavgeiaMeta}
              onApply={handleDiavgeiaApply}
              onClear={handleDiavgeiaClear}
            />
            <Section>
              <SectionHead>
                <SectionTitle>Βασικά στοιχεία</SectionTitle>
                <SectionHint>Υποχρεωτικά πεδία με αστερίσκο</SectionHint>
              </SectionHead>
              <FormGrid>
                <FormGroup>
                  <Label>
                    Ημερομηνία εγγράφου
                    <RequiredMark>*</RequiredMark>
                  </Label>
                  <Input
                    type="date"
                    value={formData.documentDate}
                    onChange={(e) => handleInputChange('documentDate', e.target.value)}
                    style={diavgeiaFieldStyle('documentDate')}
                    data-testid="ent-field-documentDate"
                  />
                  {errors.documentDate && <ErrorMessage>{errors.documentDate}</ErrorMessage>}
                </FormGroup>

                <FormGroup>
                  <Label>
                    Ποσό χρηματοδότησης (€)
                    <RequiredMark>*</RequiredMark>
                  </Label>
                  <Input
                    type="text"
                    value={formData.initialAmount}
                    onChange={(e) => handleInputChange('initialAmount', e.target.value)}
                    onBlur={(e) => handleAmountBlur('initialAmount', e.target.value)}
                    placeholder="π.χ. 150.000,00"
                    style={diavgeiaFieldStyle('initialAmount')}
                    data-testid="ent-field-initialAmount"
                  />
                  {errors.initialAmount && <ErrorMessage>{errors.initialAmount}</ErrorMessage>}
                </FormGroup>

                <FormGroup fullWidth>
                  <Label>
                    Φορέας χρηματοδότησης
                    <RequiredMark>*</RequiredMark>
                  </Label>
                  <Input
                    type="text"
                    value={formData.fundingAuthority}
                    onChange={(e) => handleInputChange('fundingAuthority', e.target.value)}
                    placeholder="π.χ. ΕΣΠΑ 2021-2027"
                    style={diavgeiaFieldStyle('fundingAuthority')}
                    data-testid="ent-field-fundingAuthority"
                  />
                  {errors.fundingAuthority && <ErrorMessage>{errors.fundingAuthority}</ErrorMessage>}
                </FormGroup>

                <FormGroup fullWidth>
                  <Label>
                    Θέμα εγγράφου
                    <RequiredMark>*</RequiredMark>
                  </Label>
                  <TextArea
                    value={formData.subject}
                    onChange={(e) => handleInputChange('subject', e.target.value)}
                    placeholder="Ένταξη της Πράξης «...» με Κωδικό ΟΠΣ ... στο «...»"
                    rows={4}
                    style={diavgeiaFieldStyle('subject')}
                    data-testid="ent-field-subject"
                  />
                  {errors.subject && <ErrorMessage>{errors.subject}</ErrorMessage>}
                </FormGroup>

                <FormGroup>
                  <Label>Κωδικός ΟΠΣ</Label>
                  <Input
                    type="text"
                    value={formData.opsCode}
                    onChange={(e) => handleInputChange('opsCode', e.target.value)}
                    placeholder="π.χ. 5225302"
                    style={diavgeiaFieldStyle('opsCode')}
                    data-testid="ent-field-opsCode"
                  />
                </FormGroup>

                <FormGroup>
                  <Label>Προθεσμία νομικής δέσμευσης (NoΔε)</Label>
                  <Input
                    type="date"
                    value={formData.legalCommitmentDeadline}
                    onChange={(e) => handleInputChange('legalCommitmentDeadline', e.target.value)}
                    style={diavgeiaFieldStyle('legalCommitmentDeadline')}
                    data-testid="ent-field-legalCommitmentDeadline"
                  />
                  <FieldHint>
                    Μέχρι αυτή την ημερομηνία πρέπει να έχει γίνει σύμβαση για τα υποέργα της ένταξης.
                    {diavgeiaMeta && !formData.legalCommitmentDeadline
                      ? (diavgeiaMeta.extracted?.noObligationDeadline
                        ? ' Στο έγγραφο της Διαύγειας αναφέρεται ότι δεν υπάρχει τέτοια προθεσμία.'
                        : ' Στο κείμενο του αρχείου δεν βρέθηκε ημερομηνία ΝοΔε — συμπληρώστε την χειροκίνητα αν υπάρχει.')
                      : ''}
                  </FieldHint>
                </FormGroup>

                <FormGroup>
                  <Label>Έναρξη πράξης</Label>
                  <Input
                    type="date"
                    value={formData.startDate}
                    onChange={(e) => handleInputChange('startDate', e.target.value)}
                    style={diavgeiaFieldStyle('startDate')}
                    data-testid="ent-field-startDate"
                  />
                </FormGroup>

                <FormGroup>
                  <Label>Λήξη πράξης</Label>
                  <Input
                    type="date"
                    value={formData.endDate}
                    onChange={(e) => handleInputChange('endDate', e.target.value)}
                    style={diavgeiaFieldStyle('endDate')}
                    data-testid="ent-field-endDate"
                  />
                </FormGroup>

                <FormGroup fullWidth>
                  <Label>Δικαιούχος</Label>
                  <Input
                    type="text"
                    value={formData.beneficiary}
                    onChange={(e) => handleInputChange('beneficiary', e.target.value)}
                    placeholder="π.χ. Δήμος Αρχανών–Αστερουσίων"
                    style={diavgeiaFieldStyle('beneficiary')}
                    data-testid="ent-field-beneficiary"
                  />
                </FormGroup>
              </FormGrid>
            </Section>

            <Section>
              <SectionHead>
                <SectionTitle>Συσχετίσεις</SectionTitle>
                <SectionHint>Προαιρετικά</SectionHint>
              </SectionHead>
              <FormGrid>
                <FormGroup fullWidth>
                  <Label>Συσχέτιση με έργα</Label>
                  <SearchableDropdownContainer>
                    <SearchInput
                      type="text"
                      value={projectSearchTerm}
                      onChange={(e) => handleProjectSearch(e.target.value)}
                      onFocus={handleInputFocus}
                      onBlur={handleInputBlur}
                      placeholder="Αναζητήστε και προσθέστε έργο..."
                      data-testid="ent-link-project-search"
                    />
                    {showProjectDropdown && filteredProjects.length > 0 && (
                      <DropdownList>
                        {filteredProjects
                          .filter((project) => !(formData.linkedProjects || []).some((p) => (
                            (project.projectId && p.projectId === project.projectId)
                            || p.projectTitle === project.projectTitle
                          )))
                          .map((project) => (
                          <DropdownItem
                            key={project.projectId}
                            data-testid={`ent-link-option-${project.projectId}`}
                            onMouseDown={(e) => e.preventDefault()}
                            onClick={() => handleProjectSelect(project)}
                          >
                            {project.projectTitle}
                          </DropdownItem>
                        ))}
                      </DropdownList>
                    )}
                  </SearchableDropdownContainer>
                  <FieldHint>
                    Μπορείτε να συνδέσετε περισσότερα του ενός έργα και να επιλέξετε υποέργα από το καθένα.
                  </FieldHint>
                  {linkedProjectBlocks.map((block) => (
                    <LinkedProjectBlock
                      key={block.projectId || block.projectTitle}
                      data-testid={`ent-linked-project-${block.projectId || 'title'}`}
                    >
                      <LinkedProjectHead>
                        <LinkedProjectTitle>{block.projectTitle}</LinkedProjectTitle>
                        <RemoveFileButton
                          type="button"
                          data-testid={`ent-unlink-project-${block.projectId || 'title'}`}
                          onClick={() => handleRemoveLinkedProject(block)}
                        >
                          Αφαίρεση
                        </RemoveFileButton>
                      </LinkedProjectHead>
                      {block.subprojects.length > 0 ? (
                        <MultiSelect>
                          {block.subprojects.map((subproject) => (
                            <CheckboxItem key={subproject.subprojectId}>
                              <Checkbox
                                type="checkbox"
                                data-testid={`ent-sub-${subproject.subprojectId}`}
                                checked={(formData.subprojectIds || []).includes(subproject.subprojectId)}
                                onChange={(e) =>
                                  handleSubprojectChange(subproject.subprojectId, e.target.checked)
                                }
                              />
                              <span>{subproject.subprojectTitle}</span>
                            </CheckboxItem>
                          ))}
                        </MultiSelect>
                      ) : (
                        <FieldHint>Δεν βρέθηκαν υποέργα για αυτό το έργο.</FieldHint>
                      )}
                    </LinkedProjectBlock>
                  ))}
                </FormGroup>

                <FormGroup fullWidth>
                  <Label>Συσχέτιση με πρόσκληση</Label>
                  {selectedProsklisi && (
                    <LinkedProjectBlock data-testid="ent-form-prosklisi-selected">
                      <LinkedProjectHead>
                        <LinkedProjectTitle>{selectedProsklisi.title}</LinkedProjectTitle>
                        <RemoveFileButton
                          type="button"
                          data-testid="ent-form-prosklisi-clear"
                          onClick={() => handleInputChange('prosklisiId', '')}
                        >
                          Αφαίρεση
                        </RemoveFileButton>
                      </LinkedProjectHead>
                      {prosklisiPickerMeta(selectedProsklisi) && (
                        <ProsklisiPickMeta>{prosklisiPickerMeta(selectedProsklisi)}</ProsklisiPickMeta>
                      )}
                    </LinkedProjectBlock>
                  )}
                  {!selectedProsklisi && formData.prosklisiId && (
                    <LinkedProjectBlock data-testid="ent-form-prosklisi-selected">
                      <LinkedProjectHead>
                        <LinkedProjectTitle>Η πρόσκληση δεν βρίσκεται πια στον κατάλογο</LinkedProjectTitle>
                        <RemoveFileButton
                          type="button"
                          data-testid="ent-form-prosklisi-clear"
                          onClick={() => handleInputChange('prosklisiId', '')}
                        >
                          Αφαίρεση
                        </RemoveFileButton>
                      </LinkedProjectHead>
                    </LinkedProjectBlock>
                  )}
                  <SearchableDropdownContainer>
                    <SearchInput
                      type="text"
                      value={prosklisiSearchTerm}
                      onChange={(e) => {
                        setProsklisiSearchTerm(e.target.value);
                        setShowProsklisiDropdown(true);
                      }}
                      onFocus={() => {
                        if (prosklisiBlurTimerRef.current) {
                          clearTimeout(prosklisiBlurTimerRef.current);
                          prosklisiBlurTimerRef.current = null;
                        }
                        setShowProsklisiDropdown(true);
                      }}
                      onBlur={() => {
                        prosklisiBlurTimerRef.current = setTimeout(() => {
                          setShowProsklisiDropdown(false);
                        }, 200);
                      }}
                      placeholder="Τίτλος, κωδικός, άξονας, πηγή ή ΑΔΑ..."
                      data-testid="ent-form-prosklisi-search"
                    />
                    {showProsklisiDropdown && prosklisiQuery && (
                      <DropdownList
                        data-testid="ent-form-prosklisi-results"
                        onMouseDown={(e) => e.preventDefault()}
                      >
                        {visibleProskliseis.length === 0 ? (
                          <ProsklisiPickEmpty>Δεν βρέθηκε πρόσκληση με αυτά τα στοιχεία.</ProsklisiPickEmpty>
                        ) : visibleProskliseis.map((prosklisi) => (
                          <DropdownItem
                            key={prosklisi.prosklisiId}
                            data-testid={`ent-form-prosklisi-option-${prosklisi.prosklisiId}`}
                            onMouseDown={(e) => e.preventDefault()}
                            onClick={() => {
                              handleInputChange('prosklisiId', prosklisi.prosklisiId);
                              setProsklisiSearchTerm('');
                              setShowProsklisiDropdown(false);
                            }}
                          >
                            <ProsklisiPickTitle>{prosklisi.title}</ProsklisiPickTitle>
                            {prosklisiPickerMeta(prosklisi) && (
                              <ProsklisiPickMeta>{prosklisiPickerMeta(prosklisi)}</ProsklisiPickMeta>
                            )}
                          </DropdownItem>
                        ))}
                        {filteredProskliseis.length > PROSKLISI_PICK_LIMIT && (
                          <ProsklisiPickEmpty>
                            Εμφανίζονται οι πρώτες {PROSKLISI_PICK_LIMIT}. Στενέψτε την αναζήτηση.
                          </ProsklisiPickEmpty>
                        )}
                      </DropdownList>
                    )}
                  </SearchableDropdownContainer>
                  <FieldHint>
                    Αναζήτηση όπως στον κατάλογο προσκλήσεων: τίτλος, κωδικός, άξονας, πηγή, κατάσταση, συνδεδεμένο έργο και ΑΔΑ. Η σύνδεση εμφανίζει σχετικό κουμπί στις κάρτες των υποέργων.
                  </FieldHint>
                </FormGroup>
              </FormGrid>
            </Section>

            <Section>
              <SectionHead>
                <SectionTitle>Αρχεία</SectionTitle>
                <SectionHint>PDF ή Word</SectionHint>
              </SectionHead>
              <FormGrid>
                <FormGroup>
                  <Label>
                    Αρχεία ένταξης
                    {!editingEntaxi && <RequiredMark>*</RequiredMark>}
                  </Label>
                  <FileZone>
                    <FileSelectButton
                      type="button"
                      onClick={() =>
                        handleFileSelect('entaxiPDFs', 'Επιλογή Αρχείων Ένταξης (PDF, Word)')
                      }
                    >
                      Προσθήκη αρχείων
                    </FileSelectButton>
                    {formData.entaxiPDFs.length > 0 && (
                      <FileList>
                        {formData.entaxiPDFs.map((file, index) => {
                          const uniqueKey = file.tempId || file.fileName || `entaxi-${index}`;
                          return (
                            <FileItem key={uniqueKey}>
                              <FileName title={file.fileName}>{file.fileName}</FileName>
                              <RemoveFileButton
                                type="button"
                                onClick={() => handleFileRemove('entaxiPDFs', index)}
                              >
                                Αφαίρεση
                              </RemoveFileButton>
                            </FileItem>
                          );
                        })}
                      </FileList>
                    )}
                    {editingEntaxi &&
                      editingEntaxi.entaxiPDF &&
                      formData.entaxiPDFs.length === 0 && (
                        <ExistingFileNote>
                          Τρέχον αρχείο: {editingEntaxi.entaxiPDF}
                        </ExistingFileNote>
                      )}
                  </FileZone>
                  {errors.entaxiPDFs && <ErrorMessage>{errors.entaxiPDFs}</ErrorMessage>}
                </FormGroup>

                <FormGroup>
                  <Label>Αποδοχή χρηματοδότησης</Label>
                  <FileZone>
                    <FileSelectButton
                      type="button"
                      data-testid="ent-form-approval-add"
                      onClick={() =>
                        handleFileSelect('approvalPDFs', {
                          title: 'Επιλογή αρχείων αποδοχής χρηματοδότησης',
                          allFileTypes: true,
                        })
                      }
                    >
                      Προσθήκη αρχείων
                    </FileSelectButton>
                    {formData.approvalPDFs.length > 0 && (
                      <FileCountBadge>
                        {formData.approvalPDFs.length} αρχείο(α) επιλεγμένο(α)
                      </FileCountBadge>
                    )}
                    {formData.approvalPDFs.length > 0 && (
                      <FileList>
                        {formData.approvalPDFs.map((file, index) => {
                          const uniqueKey = file.tempId || file.fileName || `approval-${index}`;
                          return (
                            <FileItem key={uniqueKey}>
                              <FileName title={file.fileName}>{file.fileName}</FileName>
                              <RemoveFileButton
                                type="button"
                                onClick={() => handleFileRemove('approvalPDFs', index)}
                              >
                                Αφαίρεση
                              </RemoveFileButton>
                            </FileItem>
                          );
                        })}
                      </FileList>
                    )}
                    {editingEntaxi &&
                      editingEntaxi.approvalPDF &&
                      formData.approvalPDFs.length === 0 && (
                        <ExistingFileNote>
                          Τρέχον αρχείο: {editingEntaxi.approvalPDF}
                        </ExistingFileNote>
                      )}
                  </FileZone>
                </FormGroup>
              </FormGrid>
            </Section>

            <Section>
              <SectionHead>
                <SectionTitle>Σχόλια</SectionTitle>
                <SectionHint>Προαιρετικά</SectionHint>
              </SectionHead>
              <FormGroup fullWidth>
                <Label>Παρατηρήσεις</Label>
                <TextArea
                  value={formData.comments}
                  onChange={(e) => handleInputChange('comments', e.target.value)}
                  placeholder="Επιπλέον πληροφορίες..."
                  rows={3}
                />
              </FormGroup>
            </Section>

            {!editingEntaxi ? <EntaxiMailPanel variant="form" onChange={setMailChoice} /> : null}

            <ButtonContainer>
              <Button type="button" onClick={handleDismiss} disabled={loading}>
                Ακύρωση
              </Button>
              <Button type="submit" primary disabled={loading} data-testid="ent-form-save">
                {loading ? 'Αποθήκευση...' : 'Αποθήκευση'}
              </Button>
            </ButtonContainer>
          </TheForm>
        </FormBody>
      </FormContainer>
    </FormOverlay>,
    document.body
  );
}

export default EntaxisForm;
