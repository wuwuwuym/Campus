import request from 'supertest';
import { createTestApp } from './helpers/test-app';
import { createSchool } from './helpers/fixtures';

describe('限流（@nestjs/throttler）与错误结构', () => {
  it('认证接口每 IP 10 次/分钟：注册 / 用户登录 / 管理员登录分别在 11 次时返回 429 RATE_LIMITED', async () => {
    const ctx = await createTestApp({ env: { THROTTLE_DEFAULT_LIMIT: '10000' } });
    try {
      const server = ctx.app.getHttpServer();
      const school = await createSchool(ctx.prisma, 'QH', '青禾大学');

      // 注册：前 10 次业务失败（非白名单 400），第 11 次被限流
      for (let i = 0; i < 10; i += 1) {
        const res = await request(server).post('/api/auth/register').send({ schoolId: school.id, studentNo: '20269999', password: 'Meet@123456' });
        expect(res.status).toBe(400);
        expect(res.body.error.code).toBe('STUDENT_ID_NOT_WHITELISTED');
      }
      let limited = await request(server).post('/api/auth/register').send({ schoolId: school.id, studentNo: '20269999', password: 'Meet@123456' }).expect(429);
      expect(limited.body).toEqual({ error: { code: 'RATE_LIMITED', message: expect.any(String) } });
      expect(JSON.stringify(limited.body)).not.toContain('stack');

      // 不同路由独立计数：登录仍可执行
      for (let i = 0; i < 10; i += 1) {
        const res = await request(server).post('/api/auth/login').send({ schoolId: school.id, studentNo: '20269999', password: 'WrongPass123' });
        expect(res.status).toBe(401);
        expect(res.body.error.code).toBe('INVALID_CREDENTIALS');
      }
      limited = await request(server).post('/api/auth/login').send({ schoolId: school.id, studentNo: '20269999', password: 'WrongPass123' }).expect(429);
      expect(limited.body.error.code).toBe('RATE_LIMITED');

      // 管理员登录独立限流
      for (let i = 0; i < 10; i += 1) {
        const res = await request(server).post('/api/admin/auth/login').send({ username: 'admin', password: 'WrongPass123' });
        expect(res.status).toBe(401);
        expect(res.body.error.code).toBe('INVALID_CREDENTIALS');
      }
      limited = await request(server).post('/api/admin/auth/login').send({ username: 'admin', password: 'WrongPass123' }).expect(429);
      expect(limited.body.error.code).toBe('RATE_LIMITED');
    } finally {
      await ctx.close();
    }
  });

  it('全局限流可通过配置注入（测试用 THROTTLE_DEFAULT_LIMIT）：超过阈值返回 429', async () => {
    const ctx = await createTestApp({ env: { THROTTLE_DEFAULT_LIMIT: '5' } });
    try {
      const server = ctx.app.getHttpServer();
      for (let i = 0; i < 5; i += 1) {
        const ok = await request(server).get('/api/health').expect(200);
        expect(ok.body).toEqual({ status: 'ok' });
      }
      const limited = await request(server).get('/api/health').expect(429);
      expect(limited.body.error.code).toBe('RATE_LIMITED');
    } finally {
      await ctx.close();
    }
  });
});
