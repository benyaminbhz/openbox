import React, { useCallback, useEffect, useState } from 'react';
import { Lock, Pencil, Plus, RefreshCw, Shield, Trash2, UserCheck, Users } from 'lucide-react';
import type { RouterUserInfo, RouterUserInput, RouterUserRole } from '../shared/types';
import { useFeedback } from './FeedbackContext';

interface UsersViewProps {
  profileId: string;
}

const ROLE_META: Record<
  'admin' | 'operator' | 'readonly',
  { label: string; desc: string; badgeClass: string }
> = {
  admin: {
    label: 'Full Admin',
    desc: 'Unrestricted read & write access to all ubus, uci, shell, and user controls.',
    badgeClass: 'bg-rose-500/15 text-rose-700 dark:text-rose-300',
  },
  operator: {
    label: 'Network & Wi-Fi Operator',
    desc: 'View everything + restart interfaces/services and edit Wi-Fi & PBR rules (no shell/users).',
    badgeClass: 'bg-sky-500/15 text-sky-700 dark:text-sky-300',
  },
  readonly: {
    label: 'Read-Only Monitor',
    desc: 'View live Dashboard, Interfaces, Clients, Wireless, VPN, and PBR status with zero write rights.',
    badgeClass: 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300',
  },
};

function getRoleBadge(role: RouterUserRole): { label: string; cls: string } {
  if (role === 'custom') {
    return { label: 'Custom ACL', cls: 'bg-amber-500/15 text-amber-700 dark:text-amber-300' };
  }
  return { label: ROLE_META[role].label, cls: ROLE_META[role].badgeClass };
}

export const UsersView: React.FC<UsersViewProps> = ({ profileId }) => {
  const { confirm, notify } = useFeedback();
  const [users, setUsers] = useState<RouterUserInfo[]>([]);
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [form, setForm] = useState<RouterUserInput>({
    username: '',
    password: '',
    role: 'readonly',
  });

  const loadUsers = useCallback(async () => {
    setLoading(true);
    try {
      const res = await window.openwrtApi.fetchUsers(profileId);
      if (res.ok) {
        setUsers(res.data);
        setError(null);
      } else {
        setError(res.error);
      }
    } finally {
      setLoading(false);
    }
  }, [profileId]);

  useEffect(() => {
    setUsers([]);
    void loadUsers();
  }, [loadUsers]);

  const handleSubmit = async (e: React.FormEvent): Promise<void> => {
    e.preventDefault();
    setSaving(true);
    setError(null);
    try {
      const res = await window.openwrtApi.saveUser(profileId, form);
      if (!res.ok) {
        setError(res.error ?? 'Failed to save user.');
        return;
      }
      setForm({ username: '', password: '', role: 'readonly' });
      notify('success', 'Router user account saved.');
      await loadUsers();
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async (user: RouterUserInfo): Promise<void> => {
    const ok = await confirm({
      title: `Delete user "${user.username}"?`,
      message: `Remove rpcd login account "${user.username}" from this router?`,
      confirmLabel: 'Delete User',
    });
    if (!ok) return;
    setError(null);
    const res = await window.openwrtApi.deleteUser(profileId, user.section);
    if (!res.ok) {
      setError(res.error ?? 'Failed to delete user.');
      return;
    }
    if (form.section === user.section) {
      setForm({ username: '', password: '', role: 'readonly' });
    }
    notify('success', `Deleted user "${user.username}".`);
    await loadUsers();
  };

  return (
    <div className="flex h-full flex-col overflow-hidden p-6">
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-lg font-semibold tracking-tight">Users & Permissions</h1>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            WinBox-style role-based accounts backed by OpenWrt <span className="font-mono">rpcd</span> ACLs.
          </p>
        </div>
        <button
          type="button"
          onClick={() => void loadUsers()}
          disabled={loading}
          className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-100 disabled:opacity-60 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
        >
          <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
          Refresh
        </button>
      </div>

      {error && (
        <div className="mb-4 rounded-xl border border-rose-500/30 bg-rose-500/10 p-3 text-xs text-rose-700 dark:text-rose-300">
          {error}
        </div>
      )}

      <div className="grid flex-1 grid-cols-1 gap-4 overflow-hidden lg:grid-cols-12">
        <div className="flex-1 space-y-2.5 overflow-y-auto lg:col-span-7">
          {users.map((user) => {
            const badge = getRoleBadge(user.role);
            return (
              <div
                key={user.section}
                className="flex items-center justify-between gap-3 rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900/70"
              >
                <div className="min-w-0">
                  <div className="flex items-center gap-2.5">
                    <UserCheck className="h-4 w-4 text-sky-500" />
                    <span className="font-mono text-sm font-semibold">{user.username}</span>
                    <span className={`rounded-full px-2 py-0.5 text-[11px] font-medium ${badge.cls}`}>
                      {badge.label}
                    </span>
                    {user.isRoot && (
                      <span className="inline-flex items-center gap-1 rounded bg-slate-100 px-1.5 py-0.5 text-[10px] text-slate-500 dark:bg-slate-800 dark:text-slate-400">
                        <Lock className="h-2.5 w-2.5" /> Protected
                      </span>
                    )}
                  </div>
                  <div className="mt-1 font-mono text-[11px] text-slate-500 dark:text-slate-400">
                    Read: [{user.readGroups.join(', ') || 'none'}] • Write: [
                    {user.writeGroups.join(', ') || 'none'}]
                  </div>
                </div>

                {!user.isRoot && (
                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      onClick={() =>
                        setForm({
                          section: user.section,
                          username: user.username,
                          password: '',
                          role: user.role === 'custom' ? 'readonly' : user.role,
                        })
                      }
                      className="rounded-lg border border-slate-200 p-1.5 text-slate-500 hover:bg-slate-100 dark:border-slate-700 dark:hover:bg-slate-800"
                      title="Edit user"
                    >
                      <Pencil className="h-3.5 w-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => void handleDelete(user)}
                      className="rounded-lg border border-slate-200 p-1.5 text-slate-500 hover:bg-rose-50 hover:text-rose-600 dark:border-slate-700 dark:hover:bg-rose-950/40"
                      title="Delete user"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                )}
              </div>
            );
          })}
        </div>

        <form
          onSubmit={handleSubmit}
          className="space-y-4 overflow-y-auto rounded-xl border border-slate-200 bg-white p-5 lg:col-span-5 dark:border-slate-800 dark:bg-slate-900/70"
        >
          <div className="flex items-center justify-between">
            <h2 className="flex items-center gap-2 text-sm font-semibold">
              <Users className="h-4 w-4 text-sky-500" />
              {form.section ? `Edit ${form.username}` : 'Create Router User'}
            </h2>
            <Shield className="h-4 w-4 text-emerald-500" />
          </div>

          <div>
            <label className="mb-1 block text-xs font-medium text-slate-600 dark:text-slate-300">
              Username
            </label>
            <input
              type="text"
              required
              value={form.username}
              onChange={(e) => setForm((p) => ({ ...p, username: e.target.value }))}
              placeholder="e.g. monitor or tech_support"
              className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 font-mono text-sm outline-none focus:border-sky-500 dark:border-slate-700 dark:bg-slate-950"
            />
          </div>

          <div>
            <label className="mb-1 block text-xs font-medium text-slate-600 dark:text-slate-300">
              {form.section ? 'New Password (leave blank to keep)' : 'Password'}
            </label>
            <input
              type="password"
              required={!form.section}
              value={form.password ?? ''}
              onChange={(e) => setForm((p) => ({ ...p, password: e.target.value }))}
              placeholder="Minimum 4 characters"
              className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm outline-none focus:border-sky-500 dark:border-slate-700 dark:bg-slate-950"
            />
          </div>

          <div>
            <label className="mb-1.5 block text-xs font-medium text-slate-600 dark:text-slate-300">
              Permission Role
            </label>
            <div className="space-y-2">
              {(['readonly', 'operator', 'admin'] as const).map((roleKey) => (
                <label
                  key={roleKey}
                  className={`flex cursor-pointer items-start gap-2.5 rounded-lg border p-3 text-xs transition ${
                    form.role === roleKey
                      ? 'border-sky-500 bg-sky-500/10'
                      : 'border-slate-200 hover:bg-slate-50 dark:border-slate-800 dark:hover:bg-slate-900'
                  }`}
                >
                  <input
                    type="radio"
                    name="role"
                    checked={form.role === roleKey}
                    onChange={() => setForm((p) => ({ ...p, role: roleKey }))}
                    className="mt-0.5"
                  />
                  <div>
                    <div className="font-semibold">{ROLE_META[roleKey].label}</div>
                    <div className="mt-0.5 text-[11px] text-slate-500 dark:text-slate-400">
                      {ROLE_META[roleKey].desc}
                    </div>
                  </div>
                </label>
              ))}
            </div>
          </div>

          <div className="flex gap-2">
            {form.section && (
              <button
                type="button"
                onClick={() => setForm({ username: '', password: '', role: 'readonly' })}
                className="flex-1 rounded-lg border border-slate-200 py-2 text-xs font-medium dark:border-slate-700"
              >
                Cancel
              </button>
            )}
            <button
              type="submit"
              disabled={saving}
              className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-lg bg-sky-600 py-2 text-xs font-semibold text-white hover:bg-sky-500 disabled:opacity-60"
            >
              <Plus className="h-3.5 w-3.5" />
              {saving ? 'Saving...' : form.section ? 'Update User' : 'Create User'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
