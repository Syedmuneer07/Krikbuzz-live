import type { PrismaClient, User } from "../../generated/prisma/client.js";
import { Prisma } from "../../generated/prisma/client.js";
export class AuthError extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
    message: string,
  ) {
    super(message);
  }
}
type Identity = Pick<User, "id" | "name" | "email" | "role">;
export interface Users {
  create(
    input: Omit<Identity, "id"> & { passwordHash: string },
  ): Promise<Identity>;
  byEmail(email: string): Promise<(Identity & { passwordHash: string }) | null>;
  byId(id: string): Promise<Identity | null>;
}
const select = { id: true, name: true, email: true, role: true };
export function repository(client: () => PrismaClient): Users {
  return {
    async create(data) {
      try {
        return await client().user.create({ data, select });
      } catch (error) {
        if (
          error instanceof Prisma.PrismaClientKnownRequestError &&
          error.code === "P2002"
        )
          throw duplicate();
        throw error;
      }
    },
    byEmail: (email) =>
      client().user.findUnique({
        where: { email },
        select: { ...select, passwordHash: true },
      }),
    byId: (id) => client().user.findUnique({ where: { id }, select }),
  };
}
export function duplicate() {
  return new AuthError(
    409,
    "EMAIL_ALREADY_EXISTS",
    "An account with this email already exists.",
  );
}
export function unavailable() {
  return new AuthError(
    503,
    "SERVICE_UNAVAILABLE",
    "Authentication temporarily unavailable.",
  );
}
export function unauthorized() {
  return new AuthError(401, "UNAUTHORIZED", "Sign in to continue.");
}
