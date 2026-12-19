import { useEffect, useState, type FormEvent } from 'react';
import { ArrowRight, Scale, ShieldCheck, X } from 'lucide-react';

export interface DealRoomConfig {
  workspaceName: string;
  inviteEmail: string;
  role: 'Lead Analyst' | 'Reviewer' | 'Read-Only';
  auditLogEnabled: boolean;
}

interface TeamDealRoomModalProps {
  open: boolean;
  onClose: () => void;
  onCreate: (config: DealRoomConfig) => void;
}

export function TeamDealRoomModal({ open, onClose, onCreate }: TeamDealRoomModalProps) {
  const [workspaceName, setWorkspaceName] = useState('Q4 Equity Coverage Desk');
  const [inviteEmail, setInviteEmail] = useState('');
  const [role, setRole] = useState<DealRoomConfig['role']>('Lead Analyst');
  const [auditLogEnabled, setAuditLogEnabled] = useState(true);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  if (!open) return null;

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    const trimmedName = workspaceName.trim() || 'Team Deal Room';
    onCreate({
      workspaceName: trimmedName,
      inviteEmail: inviteEmail.trim(),
      role,
      auditLogEnabled,
    });
  };

  return (
    <div
      className="fixed inset-0 z-[70] flex items-center justify-center p-4 bg-black/75 backdrop-blur-sm"
      role="presentation"
      onClick={onClose}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="deal-room-modal-title"
        onClick={(e) => e.stopPropagation()}
        className="modal-enter w-full max-w-[480px] rounded-[12px] border shadow-2xl overflow-hidden"
        style={{
          background: 'var(--bg-elevated)',
          borderColor: 'var(--border-strong)',
          color: 'var(--text-primary)',
        }}
      >
        <div
          className="px-5 py-4 border-b flex items-start justify-between gap-3"
          style={{ background: 'var(--bg-surface)', borderColor: 'var(--border-subtle)' }}
        >
          <div className="space-y-1">
            <div className="flex items-center gap-1.5 num text-[10.5px] font-semibold uppercase tracking-[0.1em] text-[#818cf8]">
              <Scale className="w-3.5 h-3.5" aria-hidden="true" />
              Institutional Governance
            </div>
            <h3
              id="deal-room-modal-title"
              className="font-editorial text-[22px] font-medium leading-tight m-0"
              style={{ color: 'var(--text-primary)' }}
            >
              Create Team Deal Room
            </h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close deal room modal"
            className="btn h-[28px] w-[28px] p-0"
          >
            <X className="w-3.5 h-3.5" aria-hidden="true" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-5 space-y-4">
          <div className="space-y-1.5">
            <label
              htmlFor="deal-room-name"
              className="block text-[11.5px] font-semibold"
              style={{ color: 'var(--text-primary)' }}
            >
              Workspace Name
            </label>
            <input
              id="deal-room-name"
              type="text"
              required
              value={workspaceName}
              onChange={(e) => setWorkspaceName(e.target.value)}
              placeholder="e.g., India Industrials Coverage"
              className="fs-input w-full text-xs"
            />
          </div>

          <div className="space-y-1.5">
            <label
              htmlFor="deal-room-email"
              className="block text-[11.5px] font-semibold"
              style={{ color: 'var(--text-primary)' }}
            >
              Invite Analyst Email <span className="font-normal mut">(optional)</span>
            </label>
            <input
              id="deal-room-email"
              type="email"
              value={inviteEmail}
              onChange={(e) => setInviteEmail(e.target.value)}
              placeholder="analyst@firm.com"
              className="fs-input w-full text-xs"
            />
          </div>

          <div className="space-y-1.5">
            <span
              className="block text-[11.5px] font-semibold"
              style={{ color: 'var(--text-primary)' }}
            >
              Default Collaborator Role
            </span>
            <div className="grid grid-cols-3 gap-2" role="group" aria-label="Collaborator role">
              {(['Lead Analyst', 'Reviewer', 'Read-Only'] as const).map((r) => (
                <button
                  key={r}
                  type="button"
                  aria-pressed={role === r}
                  onClick={() => setRole(r)}
                  className={`btn text-[11px] py-1.5 px-2 ${role === r ? 'act' : ''}`}
                >
                  {r}
                </button>
              ))}
            </div>
          </div>

          <label
            className="flex items-start gap-2.5 p-3 rounded-[8px] border cursor-pointer"
            style={{ background: 'var(--bg-surface)', borderColor: 'var(--border-subtle)' }}
          >
            <input
              type="checkbox"
              checked={auditLogEnabled}
              onChange={(e) => setAuditLogEnabled(e.target.checked)}
              className="mt-0.5 accent-[#6366f1]"
            />
            <span className="text-xs leading-snug">
              <strong className="flex items-center gap-1.5" style={{ color: 'var(--text-primary)' }}>
                <ShieldCheck className="w-3.5 h-3.5 text-[#10b981]" aria-hidden="true" />
                Enable immutable formula &amp; export audit log
              </strong>
              <span className="block mt-0.5" style={{ color: 'var(--text-secondary)' }}>
                Tracks every cell edit, assumption change, and Excel/PDF export inside this room.
              </span>
            </span>
          </label>

          <div className="flex items-center justify-end gap-2 pt-1">
            <button type="button" className="btn text-xs py-1.5 px-3" onClick={onClose}>
              Cancel
            </button>
            <button type="submit" className="btn pri text-xs py-1.5 px-4">
              Create &amp; Enter Deal Room
              <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
