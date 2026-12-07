import type { FieldErrorCode } from './errors';
import type { FeedpulseBlock, FeedpulseForm } from './models';

const CONTROL_ALL = /[\u0000-\u001f\u007f]/g;
const CONTROL_KEEP_WHITESPACE = /[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/g;
const DEFAULT_SHORT_MAX = 200;
const DEFAULT_LONG_MAX = 5000;
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

function isEmpty(v: unknown): boolean {
  if (v === null || v === undefined) return true;
  if (typeof v === 'string') return v.trim() === '';
  if (Array.isArray(v)) return v.length === 0;
  return false;
}

function finite(v: unknown): v is number {
  return typeof v === 'number' && Number.isFinite(v);
}

function check(b: FeedpulseBlock, v: unknown): FieldErrorCode | null {
  switch (b.type) {
    case 'short_text':
    case 'long_text':
      if (typeof v !== 'string') return 'type';
      { // サーバーと同じく制御文字除去（long_text は改行・タブを残す）と trim の後で長さを見る。
        const text = (b.type === 'long_text' ? v.replace(CONTROL_KEEP_WHITESPACE, '') : v.replace(CONTROL_ALL, '')).trim();
        const max = b.maxLength ?? (b.type === 'long_text' ? DEFAULT_LONG_MAX : DEFAULT_SHORT_MAX);
        return text.length > max ? 'too_long' : null; }
    case 'email':
      if (typeof v !== 'string') return 'type';
      { const text = v.replace(CONTROL_ALL, '').trim();
        return text.length <= 254 && EMAIL.test(text) ? null : 'invalid_email'; }
    case 'number':
      if (!finite(v)) return 'type';
      if (b.min !== undefined && v < b.min) return 'out_of_range';
      if (b.max !== undefined && v > b.max) return 'out_of_range';
      return null;
    case 'rating':
      if (!finite(v) || !Number.isInteger(v)) return 'type';
      return v < 1 || (b.min !== undefined && v < b.min) || (b.max !== undefined && v > b.max) ? 'out_of_range' : null;
    case 'select':
    case 'radio':
      if (typeof v !== 'string') return 'type';
      return b.options.some((o) => o.value === v) ? null : 'invalid_option';
    case 'checkbox':
      if (!Array.isArray(v) || v.some((x) => typeof x !== 'string')) return 'type';
      return v.every((x) => b.options.some((o) => o.value === x)) ? null : 'invalid_option';
    case 'image':
    case 'file':
      if (!Array.isArray(v)) return 'type';
      if (v.some((x) => typeof x !== 'string' || !UUID.test(x)) || new Set(v).size !== v.length) return 'invalid_upload';
      return b.maxFiles !== undefined && v.length > b.maxFiles ? 'too_many_files' : null;
    default:
      return null;
  }
}

/**
 * 項目定義に基づくクライアント側の入力検証。サーバーと同じ語彙で返す。
 * 最終的な判定はサーバー。ここは往復を省くための事前チェック。
 * image / file はアップロード ID（小文字 UUID）の配列の形式・重複・個数だけを見る（中身・サイズ・種別はサーバー）。
 * 項目定義に無いキーはサーバーと同じく無視する（エラーにしない）。
 */
export function validateFields(form: FeedpulseForm, fields: Record<string, unknown>): Record<string, FieldErrorCode> {
  const errors: Record<string, FieldErrorCode> = {};
  for (const b of form.blocks) {
    const v = fields[b.id];
    if (isEmpty(v)) {
      if (b.required) errors[b.id] = 'required';
      continue;
    }
    const e = check(b, v);
    if (e) errors[b.id] = e;
  }
  return errors;
}
