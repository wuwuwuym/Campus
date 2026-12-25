import type { NestExpressApplication } from '@nestjs/platform-express';
import cookieParser from 'cookie-parser';
import express, { type NextFunction, type Request, type Response } from 'express';
import fs from 'node:fs';
import path from 'node:path';
import { APP_CONFIG, type AppConfig } from './config/config';

/**
 * 应用装配（main.ts 与测试 helper 共用）：
 * - /api 全局前缀（控制器路由不带 api 前缀）
 * - JSON/urlencoded 请求体上限 1MB（上传走 multipart，不受此限）
 * - cookie-parser
 * - /uploads 只读静态托管：nosniff、禁止目录列表、支持 Range（express.static 原生）
 * - 生产模式托管前端 dist 与 SPA 回退；未构建时给出明确启动说明
 * 必须在 app.init()/listen() 之前调用。
 */
export function configureApp(app: NestExpressApplication): void {
  const config = app.get<AppConfig>(APP_CONFIG);
  app.setGlobalPrefix('api');
  app.use(express.json({ limit: '1mb' }));
  app.use(express.urlencoded({ extended: true, limit: '1mb' }));
  app.use(cookieParser());
  registerUploadsStatic(app, config);
  registerWebFrontend(app, config);
}

function registerUploadsStatic(app: NestExpressApplication, config: AppConfig): void {
  const uploadDir = config.uploadDir;
  app.use('/uploads', (req: Request, res: Response, next: NextFunction) => {
    if (req.method !== 'GET' && req.method !== 'HEAD') {
      next();
      return;
    }
    res.setHeader('X-Content-Type-Options', 'nosniff');
    express.static(uploadDir, {
      index: false,
      redirect: false,
      dotfiles: 'deny',
      fallthrough: true,
      etag: true,
      lastModified: true,
      setHeaders: (response) => {
        response.setHeader('X-Content-Type-Options', 'nosniff');
        response.setHeader('Cache-Control', 'private, max-age=3600');
      },
    })(req, res, (error?: unknown) => {
      // 不存在、目录、非法路径、不可读统一返回 404（不暴露文件系统信息）
      if (res.headersSent) {
        return;
      }
      void error;
      res.status(404);
      res.setHeader('X-Content-Type-Options', 'nosniff');
      res.json({ error: { code: 'NOT_FOUND', message: '文件不存在' } });
    });
  });
}

function registerWebFrontend(app: NestExpressApplication, config: AppConfig): void {
  const distDir = config.webDistDir;
  const indexFile = path.join(distDir, 'index.html');
  const hasDist = fs.existsSync(indexFile);
  app.use((req: Request, res: Response, next: NextFunction) => {
    if (req.method !== 'GET' && req.method !== 'HEAD') {
      next();
      return;
    }
    const pathname = req.path;
    if (
      pathname === '/api' ||
      pathname.startsWith('/api/') ||
      pathname === '/uploads' ||
      pathname.startsWith('/uploads/') ||
      pathname === '/socket.io' ||
      pathname.startsWith('/socket.io/')
    ) {
      next();
      return;
    }
    if (!hasDist) {
      res.status(503).type('text/html; charset=utf-8').send(
        '<!doctype html><html lang="zh-CN"><head><meta charset="utf-8"><title>觅特meet</title></head><body style="font-family:system-ui,sans-serif;padding:48px;line-height:1.8;color:#2E2438;background:#FFF8ED"><h1>前端尚未构建</h1><p>请先在项目根目录运行 <code>pnpm build</code> 构建前端，然后重新启动服务；开发模式请访问 <code>http://localhost:5173</code>。</p></body></html>',
      );
      return;
    }
    express.static(distDir, { index: false, redirect: false, fallthrough: true })(req, res, (error?: unknown) => {
      if (error) {
        next(error);
        return;
      }
      if (req.method === 'HEAD') {
        res.status(200).end();
        return;
      }
      res.sendFile(indexFile);
    });
  });
}
