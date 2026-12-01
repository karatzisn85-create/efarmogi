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

const Row = styled.div`
  display: flex;
  flex-wrap: wrap;
  gap: 0.45rem;
  margin-bottom: 0.65rem;
`;

const Choice = styled.button`
  border: 1px solid ${(p) => (p.$on ? '#4f46e5' : '#c7d2fe')};
  background: ${(p) => (p.$on ? '#4f46e5' : '#fff')};
  color: ${(p) => (p.$on ? '#fff' : '#312e81')};
  border-radius: 999px;
  padding: 0.35rem 0.75rem;
  font-family: inherit;
  font-size: 0.82rem;
  font-weight: 700;
  cursor: pointer;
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

const Select = styled.select`
  width: 100%;
  box-sizing: border-box;
  border: 1px solid #c7d2fe;
  border-radius: 10px;
  padding: 0.55rem 0.7rem;
  font-family: inherit;
  font-size: 0.9rem;
  margin-bottom: 0.65rem;
  background: #fff;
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
  hint = 'Προαιρετικά. Ένας παραλήπτης: χρήστης της εφαρμογής ή ένα email που γράφετε τώρα. Η απάντησή του πηγαίνει στο email όποιου κατέγραψε την ένταξη.',
  sendLabel = 'Να σταλεί αυτή η ένταξη μόλις αποθηκευτεί',
  savedNotice = 'Ο προεπιλεγμένος παραλήπτης αποθηκεύτηκε για τις επόμενες εντάξεις.'
}) {
  const [kind, setKind] = useState('user');
  const [username, setUsername] = useState('');
  const [email, setEmail] = useState('');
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
      else if (choice.kind === 'email' && choice.email) {
        setKind('email');
        setEmail(choice.email);
      } else if (choice.kind === 'user' && choice.username) {
        setKind('user');
        setUsername(choice.username);
      }
    }).catch(() => {});
    return () => { alive = false; };
  }, []);

  useEffect(() => {
    if (typeof onChange === 'function') {
      onChange({ sendNow, kind, username, email, setAsDefault });
    }
  }, [sendNow, kind, username, email, setAsDefault, onChange]);

  const saveDefaultOnly = async () => {
    setNotice('');
    const result = await ipcRenderer.invoke('save-entaxi-mail-default', { kind, username, email });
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
      <Row>
        <Choice type="button" data-testid="ent-mail-kind-user" $on={kind === 'user'} onClick={() => { touch(); setKind('user'); }}>
          Χρήστης
        </Choice>
        <Choice type="button" data-testid="ent-mail-kind-email" $on={kind === 'email'} onClick={() => { touch(); setKind('email'); }}>
          Email
        </Choice>
      </Row>
      {kind === 'user' ? (
        <Select data-testid="ent-mail-user" value={username} onChange={(e) => { touch(); setUsername(e.target.value); }}>
          <option value="">Επιλέξτε χρήστη</option>
          {users.map((user) => (
            <option key={user.username} value={user.username} disabled={!user.hasEmail}>
              {user.fullName}{user.hasEmail ? '' : ' · χωρίς email'}
            </option>
          ))}
        </Select>
      ) : (
        <Field
          data-testid="ent-mail-email"
          type="email"
          value={email}
          placeholder="name@example.com"
          onChange={(e) => { touch(); setEmail(e.target.value); }}
        />
      )}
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
        <Send type="button" data-testid="ent-mail-send" disabled={busy} onClick={() => onSend && onSend({ kind, username, email, setAsDefault })}>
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
