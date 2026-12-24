import type { ErrorCode } from '@twiggy/schemas';

export class DomainError extends Error {
  readonly code: ErrorCode;
  readonly hint: string;
  constructor(code: ErrorCode, message: string, hint: string) {
    super(message);
    this.name = 'DomainError';
    this.code = code;
    this.hint = hint;
  }
  toJSON() {
    return { code: this.code, message: this.message, hint: this.hint };
  }
}

export function isDomainError(e: unknown): e is DomainError {
  return e instanceof DomainError;
}
