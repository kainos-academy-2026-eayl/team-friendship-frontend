export type RegistrationData = Record<string, string>;

export type RegisterResult =
  | { ok: true; message: string }
  | { ok: false; status: number; message: string };

export interface RegisterResponseBody {
  message?: string;
}
