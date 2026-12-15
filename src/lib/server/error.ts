/** Error raised by server-side config and schema operations. */
export class ConfigError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "ConfigError";
  }
}

export const PERMISSION_DENIED = "EACCES";

export function isPermissionError(err: unknown): boolean {
  return (
    typeof err === "object" &&
    err !== null &&
    "code" in err &&
    (err as { code?: unknown }).code === PERMISSION_DENIED
  );
}
