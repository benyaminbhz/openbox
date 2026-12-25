import React, { useCallback, useEffect, useState } from 'react';
import {
  Eye,
  EyeOff,
  Pencil,
  Plus,
  Power,
  Radio,
  RefreshCw,
  Save,
  Trash2,
  Wifi,
} from 'lucide-react';
import type { WifiNetworkInfo, WifiRadioUpdateInput, WifiSnapshot } from '../shared/types';
import { useFeedback } from './FeedbackContext';

interface WirelessViewProps {
  profileId: string;
}

const ENCRYPTION_OPTIONS = [
  { value: 'psk2', label: 'WPA2-PSK' },
  { value: 'sae-mixed', label: 'WPA2/WPA3 Mixed' },
  { value: 'sae', label: 'WPA3-SAE' },
  { value: 'psk-mixed', label: 'WPA/WPA2 Mixed' },
  { value: 'none', label: 'Open (No Password)' },
];

export const WirelessView: React.FC<WirelessViewProps> = ({ profileId }) => {
  const { confirm, notify } = useFeedback();
  const [data, setData] = useState<WifiSnapshot | null>(null);
  const [loading, setLoading] = useState(false);
  const [busyRadio, setBusyRadio] = useState<string | null>(null);
  const [radioForm, setRadioForm] = useState<WifiRadioUpdateInput | null>(null);
  const [editing, setEditing] = useState<WifiNetworkInfo | null>(null);
  const [creating, setCreating] = useState(false);
  const [device, setDevice] = useState('radio0');
  const [network, setNetwork] = useState('lan');
  const [ssid, setSsid] = useState('');
  const [encryption, setEncryption] = useState('psk2');
  const [passKey, setPassKey] = useState('');
  const [showKey, setShowKey] = useState(false);
  const [hidden, setHidden] = useState(false);
  const [disabled, setDisabled] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const loadWifi = useCallback(async () => {
    setLoading(true);
    try {
      const res = await window.openwrtApi.fetchWifi(profileId);
      if (res.ok) {
        setData(res.data);
        setError(null);
      } else {
        setError(res.error);
      }
    } finally {
      setLoading(false);
    }
  }, [profileId]);

  useEffect(() => {
    setData(null);
    setEditing(null);
    setCreating(false);
    setRadioForm(null);
    void loadWifi();
  }, [loadWifi]);

  const startCreate = (): void => {
    setEditing(null);
    setCreating(true);
    setDevice(data?.radios[0]?.section ?? 'radio0');
    setNetwork('lan');
    setSsid('');
    setEncryption('psk2');
    setPassKey('');
    setShowKey(false);
    setHidden(false);
    setDisabled(false);
    setError(null);
  };

  const startEdit = (net: WifiNetworkInfo): void => {
    setCreating(false);
    setEditing(net);
    setSsid(net.ssid);
    setEncryption(net.encryption || 'psk2');
    setPassKey('');
    setShowKey(false);
    setHidden(net.hidden);
    setDisabled(net.disabled);
    setError(null);
  };

  const handleSaveNetwork = async (e: React.FormEvent): Promise<void> => {
    e.preventDefault();
    setSaving(true);
    setError(null);
    try {
      const res = creating
        ? await window.openwrtApi.createWifi(profileId, {
            device,
            network,
            mode: 'ap',
            ssid,
            encryption,
            key: passKey,
            hidden,
            disabled,
          })
        : editing
          ? await window.openwrtApi.updateWifi(profileId, {
              section: editing.section,
              ssid,
              encryption,
              key: passKey || undefined,
              hidden,
              disabled,
            })
          : { ok: false, error: 'Nothing selected.' };

      if (!res.ok) {
        setError(res.error ?? 'Failed to save Wi-Fi network.');
        return;
      }
      setEditing(null);
      setCreating(false);
      notify('success', 'Wireless network applied.');
      await loadWifi();
    } finally {
      setSaving(false);
    }
  };

  const handleSaveRadio = async (e: React.FormEvent): Promise<void> => {
    e.preventDefault();
    if (!radioForm) return;
    setSaving(true);
    setError(null);
    try {
      const res = await window.openwrtApi.updateWifiRadio(profileId, radioForm);
      if (!res.ok) {
        setError(res.error ?? 'Failed to update radio.');
        return;
      }
      setRadioForm(null);
      notify('success', 'Radio configuration applied.');
      await loadWifi();
    } finally {
      setSaving(false);
    }
  };

  const handleToggleRadio = async (section: string, nextDisabled: boolean): Promise<void> => {
    setBusyRadio(section);
    setError(null);
    try {
      const res = await window.openwrtApi.toggleWifiRadio(profileId, section, nextDisabled);
      if (!res.ok) setError(res.error ?? 'Failed to toggle radio.');
      await loadWifi();
    } finally {
      setBusyRadio(null);
    }
  };

  const showSsidForm = creating || Boolean(editing);

  return (
    <div className="h-full overflow-y-auto p-6">
      <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-lg font-semibold tracking-tight">Wireless</h1>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Configure radios (channel, country, power) and add, edit, or delete Wi-Fi SSIDs.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={startCreate}
            className="inline-flex items-center gap-1.5 rounded-lg bg-sky-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-sky-500"
          >
            <Plus className="h-3.5 w-3.5" />
            Add Wireless SSID
          </button>
          <button
            type="button"
            onClick={() => void loadWifi()}
            disabled={loading}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-100 disabled:opacity-60 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
          </button>
        </div>
      </div>

      {error && (
        <div className="mb-4 rounded-xl border border-rose-500/30 bg-rose-500/10 p-3 text-xs text-rose-700 dark:text-rose-300">
          {error}
        </div>
      )}

      {/* Radios */}
      <div className="mb-5 grid grid-cols-1 gap-4 md:grid-cols-2">
        {(data?.radios ?? []).map((radio) => (
          <div
            key={radio.section}
            className="flex items-center justify-between rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900/70"
          >
            <div className="flex items-center gap-3">
              <div
                className={`flex h-10 w-10 items-center justify-center rounded-xl ${
                  radio.up
                    ? 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-400'
                    : 'bg-slate-100 text-slate-400 dark:bg-slate-800'
                }`}
              >
                <Radio className="h-5 w-5" />
              </div>
              <div>
                <div className="flex items-center gap-2">
                  <span className="text-sm font-semibold">{radio.band}</span>
                  <span className="font-mono text-xs text-slate-400">({radio.section})</span>
                </div>
                <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                  Ch {radio.channel} {radio.htmode ? `• ${radio.htmode}` : ''}{' '}
                  {radio.country ? `• ${radio.country}` : ''}
                </p>
              </div>
            </div>
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() =>
                  setRadioForm({
                    section: radio.section,
                    channel: radio.channel,
                    htmode: radio.htmode ?? '',
                    country: radio.country ?? '',
                    txpower: radio.txpower ?? '',
                    disabled: radio.disabled,
                  })
                }
                className="rounded-lg border border-slate-200 p-1.5 text-slate-500 hover:bg-slate-100 dark:border-slate-700 dark:hover:bg-slate-800"
                title="Configure radio"
              >
                <Pencil className="h-3.5 w-3.5" />
              </button>
              <button
                type="button"
                disabled={busyRadio === radio.section}
                onClick={() => void handleToggleRadio(radio.section, !radio.disabled)}
                className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-medium transition disabled:opacity-50 ${
                  radio.disabled
                    ? 'border border-emerald-200 bg-emerald-50 text-emerald-700 dark:border-emerald-900 dark:bg-emerald-950/40 dark:text-emerald-300'
                    : 'border border-rose-200 bg-rose-50 text-rose-700 dark:border-rose-900 dark:bg-rose-950/40 dark:text-rose-300'
                }`}
              >
                <Power className="h-3.5 w-3.5" />
                {radio.disabled ? 'Enable' : 'Disable'}
              </button>
            </div>
          </div>
        ))}
      </div>

      {radioForm && (
        <form
          onSubmit={handleSaveRadio}
          className="mb-5 flex flex-wrap items-center gap-2 rounded-xl border border-sky-500/40 bg-white p-4 dark:bg-slate-900/80"
        >
          <span className="font-mono text-xs font-semibold">{radioForm.section}:</span>
          <input
            type="text"
            value={radioForm.channel}
            onChange={(e) => setRadioForm((p) => (p ? { ...p, channel: e.target.value } : p))}
            placeholder="Channel (auto, 6, 36)"
            className="w-28 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 font-mono text-xs dark:border-slate-700 dark:bg-slate-950"
          />
          <input
            type="text"
            value={radioForm.htmode ?? ''}
            onChange={(e) => setRadioForm((p) => (p ? { ...p, htmode: e.target.value } : p))}
            placeholder="Width (HE80, VHT80, HT20)"
            className="w-36 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 font-mono text-xs dark:border-slate-700 dark:bg-slate-950"
          />
          <input
            type="text"
            value={radioForm.country ?? ''}
            onChange={(e) => setRadioForm((p) => (p ? { ...p, country: e.target.value } : p))}
            placeholder="Country (US, IR)"
            className="w-24 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 font-mono text-xs dark:border-slate-700 dark:bg-slate-950"
          />
          <input
            type="text"
            value={radioForm.txpower ?? ''}
            onChange={(e) => setRadioForm((p) => (p ? { ...p, txpower: e.target.value } : p))}
            placeholder="TX dBm (optional)"
            className="w-28 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 font-mono text-xs dark:border-slate-700 dark:bg-slate-950"
          />
          <button
            type="button"
            onClick={() => setRadioForm(null)}
            className="rounded-lg border border-slate-200 px-3 py-1.5 text-xs dark:border-slate-700"
          >
            Cancel
          </button>
          <button
            type="submit"
            disabled={saving}
            className="rounded-lg bg-sky-600 px-4 py-1.5 text-xs font-semibold text-white hover:bg-sky-500"
          >
            Apply Radio
          </button>
        </form>
      )}

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
        <div className={`space-y-3 ${showSsidForm ? 'lg:col-span-7' : 'lg:col-span-12'}`}>
          {(data?.networks ?? []).map((net) => (
            <div
              key={net.section}
              className="flex flex-wrap items-center justify-between gap-4 rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900/70"
            >
              <div className="flex items-center gap-3">
                <Wifi className={`h-5 w-5 ${net.disabled ? 'text-slate-400' : 'text-sky-500'}`} />
                <div>
                  <div className="flex items-center gap-2">
                    <span className="text-sm font-semibold">{net.ssid}</span>
                    <span
                      className={`rounded-full px-2 py-0.5 text-[10px] font-medium ${
                        net.disabled
                          ? 'bg-slate-100 text-slate-500 dark:bg-slate-800'
                          : 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-400'
                      }`}
                    >
                      {net.disabled ? 'Disabled' : 'Active'}
                    </span>
                  </div>
                  <p className="mt-1 font-mono text-xs text-slate-500 dark:text-slate-400">
                    {net.device} • {net.encryption} • net: {net.network}
                  </p>
                </div>
              </div>
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={async () => {
                    setError(null);
                    const res = await window.openwrtApi.updateWifi(profileId, {
                      section: net.section,
                      ssid: net.ssid,
                      encryption: net.encryption,
                      hidden: net.hidden,
                      disabled: !net.disabled,
                    });
                    if (!res.ok) {
                      setError(res.error ?? 'Failed to toggle SSID.');
                      return;
                    }
                    notify('success', `${net.disabled ? 'Enabled' : 'Disabled'} SSID "${net.ssid}".`);
                    await loadWifi();
                  }}
                  className="rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
                >
                  {net.disabled ? 'Enable' : 'Disable'}
                </button>
                <button
                  type="button"
                  onClick={() => startEdit(net)}
                  className="rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
                >
                  Edit
                </button>
                <button
                  type="button"
                  onClick={async () => {
                    const ok = await confirm({
                      title: `Delete SSID "${net.ssid}"?`,
                      message: `Permanently delete wireless network "${net.ssid}" on ${net.device}?`,
                      confirmLabel: 'Delete SSID',
                    });
                    if (!ok) return;
                    setError(null);
                    const res = await window.openwrtApi.deleteWifi(profileId, net.section);
                    if (!res.ok) {
                      setError(res.error ?? 'Failed to delete SSID.');
                      return;
                    }
                    notify('success', `Deleted SSID "${net.ssid}".`);
                    await loadWifi();
                  }}
                  className="rounded-lg border border-slate-200 p-1.5 text-slate-500 hover:bg-rose-50 hover:text-rose-600 dark:border-slate-700 dark:hover:bg-rose-950/40"
                  title="Delete SSID"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                </button>
              </div>
            </div>
          ))}
        </div>

        {showSsidForm && (
          <form
            onSubmit={handleSaveNetwork}
            className="space-y-3 rounded-xl border border-slate-200 bg-white p-5 lg:col-span-5 dark:border-slate-800 dark:bg-slate-900/70"
          >
            <h2 className="text-sm font-semibold">
              {creating ? 'Add Wireless SSID' : `Edit ${editing?.ssid}`}
            </h2>

            {creating && (
              <div className="grid grid-cols-2 gap-2">
                <select
                  value={device}
                  onChange={(e) => setDevice(e.target.value)}
                  className="rounded-lg border border-slate-200 bg-white px-3 py-1.5 font-mono text-xs dark:border-slate-700 dark:bg-slate-950"
                >
                  {(data?.radios ?? []).map((r) => (
                    <option key={r.section} value={r.section}>
                      {r.section} ({r.band})
                    </option>
                  ))}
                </select>
                <input
                  type="text"
                  value={network}
                  onChange={(e) => setNetwork(e.target.value)}
                  placeholder="Network (lan)"
                  className="rounded-lg border border-slate-200 bg-white px-3 py-1.5 font-mono text-xs dark:border-slate-700 dark:bg-slate-950"
                />
              </div>
            )}

            <input
              type="text"
              required
              value={ssid}
              onChange={(e) => setSsid(e.target.value)}
              placeholder="SSID Name"
              className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm outline-none focus:border-sky-500 dark:border-slate-700 dark:bg-slate-950"
            />

            <select
              value={encryption}
              onChange={(e) => setEncryption(e.target.value)}
              className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm outline-none focus:border-sky-500 dark:border-slate-700 dark:bg-slate-950"
            >
              {ENCRYPTION_OPTIONS.map((opt) => (
                <option key={opt.value} value={opt.value}>
                  {opt.label}
                </option>
              ))}
            </select>

            {encryption !== 'none' && (
              <div className="relative">
                <input
                  type={showKey ? 'text' : 'password'}
                  required={creating}
                  value={passKey}
                  onChange={(e) => setPassKey(e.target.value)}
                  placeholder={
                    !creating && editing?.hasKey
                      ? 'Leave blank to keep existing password'
                      : 'Minimum 8 characters'
                  }
                  className="w-full rounded-lg border border-slate-200 bg-white py-2 pl-3 pr-9 text-sm outline-none focus:border-sky-500 dark:border-slate-700 dark:bg-slate-950"
                />
                <button
                  type="button"
                  onClick={() => setShowKey((v) => !v)}
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400"
                >
                  {showKey ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                </button>
              </div>
            )}

            <div className="flex items-center gap-5 text-xs">
              <label className="flex items-center gap-2">
                <input type="checkbox" checked={hidden} onChange={(e) => setHidden(e.target.checked)} />
                Hide SSID
              </label>
              <label className="flex items-center gap-2">
                <input
                  type="checkbox"
                  checked={disabled}
                  onChange={(e) => setDisabled(e.target.checked)}
                />
                Disable
              </label>
            </div>

            <div className="flex gap-2 pt-1">
              <button
                type="button"
                onClick={() => {
                  setEditing(null);
                  setCreating(false);
                }}
                className="flex-1 rounded-lg border border-slate-200 py-2 text-xs font-medium dark:border-slate-700"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={saving}
                className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-lg bg-sky-600 py-2 text-xs font-semibold text-white hover:bg-sky-500"
              >
                <Save className="h-3.5 w-3.5" />
                {saving ? 'Applying...' : 'Save & Apply'}
              </button>
            </div>
          </form>
        )}
      </div>
    </div>
  );
};
