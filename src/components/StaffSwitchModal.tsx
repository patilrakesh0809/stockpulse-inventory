import { useState } from 'react';
import { UserSwitch, X } from '@phosphor-icons/react';
import type { StaffUser } from '../types';
import { api } from '../api';

export function StaffSwitchModal({
  users,
  currentUser,
  onSelect,
  onClose,
  onError,
}: {
  users: StaffUser[];
  currentUser: StaffUser;
  onSelect: (user: StaffUser) => void;
  onClose: () => void;
  onError: (msg: string) => void;
}) {
  const [selectedId, setSelectedId] = useState(String(currentUser.id));
  const [pin, setPin] = useState('');
  const [checking, setChecking] = useState(false);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setChecking(true);
    try {
      const authed = await api.loginPin(Number(selectedId), pin);
      onSelect(authed);
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Authentication failed');
    } finally {
      setChecking(false);
    }
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4"
      role="dialog"
      aria-modal="true"
      aria-label="Switch Staff Operator"
    >
      <div className="w-full max-w-sm rounded-lg border border-[var(--border)] bg-[var(--surface)] p-5">
        <div className="flex items-center justify-between">
          <h3 className="flex items-center gap-2 text-base font-bold text-[var(--text)]">
            <UserSwitch size={18} aria-hidden="true" />
            Switch Staff Operator (RBAC)
          </h3>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close"
            className="cursor-pointer rounded p-1 text-[var(--text-muted)]"
          >
            <X size={18} />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="mt-4 space-y-3">
          <div className="space-y-1.5">
            {users.map((u) => {
              const demoPin = u.role === 'admin' ? '1111' : u.role === 'manager' ? '2222' : '3333';
              return (
                <label
                  key={u.id}
                  className={`flex cursor-pointer items-center justify-between rounded border p-2.5 text-xs ${
                    Number(selectedId) === u.id
                      ? 'border-emerald-600 bg-emerald-50/70 dark:bg-emerald-950/40'
                      : 'border-[var(--border)]'
                  }`}
                >
                  <span className="flex items-center gap-2">
                    <input
                      type="radio"
                      name="staffUser"
                      value={u.id}
                      checked={Number(selectedId) === u.id}
                      onChange={() => {
                        setSelectedId(String(u.id));
                        setPin(demoPin);
                      }}
                    />
                    <span className="font-semibold text-[var(--text)]">{u.display_name}</span>
                  </span>
                  <span className="font-mono-num text-[11px] uppercase text-[var(--text-muted)]">
                    {u.role} · PIN {demoPin}
                  </span>
                </label>
              );
            })}
          </div>

          <label className="block text-xs font-medium text-[var(--text-muted)]">
            Enter Staff PIN
            <input
              type="password"
              required
              value={pin}
              onChange={(e) => setPin(e.target.value)}
              placeholder="1111, 2222, or 3333"
              className="font-mono-num mt-1 w-full rounded border border-[var(--border)] bg-[var(--bg)] px-3 py-1.5 text-sm text-[var(--text)]"
            />
          </label>

          <div className="flex justify-end gap-2 pt-1">
            <button type="button" onClick={onClose} className="cursor-pointer rounded border border-[var(--border)] px-3 py-1.5 text-xs font-semibold">
              Cancel
            </button>
            <button
              type="submit"
              disabled={checking}
              className="cursor-pointer rounded bg-emerald-600 px-4 py-1.5 text-xs font-semibold text-white hover:bg-emerald-700 disabled:opacity-50"
            >
              {checking ? 'Verifying...' : 'Unlock Role'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
