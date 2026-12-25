export function formatUptime(totalSeconds: number): string {
  if (!totalSeconds || totalSeconds < 0) {
    return '0m';
  }
  const days = Math.floor(totalSeconds / 86400);
  const hours = Math.floor((totalSeconds % 86400) / 3600);
  const minutes = Math.floor((totalSeconds % 3600) / 60);
  const parts: string[] = [];
  if (days > 0) parts.push(`${days}d`);
  if (hours > 0 || days > 0) parts.push(`${hours}h`);
  parts.push(`${minutes}m`);
  return parts.join(' ');
}

export function formatBytes(bytes: number): string {
  if (!bytes || bytes <= 0) {
    return '0 B';
  }
  const units = ['B', 'KB', 'MB', 'GB', 'TB'];
  let val = bytes;
  let idx = 0;
  while (val >= 1024 && idx < units.length - 1) {
    val /= 1024;
    idx += 1;
  }
  return `${val >= 100 || idx === 0 ? Math.round(val) : val.toFixed(1)} ${units[idx]}`;
}

export function formatBitrate(bytesPerSec: number): string {
  if (!bytesPerSec || bytesPerSec <= 0) {
    return '0 Kbps';
  }
  const bitsPerSec = bytesPerSec * 8;
  if (bitsPerSec >= 1_000_000_000) {
    return `${(bitsPerSec / 1_000_000_000).toFixed(2)} Gbps`;
  }
  if (bitsPerSec >= 1_000_000) {
    return `${(bitsPerSec / 1_000_000).toFixed(2)} Mbps`;
  }
  if (bitsPerSec >= 1_000) {
    return `${(bitsPerSec / 1_000).toFixed(1)} Kbps`;
  }
  return `${Math.round(bitsPerSec)} bps`;
}

export function formatMemoryMb(bytes: number): string {
  if (!bytes || bytes <= 0) {
    return '0 MB';
  }
  return `${Math.round(bytes / (1024 * 1024))} MB`;
}

export function splitEndpointHostPort(endpoint?: string): { host: string; port?: number } {
  const text = (endpoint ?? '').trim();
  if (!text) return { host: '' };
  const bracketMatch = /^\[([^\]]+)\](?::(\d+))?$/.exec(text);
  if (bracketMatch) {
    const portNum = bracketMatch[2] ? Number(bracketMatch[2]) : undefined;
    return {
      host: bracketMatch[1],
      port: portNum && portNum >= 1 && portNum <= 65535 ? portNum : undefined,
    };
  }
  const colonCount = (text.match(/:/g) || []).length;
  if (colonCount === 1) {
    const idx = text.lastIndexOf(':');
    const portNum = Number(text.slice(idx + 1));
    if (Number.isInteger(portNum) && portNum >= 1 && portNum <= 65535) {
      return { host: text.slice(0, idx), port: portNum };
    }
  }
  return { host: text };
}
