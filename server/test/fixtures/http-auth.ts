import type { INestApplication } from '@nestjs/common'
import type { NextFunction, Request, Response } from 'express'
import session from 'express-session'
import { UserRole } from '../../src/generated/prisma/enums'

const DEFAULT_SESSION_VERSION = 2

export interface HttpTestPrincipal {
  id: string
  role?: UserRole
  sessionVersion?: number
  issuedSessionVersion?: number
  deletedAt?: Date | null
}

/**
 * Use the real session implementation so HTTP tests exercise AuthGuard and
 * RolesGuard with the same session shape as production, including destroy().
 * Session data stays in an isolated in-memory store.
 */
export function createHttpAuthFixture(getPrincipal: () => HttpTestPrincipal | undefined) {
  return {
    userService: {
      async findById(id: string) {
        const principal = getPrincipal()
        if (!principal || principal.id !== id) return null

        return {
          id: principal.id,
          role: principal.role ?? UserRole.USER,
          deletedAt: principal.deletedAt ?? null,
          sessionVersion: principal.sessionVersion ?? DEFAULT_SESSION_VERSION
        }
      }
    },
    install(app: INestApplication) {
      app.use(session({ secret: 'http-controller-test-only', resave: false, saveUninitialized: false }))
      app.use((req: Request, _res: Response, next: NextFunction) => {
        const principal = getPrincipal()
        if (principal) {
          req.session.userId = principal.id
          req.session.userRole = principal.role ?? UserRole.USER
          req.session.sessionVersion =
            principal.issuedSessionVersion ?? principal.sessionVersion ?? DEFAULT_SESSION_VERSION
        }
        next()
      })
    }
  }
}
