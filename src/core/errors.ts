export type DomainErrorKind =
  | "NOT_FOUND"
  | "VALIDATION"
  | "CONFLICT"
  | "FORBIDDEN"
  | "PAYLOAD_TOO_LARGE"
  | "UNSUPPORTED_MEDIA_TYPE";

export class DomainError extends Error {
  constructor(
    public readonly kind: DomainErrorKind,
    public readonly code: string,
    message: string,
    public readonly details?: unknown,
  ) {
    super(message);
    this.name = "DomainError";
  }
}

export const notFound = (code: string, message: string, details?: unknown) =>
  new DomainError("NOT_FOUND", code, message, details);

export const invalid = (code: string, message: string, details?: unknown) =>
  new DomainError("VALIDATION", code, message, details);

export const conflict = (code: string, message: string, details?: unknown) =>
  new DomainError("CONFLICT", code, message, details);
