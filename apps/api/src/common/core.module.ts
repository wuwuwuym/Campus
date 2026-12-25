import { Global, Module } from '@nestjs/common';
import { CLOCK, type Clock } from './clock';

/** 全局时钟（测试可 overrideProvider(CLOCK) 注入可控时钟）。 */
@Global()
@Module({
  providers: [{ provide: CLOCK, useFactory: (): Clock => () => new Date() }],
  exports: [CLOCK],
})
export class CoreModule {}
