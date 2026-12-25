import type { Admin, School, User } from '@prisma/client';

export type RequestUser = User & { school: School };
export type RequestAdmin = Admin;
