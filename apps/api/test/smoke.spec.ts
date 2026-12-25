import request from 'supertest';
import { createTestApp, type TestApp } from './helpers/test-app';
import { createSchool, createWhitelist, userCookie } from './helpers/fixtures';

describe('smoke', () => {
  let ctx: TestApp;
  beforeAll(async () => {
    ctx = await createTestApp();
  });
  afterAll(async () => {
    await ctx.close();
  });

  it('健康检查', async () => {
    const res = await request(ctx.app.getHttpServer()).get('/api/health').expect(200);
    expect(res.body).toEqual({ status: 'ok' });
  });

  it('注册 -> 完善资料 -> 访问主页', async () => {
    const school = await createSchool(ctx.prisma, 'QH', '青禾大学');
    await createWhitelist(ctx.prisma, school.id, '20269001');
    const agent = request.agent(ctx.app.getHttpServer());
    const reg = await agent
      .post('/api/auth/register')
      .send({ schoolId: school.id, studentNo: '20269001', password: 'Meet@123456' })
      .expect(201);
    expect(reg.body.user.onboardingCompleted).toBe(false);
    const profile = await agent
      .put('/api/users/me/profile')
      .send({
        nickname: '小满',
        gender: 'FEMALE',
        birthDate: '2004-03-21',
        mbti: 'INFP',
        personalityTags: ['慢热', '安静'],
        hobbies: ['音乐', '电影', '阅读'],
        bio: '你好',
        preferredGender: 'ANY',
      })
      .expect(200);
    expect(profile.body.user.onboardingCompleted).toBe(true);
    expect(profile.body.profile.zodiac).toBe('ARIES');
    const me = await agent.get('/api/users/me').expect(200);
    expect(me.body.profile.nickname).toBe('小满');
    const other = await agent.get('/api/users/' + reg.body.user.id).expect(200);
    expect(other.body.relationship.isSelf).toBe(true);
    expect(other.body.studentNo).toBeUndefined();
  });
});
