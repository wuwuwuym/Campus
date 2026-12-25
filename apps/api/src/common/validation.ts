import { ValidationError, ValidationPipe } from '@nestjs/common';
import { type FieldError, validationError } from './errors';

/** 将 class-validator 的嵌套错误展开为 [{ field, message }]（field 形如 criteria.mbti / media.0.url）。 */
export function flattenValidationErrors(errors: ValidationError[], parent = ''): FieldError[] {
  const result: FieldError[] = [];
  for (const error of errors) {
    const field = parent ? parent + '.' + error.property : error.property;
    if (error.constraints) {
      for (const message of Object.values(error.constraints)) {
        result.push({ field, message });
      }
    }
    if (error.children && error.children.length > 0) {
      result.push(...flattenValidationErrors(error.children, field));
    }
  }
  return result;
}

export function createValidationPipe(): ValidationPipe {
  return new ValidationPipe({
    whitelist: true,
    forbidNonWhitelisted: true,
    transform: true,
    stopAtFirstError: false,
    exceptionFactory: (errors: ValidationError[]) =>
      validationError('提交的信息有误，请检查后重试', flattenValidationErrors(errors)),
  });
}
