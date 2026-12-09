export const fileTokenAttribute = "data-waymark-file";

// Security: an upload sends a local file to a website, and a page that tricks the AI could ask for
// keys or credentials. These never leave the machine, whatever the AI asks.
const secretPathPatterns = [
  /(^|[\\/])\.(ssh|gnupg|aws|azure|kube|docker)([\\/]|$)/i,
  /(^|[\\/])\.config[\\/](gcloud|gh)([\\/]|$)/i,
  /(^|[\\/])Keychains([\\/]|$)/i,
  /(^|[\\/])\.env(\.[^\\/]*)?$/i,
  /(^|[\\/])\.(netrc|npmrc|pypirc|git-credentials)$/i,
  /(^|[\\/])id_(rsa|dsa|ecdsa|ed25519)[^\\/]*$/i,
  /\.(pem|key|p12|pfx|keystore|jks|kdbx)$/i,
];

export function fileName(path: string): string {
  return path.split(/[\\/]/).pop() ?? path;
}

export function blockedUploadReason(path: string): string | null {
  if (!/^(\/|[a-z]:[\\/])/i.test(path)) {
    return `"${path}" isn't a full path. Give the file's full path, like /Users/name/file.pdf.`;
  }

  if (secretPathPatterns.some((pattern) => pattern.test(path))) {
    return `Waymark never uploads keys or credentials, so it won't upload ${fileName(path)}.`;
  }

  return null;
}
