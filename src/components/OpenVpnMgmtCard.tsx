import React, { useCallback, useEffect, useState } from 'react';
import {
  Check,
  Copy,
  Download,
  Eye,
  EyeOff,
  KeyRound,
  Lock,
  Plus,
  RefreshCw,
  Trash2,
  UserCheck,
  UserX,
  Users,
} from 'lucide-react';
import type { OpenVpnMgmtSnapshot } from '../shared/types';
import { useFeedback } from './FeedbackContext';

interface OpenVpnMgmtCardProps {
  profileId: string;
}

function generateStrongSecret(length = 16): string {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789';
  const bytes = new Uint8Array(length);
  window.crypto.getRandomValues(bytes);
  let out = '';
  for (let i = 0; i < bytes.length; i++) {
    out += chars[bytes[i] % chars.length];
  }
  return out;
}

export const OpenVpnMgmtCard: React.FC<OpenVpnMgmtCardProps> = ({ profileId }) => {
  const { confirm } = useFeedback();
  const [mgmt, setMgmt] = useState<OpenVpnMgmtSnapshot | null>(null);
  const [loading, setLoading] = useState(false);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const [newUsername, setNewUsername] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [showNewPw, setShowNewPw] = useState(false);

  const [editingUser, setEditingUser] = useState<string | null>(null);
  const [editPassword, setEditPassword] = useState('');
  const [showEditPw, setShowEditPw] = useState(false);

  const [globalPkp, setGlobalPkp] = useState('');
  const [showGlobalPkp, setShowGlobalPkp] = useState(false);
  const [rotateKey, setRotateKey] = useState(true);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  const loadMgmt = useCallback(async () => {
    setLoading(true);
    try {
      const res = await window.openwrtApi.fetchOpenVpnMgmt(profileId);
      if (res.ok) {
        setMgmt(res.data);
        setError(null);
      } else {
        setError(res.error);
      }
    } finally {
      setLoading(false);
    }
  }, [profileId]);

  useEffect(() => {
    setMgmt(null);
    setNotice(null);
    setError(null);
    setEditingUser(null);
    void loadMgmt();
  }, [loadMgmt]);

  const copyText = (key: string, text: string): void => {
    if (!text) return;
    void navigator.clipboard.writeText(text);
    setCopiedKey(key);
    window.setTimeout(() => setCopiedKey(null), 1500);
  };

  const handleAddUser = async (e: React.FormEvent): Promise<void> => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      const res = await window.openwrtApi.saveOpenVpnUser(
        profileId,
        newUsername.trim(),
        newPassword,
        true,
      );
      if (!res.ok) {
        setError(res.error ?? 'Failed to add OpenVPN user.');
        return;
      }
      setNotice(`Added OpenVPN user "${newUsername.trim()}".`);
      setNewUsername('');
      setNewPassword('');
      await loadMgmt();
    } finally {
      setBusy(false);
    }
  };

  const handleSaveEditedPassword = async (e: React.FormEvent): Promise<void> => {
    e.preventDefault();
    if (!editingUser || !editPassword) return;
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      const res = await window.openwrtApi.saveOpenVpnUser(
        profileId,
        editingUser,
        editPassword,
        false,
      );
      if (!res.ok) {
        setError(res.error ?? 'Failed to update user password.');
        return;
      }
      setNotice(`Updated password for "${editingUser}".`);
      setEditingUser(null);
      setEditPassword('');
      await loadMgmt();
    } finally {
      setBusy(false);
    }
  };

  const handleToggleUser = async (username: string, currentEnabled: boolean): Promise<void> => {
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      const res = await window.openwrtApi.toggleOpenVpnUser(profileId, username, !currentEnabled);
      if (!res.ok) {
        setError(res.error ?? 'Failed to update user status.');
        return;
      }
      await loadMgmt();
    } finally {
      setBusy(false);
    }
  };

  const handleDeleteUser = async (username: string): Promise<void> => {
    const ok = await confirm({
      title: `Delete OpenVPN user "${username}"?`,
      message: `Revoke and delete OpenVPN user account "${username}"?`,
      confirmLabel: 'Delete User',
    });
    if (!ok) return;
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      const res = await window.openwrtApi.deleteOpenVpnUser(profileId, username);
      if (!res.ok) {
        setError(res.error ?? 'Failed to delete user.');
        return;
      }
      setNotice(`Deleted OpenVPN user "${username}".`);
      await loadMgmt();
    } finally {
      setBusy(false);
    }
  };

  const handleUpdateGlobalKey = async (e: React.FormEvent): Promise<void> => {
    e.preventDefault();
    if (globalPkp.length < 4) {
      setError('Global Private Key Password must be at least 4 characters.');
      return;
    }
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      const res = await window.openwrtApi.updateOpenVpnGlobalKey(profileId, globalPkp, rotateKey);
      if (!res.ok) {
        setError(res.error ?? 'Failed to update Global Private Key.');
        return;
      }
      setNotice(
        `Global Private Key updated${res.rotated ? ' & rotated' : ''}${
          res.globalCertCn ? ` (CN: ${res.globalCertCn})` : ''
        }. Download the updated .ovpn profiles below.`,
      );
      setGlobalPkp('');
      await loadMgmt();
    } finally {
      setBusy(false);
    }
  };

  const handleDownloadProfile = async (profileName: string): Promise<void> => {
    setError(null);
    const res = await window.openwrtApi.downloadOpenVpnProfile(profileId, profileName);
    if (res.canceled) return;
    if (!res.ok) {
      setError(res.error ?? `Failed to download ${profileName}.`);
      return;
    }
    setNotice(`Saved ${profileName} to ${res.savedPath ?? 'disk'}.`);
  };

  if (mgmt && !mgmt.configured && mgmt.profiles.length === 0) {
    return null;
  }

  return (
    <div className="mb-6 rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900/70">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-2">
          <Lock className="h-4 w-4 text-sky-500" />
          <h2 className="text-sm font-semibold">OpenVPN Server — Users & Global Private Key</h2>
          {mgmt?.globalCertCn && (
            <span className="rounded bg-slate-100 px-2 py-0.5 font-mono text-[11px] text-slate-600 dark:bg-slate-800 dark:text-slate-300">
              CN: {mgmt.globalCertCn}
            </span>
          )}
        </div>
        <button
          type="button"
          disabled={loading}
          onClick={() => void loadMgmt()}
          className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-2.5 py-1 text-xs hover:bg-slate-100 dark:border-slate-700 dark:hover:bg-slate-800"
        >
          <RefreshCw className={`h-3 w-3 ${loading ? 'animate-spin' : ''}`} />
          Refresh
        </button>
      </div>

      {notice && (
        <div className="mb-3 rounded-lg border border-emerald-500/30 bg-emerald-500/10 p-2.5 text-xs text-emerald-700 dark:text-emerald-300">
          {notice}
        </div>
      )}
      {error && (
        <div className="mb-3 rounded-lg border border-rose-500/30 bg-rose-500/10 p-2.5 text-xs text-rose-700 dark:text-rose-300">
          {error}
        </div>
      )}

      {mgmt && mgmt.profiles.length > 0 && (
        <div className="mb-4 flex flex-wrap items-center gap-2">
          <span className="text-xs font-medium text-slate-500 dark:text-slate-400">
            Client Profiles:
          </span>
          {mgmt.profiles.map((prof) => (
            <button
              key={prof.name}
              type="button"
              onClick={() => void handleDownloadProfile(prof.name)}
              className="inline-flex items-center gap-1.5 rounded-lg border border-sky-500/30 bg-sky-500/10 px-2.5 py-1 text-xs font-medium text-sky-700 hover:bg-sky-500/20 dark:text-sky-300"
            >
              <Download className="h-3.5 w-3.5" />
              {prof.name}
            </button>
          ))}
        </div>
      )}

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <form
          onSubmit={handleUpdateGlobalKey}
          className="space-y-2.5 rounded-lg border border-slate-200/80 bg-slate-50 p-3 dark:border-slate-800 dark:bg-slate-950/60"
        >
          <div className="flex items-center justify-between">
            <span className="inline-flex items-center gap-1.5 text-xs font-semibold">
              <KeyRound className="h-3.5 w-3.5 text-amber-500" />
              Global Private Key Password
            </span>
            <button
              type="button"
              onClick={() => {
                setGlobalPkp(generateStrongSecret(16));
                setShowGlobalPkp(true);
              }}
              className="rounded border border-slate-200 bg-white px-2 py-0.5 text-[11px] hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-900"
            >
              Generate Strong
            </button>
          </div>
          <div className="flex items-center gap-1.5">
            <input
              type={showGlobalPkp ? 'text' : 'password'}
              value={globalPkp}
              onChange={(e) => setGlobalPkp(e.target.value)}
              placeholder="New Global Private Key Password (min 4 chars)"
              className="min-w-0 flex-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 font-mono text-xs dark:border-slate-700 dark:bg-slate-900"
            />
            <button
              type="button"
              onClick={() => setShowGlobalPkp((v) => !v)}
              title={showGlobalPkp ? 'Hide' : 'Show'}
              className="rounded-lg border border-slate-200 bg-white p-1.5 text-slate-500 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-900"
            >
              {showGlobalPkp ? <EyeOff className="h-3.5 w-3.5" /> : <Eye className="h-3.5 w-3.5" />}
            </button>
            <button
              type="button"
              onClick={() => copyText('globalPkp', globalPkp)}
              title="Copy"
              className="rounded-lg border border-slate-200 bg-white p-1.5 text-slate-500 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-900"
            >
              {copiedKey === 'globalPkp' ? (
                <Check className="h-3.5 w-3.5 text-emerald-500" />
              ) : (
                <Copy className="h-3.5 w-3.5" />
              )}
            </button>
          </div>
          <label className="flex items-center gap-2 text-xs text-slate-600 dark:text-slate-300">
            <input
              type="checkbox"
              checked={rotateKey}
              onChange={(e) => setRotateKey(e.target.checked)}
            />
            Rotate global key & invalidate old .ovpn files
          </label>
          <button
            type="submit"
            disabled={busy || globalPkp.length < 4}
            className="w-full rounded-lg bg-amber-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-amber-500 disabled:opacity-50"
          >
            Update Global Key & Rebuild .ovpn
          </button>
        </form>

        <div className="space-y-2.5 rounded-lg border border-slate-200/80 bg-slate-50 p-3 dark:border-slate-800 dark:bg-slate-950/60">
          <div className="flex items-center justify-between">
            <span className="inline-flex items-center gap-1.5 text-xs font-semibold">
              <Users className="h-3.5 w-3.5 text-sky-500" />
              OpenVPN Users ({mgmt?.users.length ?? 0})
            </span>
          </div>

          <form onSubmit={handleAddUser} className="flex flex-wrap items-center gap-1.5">
            <input
              type="text"
              required
              value={newUsername}
              onChange={(e) => setNewUsername(e.target.value)}
              placeholder="Username"
              className="w-28 rounded-lg border border-slate-200 bg-white px-2 py-1.5 font-mono text-xs dark:border-slate-700 dark:bg-slate-900"
            />
            <input
              type={showNewPw ? 'text' : 'password'}
              required
              value={newPassword}
              onChange={(e) => setNewPassword(e.target.value)}
              placeholder="Password"
              className="min-w-0 flex-1 rounded-lg border border-slate-200 bg-white px-2 py-1.5 font-mono text-xs dark:border-slate-700 dark:bg-slate-900"
            />
            <button
              type="button"
              onClick={() => setShowNewPw((v) => !v)}
              className="rounded-lg border border-slate-200 bg-white p-1.5 text-slate-500 dark:border-slate-700 dark:bg-slate-900"
            >
              {showNewPw ? <EyeOff className="h-3.5 w-3.5" /> : <Eye className="h-3.5 w-3.5" />}
            </button>
            <button
              type="button"
              onClick={() => {
                setNewPassword(generateStrongSecret(16));
                setShowNewPw(true);
              }}
              className="rounded-lg border border-slate-200 bg-white px-2 py-1.5 text-[11px] dark:border-slate-700 dark:bg-slate-900"
            >
              Gen
            </button>
            <button
              type="button"
              onClick={() => copyText('newPw', newPassword)}
              className="rounded-lg border border-slate-200 bg-white p-1.5 text-slate-500 dark:border-slate-700 dark:bg-slate-900"
            >
              {copiedKey === 'newPw' ? (
                <Check className="h-3.5 w-3.5 text-emerald-500" />
              ) : (
                <Copy className="h-3.5 w-3.5" />
              )}
            </button>
            <button
              type="submit"
              disabled={busy}
              className="inline-flex items-center gap-1 rounded-lg bg-sky-600 px-2.5 py-1.5 text-xs font-semibold text-white hover:bg-sky-500 disabled:opacity-50"
            >
              <Plus className="h-3.5 w-3.5" />
              Add
            </button>
          </form>

          {editingUser && (
            <form
              onSubmit={handleSaveEditedPassword}
              className="flex flex-wrap items-center gap-1.5 rounded-lg border border-sky-500/40 bg-white p-2 dark:bg-slate-900"
            >
              <span className="font-mono text-xs font-semibold">{editingUser}:</span>
              <input
                type={showEditPw ? 'text' : 'password'}
                required
                value={editPassword}
                onChange={(e) => setEditPassword(e.target.value)}
                placeholder="New password"
                className="min-w-0 flex-1 rounded border border-slate-200 px-2 py-1 font-mono text-xs dark:border-slate-700 dark:bg-slate-950"
              />
              <button
                type="button"
                onClick={() => setShowEditPw((v) => !v)}
                className="rounded border border-slate-200 p-1 text-slate-500 dark:border-slate-700"
              >
                {showEditPw ? <EyeOff className="h-3 w-3" /> : <Eye className="h-3 w-3" />}
              </button>
              <button
                type="button"
                onClick={() => {
                  setEditPassword(generateStrongSecret(16));
                  setShowEditPw(true);
                }}
                className="rounded border border-slate-200 px-1.5 py-1 text-[11px] dark:border-slate-700"
              >
                Gen
              </button>
              <button
                type="button"
                onClick={() => copyText('editPw', editPassword)}
                className="rounded border border-slate-200 p-1 text-slate-500 dark:border-slate-700"
              >
                {copiedKey === 'editPw' ? (
                  <Check className="h-3 w-3 text-emerald-500" />
                ) : (
                  <Copy className="h-3 w-3" />
                )}
              </button>
              <button
                type="submit"
                disabled={busy}
                className="rounded bg-sky-600 px-2 py-1 text-[11px] font-semibold text-white"
              >
                Save
              </button>
              <button
                type="button"
                onClick={() => setEditingUser(null)}
                className="rounded border border-slate-200 px-2 py-1 text-[11px] dark:border-slate-700"
              >
                Cancel
              </button>
            </form>
          )}

          <div className="max-h-48 space-y-1.5 overflow-y-auto">
            {(mgmt?.users ?? []).map((u) => (
              <div
                key={u.username}
                className="flex items-center justify-between gap-2 rounded-md border border-slate-200 bg-white px-2.5 py-1.5 text-xs dark:border-slate-800 dark:bg-slate-900"
              >
                <div className="flex items-center gap-2">
                  <span
                    className={`h-2 w-2 rounded-full ${
                      u.enabled ? 'bg-emerald-500' : 'bg-rose-500'
                    }`}
                  />
                  <span className="font-mono font-semibold">{u.username}</span>
                </div>
                <div className="flex items-center gap-1">
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => void handleToggleUser(u.username, u.enabled)}
                    title={u.enabled ? 'Disable user' : 'Enable user'}
                    className="inline-flex items-center gap-1 rounded border border-slate-200 px-2 py-0.5 text-[11px] hover:bg-slate-100 dark:border-slate-700 dark:hover:bg-slate-800"
                  >
                    {u.enabled ? (
                      <>
                        <UserX className="h-3 w-3 text-amber-500" />
                        Disable
                      </>
                    ) : (
                      <>
                        <UserCheck className="h-3 w-3 text-emerald-500" />
                        Enable
                      </>
                    )}
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setEditingUser(u.username);
                      setEditPassword('');
                      setShowEditPw(false);
                    }}
                    className="rounded border border-slate-200 px-2 py-0.5 text-[11px] hover:bg-slate-100 dark:border-slate-700 dark:hover:bg-slate-800"
                  >
                    Password
                  </button>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => void handleDeleteUser(u.username)}
                    className="rounded p-1 text-slate-400 hover:bg-rose-50 hover:text-rose-600 dark:hover:bg-rose-950/40"
                  >
                    <Trash2 className="h-3 w-3" />
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
};
