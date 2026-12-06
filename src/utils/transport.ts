export function isRFC1918(host: string): boolean {
  // Regexes for RFC 1918 IPs
  if (/^10\.\d{1,3}\.\d{1,3}\.\d{1,3}$/.test(host)) return true;
  if (/^192\.168\.\d{1,3}\.\d{1,3}$/.test(host)) return true;
  if (/^172\.(1[6-9]|2[0-9]|3[0-1])\.\d{1,3}\.\d{1,3}$/.test(host)) return true;
  return false;
}

export function isTailscale(host: string): boolean {
  const normalized = host.trim().toLowerCase();
  // Regex for Tailscale 100.64.0.0/10
  if (/^100\.(6[4-9]|[7-9][0-9]|1[01][0-9]|12[0-7])\.\d{1,3}\.\d{1,3}$/.test(normalized)) return true;
  // Tailscale MagicDNS (*.ts.net) — requires at least one subdomain label
  if (/^[a-z0-9](?:[a-z0-9-]*[a-z0-9])?(?:\.[a-z0-9](?:[a-z0-9-]*[a-z0-9])?)*\.ts\.net$/.test(normalized)) return true;
  return false;
}

export function isLoopback(host: string): boolean {
  const normalized = host.trim().toLowerCase();
  if (normalized === 'localhost') return true;
  if (/^127\.\d{1,3}\.\d{1,3}\.\d{1,3}$/.test(normalized)) return true;
  if (normalized === '[::1]' || normalized === '::1') return true;
  return false;
}

export function isPermittedCleartextHost(host: string): boolean {
  const domainPart = host.trim().split('/')[0];
  return isRFC1918(domainPart) || isTailscale(domainPart) || isLoopback(domainPart);
}

export function validateTransport(protocol: string, host: string): void {
  const domainPart = host.trim().split('/')[0]; // Extract domain/IP from potential subpath
  if (protocol.toLowerCase() === 'http:') {
    if (!isPermittedCleartextHost(domainPart)) {
      throw new Error(`WAN HTTP Blocked: Public WAN cleartext HTTP is strictly forbidden.`);
    }
  }
}
