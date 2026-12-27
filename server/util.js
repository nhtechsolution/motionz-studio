// Small shared helpers.

export function cleanDeviceId(v) {
  const s = String(v || '').trim();
  return /^[A-Za-z0-9_-]{8,128}$/.test(s) ? s : null;
}

export function uaLabel(ua) {
  const s = String(ua || '');
  const browser = /Edg\//.test(s) ? 'Edge'
    : /OPR\//.test(s) ? 'Opera'
      : /Chrome\//.test(s) ? 'Chrome'
        : /Firefox\//.test(s) ? 'Firefox'
          : /Safari\//.test(s) ? 'Safari' : 'Browser';
  const os = /Windows/.test(s) ? 'Windows'
    : /Android/.test(s) ? 'Android'
      : /iPhone|iPad|iPod/.test(s) ? 'iOS'
        : /Mac OS X/.test(s) ? 'macOS'
          : /Linux/.test(s) ? 'Linux' : 'Device';
  return browser + ' · ' + os;
}
