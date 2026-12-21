const { z } = require('zod');
const { paginationShape } = require('../utils/pagination');
const { objectIdSchema } = require('../middleware/validationMiddleware');
const { ROLE_VALUES } = require('../utils/constants');

const idParams = z.object({ id: objectIdSchema });

const name = z.string().trim().min(2, 'Name must be at least 2 characters').max(80, 'Name must be at most 80 characters');
const email = z.string().trim().toLowerCase().regex(/^[^\s@]+@[^\s@]+\.[^\s@]+$/, 'Email is invalid');
const role = z.enum(ROLE_VALUES, { error: `Role must be one of: ${ROLE_VALUES.join(', ')}` });

const listQuery = z.object({
  ...paginationShape,
  search: z.string().trim().max(100).optional(),
  role: role.optional(),
  isActive: z.enum(['true', 'false']).transform((v) => v === 'true').optional(),
});

const updateUserBody = z
  .strictObject({ name: name.optional(), email: email.optional(), role: role.optional() })
  .refine((b) => Object.keys(b).length > 0, { message: 'Provide at least one field to update' });

const statusBody = z.strictObject({ isActive: z.boolean({ error: 'isActive must be a boolean' }) });

const profileBody = z
  .strictObject({
    name: name.optional(),
    currentPassword: z.string().min(1).max(200).optional(),
    newPassword: z.string().min(8, 'Password must be at least 8 characters').max(200).optional(),
  })
  .superRefine((b, ctx) => {
    if ((b.currentPassword === undefined) !== (b.newPassword === undefined)) {
      ctx.addIssue({
        code: 'custom',
        path: [b.currentPassword === undefined ? 'currentPassword' : 'newPassword'],
        message: 'currentPassword and newPassword must be provided together',
      });
    }
    if (Object.keys(b).length === 0) ctx.addIssue({ code: 'custom', message: 'Provide at least one field to update' });
  });

module.exports = { idParams, listQuery, updateUserBody, statusBody, profileBody };
