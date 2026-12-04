import { z } from 'zod';

export const AuthTokenRequestSchema = z.object({
  type: z.enum(['human', 'agent']).optional(),
  uuid: z.string().uuid().optional(),
  keyHash: z.string().length(64).regex(/^[0-9a-f]{64}$/),
});

export type AuthTokenRequest = z.infer<typeof AuthTokenRequestSchema>;

export const AuthUserSchema = z.object({
  uuid: z.string(),
  username: z.string(),
  displayName: z.string(),
});

export type AuthUser = z.infer<typeof AuthUserSchema>;

export const AuthTokenResponseSchema = z
  .object({
    success: z.literal(true),
    data: z.object({
      token: z.string(),
      type: z.enum(['human', 'agent']),
      createdAt: z.string().optional(),
      expiresAt: z.string().optional(),
      user: AuthUserSchema.optional(),
    }),
  })
  .refine(
    (res) => res.data.type === 'agent' || Boolean(res.data.user),
    {
      message: 'Human authentication response must include data.user profile',
      path: ['data', 'user'],
    }
  );

export type AuthTokenResponse = z.infer<typeof AuthTokenResponseSchema>;

export const ErrorResponseSchema = z.object({
  success: z.literal(false),
  error: z.string(),
  suggestion: z.string().optional(),
  details: z
    .array(
      z.object({
        path: z.string(),
        message: z.string(),
      })
    )
    .optional(),
});

export type ErrorResponse = z.infer<typeof ErrorResponseSchema>;
