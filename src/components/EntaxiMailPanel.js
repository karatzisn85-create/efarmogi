import React, { useEffect, useRef, useState } from 'react';
import styled from 'styled-components';

const ipcRenderer = window.electronAPI;

const Box = styled.section`
  margin-top: 0.4rem;
  padding: 0.9rem 1rem 1rem;
  border: 1px solid #c7d2fe;
  border-radius: 14px;
  background: linear-gradient(180deg, #f5f3ff 0%, #ffffff 42%);
`;

const Title = styled.h3`
  margin: 0;
  font-size: 0.98rem;
  color: #312e81;
`;

const Hint = styled.p`
  margin: 0.35rem 0 0.75rem;
  color: #64748b;
  font-size: 0.82rem;
  line-height: 1.45;
`;

const Field = styled.input`
  width: 100%;
  box-sizing: border-box;
  border: 1px solid #c7d2fe;
  border-radius: 10px;
  padding: 0.55rem 0.7rem;
  font-family: inherit;
  font-size: 0.9rem;
  margin-bottom: 0.65rem;
`;

const Label = styled.div`
  margin: 0.15rem 0 0.35rem;
  color: #312e81;
  font-size: 0.78rem;
  font-weight: 800;
`;

const UserList = styled.div`
  max-height: 168px;
  overflow: auto;
  border: 1px solid #e0e7ff;
  border-radius: 10px;
  background: #fff;
  margin-bottom: 0.7rem;
`;

const UserRow = styled.label`
  display: flex;
  gap: 0.5rem;
  align-items: flex-start;
  padding: 0.42rem 0.7rem;
  border-bottom: 1px solid #eef2ff;
  font-size: 0.84rem;
  color: #1e1b4b;
  cursor: pointer;
  &:last-child { border-bottom: none; }
  &[data-disabled='true'] {
    color: #94a3b8;
    cursor: default;
  }
`;

const AddRow = styled.div`
  display: flex;
  gap: 0.45rem;
  margin-bottom: 0.55rem;
`;

const AddButton = styled.button`
  border: none;
  border-radius: 10px;
  padding: 0.55rem 0.8rem;
  background: #4f46e5;
  color: #fff;
  font-family: inherit;
  font-size: 0.82rem;
  font-weight: 700;
  cursor: pointer;
  white-space: nowrap;
  &:disabled { opacity: 0.5; cursor: default; }
`;

const Chips = styled.div`
  display: flex;
  flex-wrap: wrap;
  gap: 0.35rem;
  margin-bottom: 0.65rem;
`;

const Chip = styled.span`
  display: inline-flex;
  align-items: center;
  gap: 0.3rem;
  background: #eef2ff;
  color: #312e81;
  border: 1px solid #c7d2fe;
  border-radius: 999px;
  padding: 0.18rem 0.45rem 0.18rem 0.65rem;
  font-size: 0.78rem;
  font-weight: 700;
`;

const ChipX = styled.button`
  border: none;
  background: transparent;
  color: #4338ca;
  font-family: inherit;
  font-size: 0.9rem;
  line-height: 1;
  cursor: pointer;
  padding: 0 0.15rem;
`;

const Check = styled.label`
  display: flex;
  align-items: flex-start;
  gap: 0.45rem;
  margin: 0.35rem 0;
  color: #1e1b4b;
  font-size: 0.84rem;
  font-weight: 600;
  line-height: 1.4;
`;

const Quiet = styled.button`
  margin-top: 0.35rem;
  border: none;
  background: none;
  color: #4f46e5;
  font-family: inherit;
  font-size: 0.8rem;
  font-weight: 700;
  cursor: pointer;
  padding: 0;
  text-decoration: underline;
  text-underline-offset: 2px;
`;

const Warn = styled.p`
  margin: 0.4rem 0 0;
  color: #92400e;
  font-size: 0.8rem;
  line-height: 1.4;
`;

const Send = styled.button`
  margin-top: 0.75rem;
  border: none;
  border-radius: 10px;
  padding: 0.55rem 0.9rem;
  background: linear-gradient(145deg, #7c6df6, #5b4de0);
  color: #fff;
  font-family: inherit;
  font-weight: 700;
  cursor: pointer;
  &:disabled { opacity: 0.55; cursor: default; }
`;

const Log = styled.p`
  margin: 0.7rem 0 0;
  color: #4338ca;
  font-size: 0.8rem;
  line-height: 1.4;
`;

function addressReady(value) {
  const email = String(value || '').trim().toLowerCase();
  return email.indexOf('@') > 0 && email.indexOf(' ') === -1 && email.length <= 180;
}

export function mailRecipientsFromChoice(choice) {
  const usernames = Array.isArray(choice?.usernames) ? choice.usernames.filter(Boolean) : [];
  const emails = Array.isArray(choice?.emails) ? choice.emails.filter(Boolean) : [];
  const pending = String(choice?.pendingEmail || '').trim().toLowerCase();
  if (!pending) return { usernames, emails, invalidPending: false };
  if (!addressReady(pending)) return { usernames, emails, invalidPending: true };
  if (!emails.includes(pending)) emails.push(pending);
  return { usernames, emails, invalidPending: false };
}

function formatWhen(iso) {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '';
  return date.toLocaleString('el-GR', { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' });
}

function EntaxiMailPanel({
  variant = 'form',
  dispatches = [],
  onChange,
  onSend,
  busy = false,
  title = 'Αποστολή ένταξης',
  hint = 'Προαιρετικά. Διάλεξε όσους χρήστες θέλεις και γράψε και άλλα email, στην ίδια αποστολή. Η απάντηση πηγαίνει στο email όποιου κατέγραψε την ένταξη.',
  sendLabel = 'Να σταλεί αυτή η ένταξη μόλις αποθηκευτεί',
  savedNotice = 'Οι παραλήπτες αποθηκεύτηκαν για τις επόμενες εντάξεις.'
}) {
  const [usernames, setUsernames] = useState([]);
  const [emails, setEmails] = useState([]);
  const [draft, setDraft] = useState('');
  const [sendNow, setSendNow] = useState(false);
  const [setAsDefault, setSetAsDefault] = useState(false);
  const [users, setUsers] = useState([]);
  const [problem, setProblem] = useState('');
  const [notice, setNotice] = useState('');
  const edited = useRef(false);

  const touch = () => {
    edited.current = true;
    setProblem('');
    setNotice('');
  };

  useEffect(() => {
    let alive = true;
    ipcRenderer.invoke('get-entaxi-mail-setup').then((result) => {
      if (!alive || !result?.success) return;
      setUsers(result.users || []);
      if (edited.current) return;
      const choice = result.defaultChoice || {};
      if (choice.problem) setProblem(choice.problem);
      const nextUsers = Array.isArray(choice.usernames)
        ? choice.usernames
        : (choice.username ? [choice.username] : []);
      const nextEmails = Array.isArray(choice.emails)
        ? choice.emails
        : (choice.kind === 'email' && choice.email ? [choice.email] : []);
      setUsernames(nextUsers);
      setEmails(nextEmails);
    }).catch(() => {});
    return () => { alive = false; };
  }, []);

  useEffect(() => {
    if (typeof onChange === 'function') {
      onChange({ sendNow, usernames, emails, pendingEmail: draft, setAsDefault });
    }
  }, [sendNow, usernames, emails, draft, setAsDefault, onChange]);

  const toggleUser = (username) => {
    touch();
    setUsernames((prev) => {
      if (prev.includes(username)) return prev.filter((item) => item !== username);
      if (prev.length + emails.length >= 30) {
        setProblem('Μέχρι 30 παραλήπτες σε μία αποστολή.');
        return prev;
      }
      return prev.concat(username);
    });
  };

  const addDraft = () => {
    const parts = String(draft || '').split(/[\s,;]+/).map((item) => item.trim().toLowerCase()).filter(Boolean);
    if (!parts.length) return;
    const bad = parts.filter((item) => item.indexOf('@') <= 0 || item.indexOf(' ') !== -1 || item.length > 180);
    const good = parts.filter((item) => bad.indexOf(item) === -1);
    touch();
    setEmails((prev) => {
      const seen = new Set(prev);
      good.forEach((item) => {
        if (usernames.length + seen.size >= 30) return;
        seen.add(item);
      });
      return Array.from(seen);
    });
    setDraft('');
    if (usernames.length + emails.length + good.length > 30) {
      setProblem('Μέχρι 30 παραλήπτες σε μία αποστολή.');
    } else {
      setProblem(bad.length ? `Δεν προστέθηκε: ${bad.join(', ')}.` : '');
    }
  };

  const saveDefaultOnly = async () => {
    setNotice('');
    const result = await ipcRenderer.invoke('save-entaxi-mail-default', { usernames, emails });
    if (!result?.success) {
      setProblem(result?.error || 'Η προεπιλογή δεν αποθηκεύτηκε.');
      return;
    }
    setProblem(result.defaultChoice?.problem || '');
    setNotice(savedNotice);
  };

  return (
    <Box data-testid="ent-mail-section">
      <Title>{title}</Title>
      <Hint>{hint}</Hint>
      {variant === 'form' ? (
        <Check>
          <input
            type="checkbox"
            data-testid="ent-mail-send-now"
            checked={sendNow}
            onChange={(e) => setSendNow(e.target.checked)}
          />
          {sendLabel}
        </Check>
      ) : null}
      <Label>Χρήστες της εφαρμογής</Label>
      <UserList>
        {users.length ? users.map((user) => (
          <UserRow key={user.username} data-disabled={user.hasEmail ? 'false' : 'true'}>
            <input
              type="checkbox"
              data-testid={`ent-mail-user-${user.username}`}
              checked={usernames.includes(user.username)}
              disabled={!user.hasEmail}
              onChange={() => toggleUser(user.username)}
            />
            <span>{user.fullName}{user.hasEmail ? '' : ' · χωρίς email'}</span>
          </UserRow>
        )) : <UserRow>Δεν υπάρχουν χρήστες.</UserRow>}
      </UserList>
      <Label>Άλλα email</Label>
      <AddRow>
        <Field
          data-testid="ent-mail-email"
          type="text"
          value={draft}
          placeholder="name@example.com"
          style={{ marginBottom: 0, flex: 1, minWidth: 0 }}
          onChange={(e) => setDraft(e.target.value)}
          onBlur={addDraft}
          onKeyDown={(e) => {
            if (e.key !== 'Enter') return;
            e.preventDefault();
            e.stopPropagation();
            addDraft();
          }}
        />
        <AddButton type="button" data-testid="ent-mail-email-add" onClick={addDraft} disabled={!draft.trim()}>
          Προσθήκη
        </AddButton>
      </AddRow>
      {emails.length ? (
        <Chips>
          {emails.map((item) => (
            <Chip key={item} data-testid={`ent-mail-chip-${item}`}>
              {item}
              <ChipX type="button" aria-label={`Αφαίρεση ${item}`} onClick={() => { touch(); setEmails((prev) => prev.filter((row) => row !== item)); }}>×</ChipX>
            </Chip>
          ))}
        </Chips>
      ) : null}
      <Check>
        <input
          type="checkbox"
          data-testid="ent-mail-keep-default"
          checked={setAsDefault}
          onChange={(e) => setSetAsDefault(e.target.checked)}
        />
        Κράτα τον για τις επόμενες
      </Check>
      <Quiet type="button" data-testid="ent-mail-save-default" onClick={saveDefaultOnly}>
        Αποθήκευση προεπιλογής χωρίς αποστολή
      </Quiet>
      {problem ? <Warn>{problem}</Warn> : null}
      {notice ? <Log>{notice}</Log> : null}
      {variant === 'detail' ? (
        <Send type="button" data-testid="ent-mail-send" disabled={busy} onClick={() => {
          const picked = mailRecipientsFromChoice({ usernames, emails, pendingEmail: draft });
          if (onSend) onSend({ ...picked, setAsDefault });
        }}>
          {busy ? 'Στέλνεται…' : 'Αποστολή'}
        </Send>
      ) : null}
      {(dispatches || []).length ? (
        <Log>
          {(dispatches || []).slice(-3).reverse().map((row) => (
            `Στάλθηκε στις ${formatWhen(row.at)} προς ${row.toLabel || row.to} από ${row.byName || row.byUsername}`
          )).join(' · ')}
        </Log>
      ) : null}
    </Box>
  );
}

export default EntaxiMailPanel;
