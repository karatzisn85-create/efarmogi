import React, { useCallback, useEffect, useMemo, useState } from 'react';
import styled from 'styled-components';
import { showConfirm } from '../utils/confirmModal';

const ipcRenderer = window.electronAPI;

const Overlay = styled.div`
  position: fixed;
  top: 0; left: 0; right: 0; bottom: 0;
  background: rgba(0,0,0,0.5);
  display: flex;
  align-items: center;
  justify-content: center;
  z-index: 9000;
`;

const Panel = styled.div`
  background: white;
  border-radius: 16px;
  padding: 28px 32px;
  width: 640px;
  max-width: 95vw;
  max-height: 85vh;
  overflow-y: auto;
  box-shadow: 0 20px 60px rgba(0,0,0,0.25);
`;

const Header = styled.div`
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 12px;
  margin-bottom: 20px;
`;

const Title = styled.h2`
  margin: 0 0 6px 0;
  font-size: 20px;
  color: #0f172a;
  font-weight: 700;
`;

const Subtitle = styled.p`
  margin: 0;
  font-size: 13px;
  color: #64748b;
  line-height: 1.5;
`;

const CloseBtn = styled.button`
  background: none;
  border: none;
  font-size: 22px;
  cursor: pointer;
  color: #64748b;
  padding: 4px 8px;
  border-radius: 6px;
  flex-shrink: 0;
  &:hover { background: #f1f5f9; }
`;

const AddRow = styled.div`
  display: flex;
  gap: 8px;
  margin-bottom: 12px;
  flex-wrap: wrap;
`;

const Input = styled.input`
  flex: 1;
  min-width: 160px;
  padding: 9px 12px;
  border: 1.5px solid #d1d5db;
  border-radius: 8px;
  font-size: 14px;
  font-family: inherit;
  box-sizing: border-box;
  &:focus {
    outline: none;
    border-color: #6366f1;
    box-shadow: 0 0 0 3px rgba(99,102,241,0.1);
  }
`;

const PrimaryBtn = styled.button`
  padding: 9px 16px;
  border: none;
  border-radius: 8px;
  background: linear-gradient(135deg, #be185d, #ec4899);
  color: white;
  font-weight: 600;
  font-size: 13px;
  cursor: pointer;
  white-space: nowrap;
  font-family: inherit;
  &:disabled { opacity: 0.55; cursor: not-allowed; }
`;

const GhostBtn = styled.button`
  padding: 8px 14px;
  border: 1px solid #d1d5db;
  border-radius: 8px;
  background: white;
  color: #334155;
  font-weight: 600;
  font-size: 13px;
  cursor: pointer;
  font-family: inherit;
  &:hover { background: #f8fafc; }
  &:disabled { opacity: 0.55; cursor: not-allowed; }
`;

const List = styled.ul`
  list-style: none;
  margin: 0;
  padding: 0;
  border: 1px solid #e2e8f0;
  border-radius: 10px;
  overflow: hidden;
`;

const ListItem = styled.li`
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  padding: 10px 14px;
  border-bottom: 1px solid #f1f5f9;
  &:last-child { border-bottom: none; }
`;

const Who = styled.div`
  min-width: 0;
`;

const Name = styled.div`
  font-size: 14px;
  color: #1e293b;
  font-weight: 650;
`;

const Mail = styled.div`
  font-size: 13px;
  color: #64748b;
  word-break: break-all;
`;

const RowActions = styled.div`
  display: flex;
  gap: 6px;
  flex-shrink: 0;
`;

const RemoveBtn = styled.button`
  background: none;
  border: 1px solid #fecaca;
  color: #dc2626;
  border-radius: 6px;
  padding: 4px 10px;
  font-size: 12px;
  cursor: pointer;
  font-family: inherit;
  &:hover { background: #fef2f2; }
  &:disabled { opacity: 0.5; cursor: not-allowed; }
`;

const EmptyHint = styled.div`
  padding: 24px 16px;
  text-align: center;
  color: #94a3b8;
  font-size: 13px;
  border: 1px dashed #cbd5e1;
  border-radius: 10px;
`;

const StatusMsg = styled.div`
  margin-top: 12px;
  font-size: 13px;
  color: ${(p) => (p.$error ? '#dc2626' : '#059669')};
`;

function ExternalEmailCatalog({ onClose, currentUser }) {
  const [contacts, setContacts] = useState([]);
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [editingId, setEditingId] = useState('');
  const [query, setQuery] = useState('');
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');
  const actingUsername = currentUser?.username || '';

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const res = await ipcRenderer.invoke('list-external-emails', { actingUsername });
      if (!res?.success) {
        setError(res?.error || 'Σφάλμα φόρτωσης');
        return;
      }
      setContacts(res.contacts || []);
    } catch (e) {
      setError(e.message || 'Σφάλμα φόρτωσης');
    } finally {
      setLoading(false);
    }
  }, [actingUsername]);

  useEffect(() => {
    load();
  }, [load]);

  const visible = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return contacts;
    return contacts.filter((row) => (
      String(row.name || '').toLowerCase().includes(q)
      || String(row.email || '').toLowerCase().includes(q)
    ));
  }, [contacts, query]);

  const resetForm = () => {
    setName('');
    setEmail('');
    setEditingId('');
  };

  const handleSave = async () => {
    setSaving(true);
    setError('');
    setSuccess('');
    try {
      const res = await ipcRenderer.invoke('save-external-email', {
        actingUsername,
        contact: { id: editingId || undefined, name, email }
      });
      if (!res?.success) {
        setError(res?.error || 'Δεν αποθηκεύτηκε');
        return;
      }
      setContacts(res.contacts || []);
      resetForm();
      setSuccess(editingId ? 'Η εγγραφή ενημερώθηκε' : 'Η εγγραφή προστέθηκε');
    } catch (e) {
      setError(e.message || 'Δεν αποθηκεύτηκε');
    } finally {
      setSaving(false);
    }
  };

  const handleEdit = (row) => {
    setEditingId(row.id);
    setName(row.name || '');
    setEmail(row.email || '');
    setError('');
    setSuccess('');
  };

  const handleDelete = async (row) => {
    const ok = await showConfirm({
      title: 'Διαγραφή',
      message: `Να αφαιρεθεί ο «${row.name}»;`,
      confirmLabel: 'Διαγραφή',
      danger: true
    });
    if (!ok) return;
    setSaving(true);
    setError('');
    setSuccess('');
    try {
      const res = await ipcRenderer.invoke('delete-external-email', {
        actingUsername,
        id: row.id
      });
      if (!res?.success) {
        setError(res?.error || 'Δεν διαγράφηκε');
        return;
      }
      setContacts(res.contacts || []);
      if (editingId === row.id) resetForm();
      setSuccess('Η εγγραφή αφαιρέθηκε');
    } catch (e) {
      setError(e.message || 'Δεν διαγράφηκε');
    } finally {
      setSaving(false);
    }
  };

  return (
    <Overlay onClick={onClose}>
      <Panel data-testid="external-email-catalog" onClick={(e) => e.stopPropagation()}>
        <Header>
          <div>
            <Title>Κατάλογος emails (Εκτός Εφαρμογής)</Title>
            <Subtitle>
              Επωνυμίες και email συνεργατών που δεν έχουν λογαριασμό στην εφαρμογή.
            </Subtitle>
          </div>
          <CloseBtn type="button" onClick={onClose} aria-label="Κλείσιμο">×</CloseBtn>
        </Header>

        <AddRow>
          <Input
            data-testid="external-email-name"
            placeholder="Επωνυμία"
            value={name}
            disabled={loading || saving}
            onChange={(e) => setName(e.target.value)}
          />
          <Input
            data-testid="external-email-address"
            placeholder="Email"
            value={email}
            disabled={loading || saving}
            onChange={(e) => setEmail(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') handleSave();
            }}
          />
          <PrimaryBtn
            type="button"
            data-testid="external-email-save"
            disabled={loading || saving}
            onClick={handleSave}
          >
            {editingId ? 'Αποθήκευση' : 'Προσθήκη'}
          </PrimaryBtn>
          {editingId ? (
            <GhostBtn type="button" disabled={saving} onClick={resetForm}>Άκυρο</GhostBtn>
          ) : null}
        </AddRow>

        <Input
          placeholder="Αναζήτηση"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          style={{ width: '100%', marginBottom: 16 }}
        />

        {loading ? (
          <EmptyHint>Φόρτωση…</EmptyHint>
        ) : visible.length === 0 ? (
          <EmptyHint>
            {contacts.length ? 'Δεν βρέθηκε εγγραφή.' : 'Ο κατάλογος είναι άδειος.'}
          </EmptyHint>
        ) : (
          <List>
            {visible.map((row) => (
              <ListItem key={row.id} data-testid={`external-email-${row.email}`}>
                <Who>
                  <Name>{row.name}</Name>
                  <Mail>{row.email}</Mail>
                </Who>
                <RowActions>
                  <GhostBtn type="button" disabled={saving} onClick={() => handleEdit(row)}>
                    Διόρθωση
                  </GhostBtn>
                  <RemoveBtn
                    type="button"
                    data-testid={`external-email-delete-${row.email}`}
                    disabled={saving}
                    onClick={() => handleDelete(row)}
                  >
                    Διαγραφή
                  </RemoveBtn>
                </RowActions>
              </ListItem>
            ))}
          </List>
        )}

        {error ? <StatusMsg $error data-testid="external-email-error">{error}</StatusMsg> : null}
        {success ? <StatusMsg>{success}</StatusMsg> : null}
      </Panel>
    </Overlay>
  );
}

export default ExternalEmailCatalog;
